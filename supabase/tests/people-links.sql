-- Friends who are also coach and trainee. Run in the Supabase SQL Editor after the people-links migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

-- Who the next calls come from.
create function pg_temp.as_user(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;

do $$
declare
  avi uuid := gen_random_uuid(); dana uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
  ra uuid := gen_random_uuid(); rd uuid := gen_random_uuid(); rd0 uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  tag text := substr(md5(random()::text), 1, 8);
  j jsonb;
begin
  insert into auth.users (id, email) values (avi, tag || 'a@example.com'), (dana, tag || 'd@example.com'), (cat, tag || 'c@example.com');
  update public.profiles set username = 'avi_' || tag, first_name = 'Avi', last_name = 'Cohen' where user_id = avi;
  update public.profiles set username = 'dana_' || tag, first_name = 'Dana', last_name = 'Katz', runs_from = '2026-01-01' where user_id = dana;
  update public.profiles set username = 'cat_' || tag, first_name = 'Cat', last_name = 'Cole' where user_id = cat;
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits) values
    (ra, avi, 'A', '2026-06-01', '2026-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]'),
    (rd, dana, 'D', '2026-06-02', '2026-06-02T06:00:00Z', 5, 1500, 'apple_health', '[]'),
    (rd0, dana, 'Old', '2025-06-02', '2025-06-02T06:00:00Z', 5, 1500, 'apple_health', '[]'),
    (rc, cat, 'C', '2026-05-01', '2026-05-01T06:00:00Z', 5, 1500, 'apple_health', '[]');
  set local role authenticated;

  -- friends first: Dana shares notes, Avi the map. Cat is Avi's friend too.
  perform pg_temp.as_user(avi);
  perform public.send_request(dana, array['route']); perform public.send_request(cat, '{}');
  perform pg_temp.as_user(cat); perform public.approve_request(avi, '{}');
  perform pg_temp.as_user(dana); perform public.approve_request(avi, array['notes']);
  perform pg_temp.as_user(avi);
  assert jsonb_array_length(public.friend_feed()) = 2 and public.friend_run(dana, rd) ? 'notes', 'friends see each other';
  assert not public.set_shares(dana, null), 'a friend must choose something';
  -- newest first whatever each friend shares: Cat's choice sorts after Dana's, her run is older
  perform pg_temp.as_user(cat); perform public.set_shares(avi, array['type']); perform pg_temp.as_user(avi);
  j := public.friend_feed(null, null, 1);
  assert j -> 0 ->> 'id' = rd::text, 'first page: the newest run';
  assert public.friend_feed((j -> 0 ->> 'startedAt')::timestamptz, rd, 1) -> 0 ->> 'id' = rc::text, 'next page: the other friend';

  -- a request that only waits changes nothing
  perform public.send_coach_request(dana);
  assert jsonb_array_length(public.friend_feed()) = 2, 'waiting coach request: still in the feed';
  perform public.remove_coaching(avi, dana);
  assert public.friend_run(dana, rd) ? 'notes', 'cancelled coach request: her choice stays';

  -- coaching starts
  perform public.send_coach_request(dana);
  perform pg_temp.as_user(dana); assert public.approve_coach(avi), 'approved';
  j := public.friends_home() -> 'friends' -> 0;
  assert j -> 'shares' = 'null' and j -> 'coachesMe' = 'true' and j -> 'coachedByMe' = 'false', format('her choice is cleared %s', j);
  assert public.find_user('avi_' || tag) -> 'coachesMe' = 'true', 'search: he coaches me';
  assert jsonb_array_length(public.friend_feed()) = 1 and public.friend_run(avi, ra) ? 'route', 'the trainee still sees the coach';
  assert public.set_shares(avi, array['hr']) and public.friends_home() -> 'friends' -> 0 -> 'shares' = 'null', 'a trainee cannot store a choice for the coach';
  perform pg_temp.as_user(avi);
  j := public.friend_feed(null, null, 1);
  assert jsonb_array_length(j) = 1 and j -> 0 ->> 'owner' = cat::text, 'feed without trainees, and the page is still full';
  assert (select l -> 'coachedByMe' from jsonb_array_elements(public.friends_home() -> 'friends') l where l -> 'person' ->> 'id' = dana::text) = 'true', 'marked as my trainee';

  -- kudos from a coach
  assert public.trainee_data(dana) -> 'kudos' = '{}', 'no kudos yet';
  assert public.set_kudos(dana, rd, true) and not public.set_kudos(dana, rd0, true), 'a coach gives kudos, not on a hidden run';
  assert public.trainee_data(dana) -> 'kudos' -> rd::text = '{"kudos": 1, "mine": true}', 'the coach sees them';
  perform pg_temp.as_user(cat); assert not public.set_kudos(dana, rd, true), 'a stranger cannot';
  perform pg_temp.as_user(dana); assert public.run_kudos(rd) -> 0 ->> 'name' = 'Avi Cohen' and public.set_kudos(avi, ra, true), 'the trainee sees who, and gives back as a friend';

  -- coaching ends: friends, but he sees nothing until she chooses
  perform pg_temp.as_user(avi); perform public.remove_coaching(avi, dana);
  assert jsonb_array_length(public.friend_feed()) = 1 and public.friend_run(dana, rd) is null and public.friend_feed(who => dana) = '[]' and public.trainee_data(dana) is null, 'ended: nothing of hers';
  assert (select l -> 'lastDay' from jsonb_array_elements(public.friends_home() -> 'friends') l where l -> 'person' ->> 'id' = dana::text) = 'null', 'ended: not even the day of her latest run';
  assert not public.set_kudos(dana, rd, true), 'ended: no kudos';
  perform pg_temp.as_user(dana);
  j := public.friends_home() -> 'friends' -> 0;
  assert j -> 'shares' = 'null' and j -> 'coachesMe' = 'false', 'she has to choose';
  assert jsonb_array_length(public.run_kudos(rd)) = 1 and jsonb_array_length(public.friend_feed()) = 1, 'kudos stay, she still sees his runs';
  assert public.set_shares(avi, array['route']), 'she chooses';
  perform pg_temp.as_user(avi);
  assert jsonb_array_length(public.friend_feed()) = 2 and not public.friend_run(dana, rd) ? 'notes', 'back in the feed with the new choice only';

  -- the friendship ends while coaching goes on
  perform public.send_coach_request(dana);
  perform pg_temp.as_user(dana); perform public.approve_coach(avi); perform public.remove_friend(avi);
  assert public.friend_feed() = '[]' and jsonb_array_length(public.run_kudos(rd)) = 1, 'she loses his runs; his kudos stay';
  perform pg_temp.as_user(avi); assert public.trainee_data(dana) is not null, 'he still coaches';

  -- she asks: nothing to choose, whatever her phone sends; coaching ends before he answers
  perform pg_temp.as_user(dana); assert public.send_request(avi, array['hr', 'notes']) = 'sent', 'she asks';
  perform pg_temp.as_user(avi);
  assert public.friends_home() -> 'received' -> 0 -> 'shares' = 'null', 'request without a choice';
  perform public.remove_coaching(avi, dana);
  assert public.approve_request(dana, array['route']) and public.friend_run(dana, rd) is null, 'approved later: still nothing until she chooses';

  -- he asks while he coaches: her approval carries no choice
  perform public.remove_friend(dana);
  perform public.send_coach_request(dana); perform pg_temp.as_user(dana); perform public.approve_coach(avi);
  perform pg_temp.as_user(avi); perform public.send_request(dana, array['splits']);
  perform pg_temp.as_user(dana); assert public.approve_request(avi, array['hr']), 'one tap';
  assert public.friends_home() -> 'friends' -> 0 -> 'shares' = 'null' and public.friend_run(avi, ra) ? 'splits', 'only his side is chosen';

  -- they coach each other: neither is in the other's feed; one end keeps the other
  perform public.send_coach_request(avi); perform pg_temp.as_user(avi); perform public.approve_coach(dana);
  assert jsonb_array_length(public.friend_feed()) = 1, 'only Cat';
  perform pg_temp.as_user(dana); assert public.friend_feed() = '[]', 'both directions: not in her feed';
  perform public.remove_coaching(avi, dana);
  j := public.friends_home() -> 'friends' -> 0;
  assert j -> 'coachedByMe' = 'true' and j -> 'coachesMe' = 'false' and public.trainee_data(avi) is not null, 'she still coaches him';

  -- last link: kudos go
  perform public.set_kudos(avi, ra, true);
  perform public.remove_friend(avi); perform public.remove_coaching(dana, avi);
  assert public.run_kudos(rd) = '[]', 'kudos go with the last link';
  perform pg_temp.as_user(avi); assert public.run_kudos(ra) = '[]', 'in both directions';
  reset role;
end $$;

select 'people links checks passed' as result;
rollback;
