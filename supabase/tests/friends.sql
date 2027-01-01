-- RA-48: checks what friends can and can't read. Run in the Supabase SQL Editor after the friends migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r0 uuid := gen_random_uuid(); shoe uuid := gen_random_uuid();
  tag text := substr(md5(random()::text), 1, 8);
  basics text[] := array['comments', 'date', 'distanceKm', 'id', 'kudos', 'mine', 'owner', 'person', 'startedAt', 'timeSec'];
  rh uuid := gen_random_uuid();
  g record; j jsonb; keys text[]; n int;
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com');
  update public.profiles set username = 'ann_' || tag, first_name = 'Ann', last_name = 'Archer', runs_from = '2026-01-01', zone_starts = '[120,140,160,180]' where user_id = ann;
  update public.profiles set username = 'bob_' || tag, first_name = 'Bob', last_name = 'Baker' where user_id = bob;
  update public.profiles set username = 'cat_' || tag, first_name = 'Cat', last_name = 'Cole' where user_id = cat;
  insert into public.shoes (id, user_id, brand, model, in_use_from, limit_km) values (shoe, ann, 'Nike', 'Pegasus', '2026-01-01', 700);
  insert into public.runs (id, user_id, type_id, name, date, started_at, distance_km, time_sec, avg_hr, max_hr, min_hr, elev_gain, cadence, stride_m, calories,
      source, notes, splits, segments, hr_hist, hr_curve, shoe_id, weather, rpe, indoor, edits)
    values (r1, ann, (select id from public.run_types where user_id = ann and name = 'Easy'), 'Morning', '2026-06-01', '2026-06-01T06:00:00.123456Z',
      10, 3000, 150, 170, 120, 55, 172, 1.1, 600, 'apple_health', 'secret note',
      '[{"km":1,"timeSec":300,"avgHr":149,"cadence":171,"strideM":1.1}]',
      '[{"type":"rep","label":"Step 1","distanceKm":1,"timeSec":300,"avgHr":151}]',
      '{"119":10,"120":20,"179":30,"180":40}', '[[120,130]]', shoe, '{"tempC":20,"humidity":50}', 7, true, '{"distanceKm":10.5,"maxHr":null}');
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits)
    values (r0, ann, 'Old', '2025-06-01', '2025-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]');

  update public.profiles set photo = ann || '/' || gen_random_uuid() || '.jpg' where user_id = ann;
  begin
    update public.profiles set photo = ann || '/x.jpg' where user_id = bob;
    raise exception 'photo from another folder accepted';
  exception when check_violation then null; end;
  begin
    update public.profiles set photo = 'https://example.com/x.jpg' where user_id = bob;
    raise exception 'web address accepted as photo';
  exception when check_violation then null; end;
  update public.runs set photo = ann || '/' || r1 || '_a.jpg' where id = r1;
  begin
    update public.runs set photo = bob || '/' || r1 || '_a.jpg' where id = r1;
    raise exception 'run photo from another folder accepted';
  exception when check_violation then null; end;

  set local role authenticated;

  -- Bob, a stranger: a short name and nothing else
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  j := public.find_user('  ANN_' || tag);
  assert j ->> 'name' = 'Ann A' and j ->> 'relation' = 'none', 'search: short name, any case';
  assert j ->> 'photo' like ann || '/%.jpg', 'search: a stranger sees the photo';
  assert public.find_user('ann_') is null, 'search: no partial match';
  assert public.find_user('bob_' || tag) ->> 'relation' = 'self', 'search: yourself';
  j := public.search_users(' ' || upper(tag));
  assert jsonb_array_length(j) = 2 and j -> 0 ->> 'username' = 'ann_' || tag and j -> 1 ->> 'username' = 'cat_' || tag, 'search by a part: everyone with it, not myself';
  assert j -> 0 = public.find_user('ann_' || tag) and j -> 0 ->> 'name' = 'Ann A', 'search by a part: no more than the exact search shows';
  select array_agg(k order by k) into keys from jsonb_object_keys(j -> 0) k;
  assert keys = array['coachesMe', 'coaching', 'id', 'name', 'photo', 'relation', 'username'], 'search by a part: only these fields';
  assert public.search_users('ann_' || substr(tag, 1, 4)) -> 0 ->> 'username' = 'ann_' || tag, 'search by the start';
  assert public.search_users('a') = '[]' and public.search_users('') = '[]' and public.search_users(null) = '[]' and public.search_users('%') = '[]' and public.search_users('a%' || tag) = '[]', 'too short, or not letters of a username';
  assert public.search_users('an__' || tag) = '[]', 'the underscore is a letter, not a wildcard';
  assert public.friend_feed() = '[]' and public.friend_run(ann, r1) is null and not public.set_kudos(ann, r1, true), 'stranger sees nothing';
  begin
    perform public.send_request(bob, '{}');
    raise exception 'asked yourself';
  exception when check_violation then null; end;
  begin
    perform public.send_request(ann, array['weather']);
    raise exception 'unknown share name accepted';
  exception when check_violation then null; end;

  assert public.send_request(ann, array['route', 'hr']) = 'sent', 'request sent';
  assert public.send_request(ann, array['route', 'notes']) = 'sent', 'asking again is still one request';
  assert jsonb_array_length(public.friends_home() -> 'sent') = 1, 'one request';
  assert public.friend_run(ann, r1) is null and public.friend_feed() = '[]' and public.friend_feed(who => ann) = '[]' and public.friends_home() -> 'sent' -> 0 -> 'lastDay' = 'null', 'waiting request sees nothing';
  assert not public.approve_request(ann, '{}'), 'nobody approves their own request';
  assert public.friends_home() -> 'sent' -> 0 -> 'person' ->> 'name' = 'Ann A', 'sent: still the short name';

  -- Ann sees who asks, and approves sharing only the map
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  j := public.friends_home() -> 'received' -> 0;
  assert j -> 'person' ->> 'name' = 'Bob Baker' and j -> 'shares' = '["route", "notes"]', 'request: full name and what they share, the latest choice';
  assert public.send_request(bob, '{}') = 'received', 'asking back shows the waiting request';
  assert public.approve_request(bob, array['route', 'hr']) and public.approve_request(bob, array['route']), 'approve, and again after a timeout';
  assert public.friends_home() -> 'friends' -> 0 -> 'shares' = '["route"]', 'my side of the sharing';
  assert public.friend_feed() = '[]', 'own runs are not in the feed';

  -- Bob, now a friend
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.friends_home() -> 'friends' -> 0 -> 'shares' = '["route", "notes"]', 'the other side keeps its own sharing';
  assert not public.can_see_run_photo(ann || '/' || r1 || '_a.jpg') and not public.friend_run(ann, r1) ? 'photo', 'no photo without the share';
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  assert public.set_shares(bob, array['route', 'photo']), 'share the photo';
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.can_see_run_photo(ann || '/' || r1 || '_a.jpg') and public.friend_run(ann, r1) ->> 'photo' = ann || '/' || r1 || '_a.jpg'
    and public.friend_feed() -> 0 ->> 'photo' is not null, 'photo with the share';
  assert not public.can_see_run_photo(ann || '/' || r1 || '_old.jpg') and not public.can_see_run_photo('junk'), 'only the current file';
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  assert public.set_shares(bob, array['route']), 'back to the map';
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  j := public.friend_feed();
  assert jsonb_array_length(j) = 1, 'feed: the run before the start date is hidden';
  assert j -> 0 -> 'person' ->> 'name' = 'Ann Archer' and (j -> 0 ->> 'distanceKm')::float8 = 10.5, 'feed: full name, corrected distance';
  select array_agg(k order by k) into keys from jsonb_object_keys(j -> 0) k;
  assert keys = (select array_agg(k order by k) from unnest(basics || array['route', 'indoor']) k), 'feed: basics and the map';
  assert public.friend_run(ann, r0) is null and not public.set_kudos(ann, r0, true), 'hidden run stays hidden';
  assert public.friend_feed((j -> 0 ->> 'startedAt')::timestamptz, r1) = '[]', 'next page skips the last row';

  -- each switch adds its own fields and nothing else
  for g in select * from (values
      ('route', array['indoor', 'route']), ('type', array['name', 'segments', 'subType', 'typeHue', 'typeName']), ('splits', array['splits', 'splitsMi']),
      ('hr', array['avgHr', 'hrCurve', 'maxHr', 'minHr', 'zones']), ('elevation', array['elevGain']),
      ('cadence', array['cadence', 'strideM']), ('notes', array['notes']), ('effort', array['rpe']), ('shoe', array['shoe'])) t(share, fields) loop
    perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
    assert public.set_shares(bob, array[g.share]), 'set_shares';
    perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
    j := public.friend_run(ann, r1);
    select array_agg(k order by k collate "C") into keys from jsonb_object_keys(j) k where k <> all(basics);
    assert keys = g.fields, format('%s shares %s', g.share, keys);
    if g.share = 'type' then
      assert j -> 'segments' -> 0 -> 'avgHr' = 'null' and j ->> 'typeName' = 'Easy', 'steps without heart rate';
    elsif g.share = 'splits' then
      assert j -> 'splits' -> 0 = '{"km":1,"timeSec":300,"avgHr":null}', 'splits without heart rate and cadence';
    elsif g.share = 'hr' then
      assert j -> 'zones' = '[10,20,0,30,40]' and j -> 'maxHr' = 'null', 'zone seconds; a cleared value stays cleared';
    end if;
  end loop;

  -- together: heart rate and cadence appear inside splits and steps
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  perform public.set_shares(bob, array['splits', 'hr', 'cadence', 'type']);
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  j := public.friend_run(ann, r1);
  assert j -> 'splits' -> 0 ->> 'avgHr' = '149' and j -> 'splits' -> 0 ->> 'cadence' = '171' and j -> 'segments' -> 0 ->> 'avgHr' = '151', 'shared together';

  -- the type reaches the feed and the latest run only when shared; who = one friend
  assert public.friend_feed() -> 0 ->> 'typeName' = 'Easy' and public.friend_feed() -> 0 ? 'typeHue' and not public.friend_feed() -> 0 ? 'segments', 'feed: type only';
  j := public.friends_home() -> 'friends' -> 0;
  assert j ->> 'lastLabel' = 'Easy' and j ->> 'lastDay' = public.friend_feed() -> 0 ->> 'date', 'latest run with its type';
  assert public.friend_feed(who => ann) = public.friend_feed() and public.friend_feed(who => bob) = '[]' and public.friend_feed(who => cat) = '[]', 'only that friend';
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  j := public.friends_home() -> 'friends' -> 0;
  assert j -> 'lastDay' = 'null' and j -> 'lastLabel' = 'null', 'a friend without runs';
  perform public.set_shares(bob, array['splits', 'hr', 'cadence']);
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  j := public.friends_home() -> 'friends' -> 0;
  assert not public.friend_feed() -> 0 ? 'typeName' and j -> 'lastLabel' = 'null' and j ->> 'lastDay' is not null, 'type not shared';

  -- direct reads and writes
  select count(*) into n from public.runs where user_id = ann;
  assert n = 0, 'runs stay private';
  select count(*) into n from public.profiles where user_id = ann;
  assert n = 0, 'profiles stay private';
  begin
    perform 1 from public.friendships;
    raise exception 'friendships readable';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.kudos;
    raise exception 'kudos readable';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from private.friend_runs;
    raise exception 'private schema readable';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set username = 'ann_' || tag where user_id = bob;
    raise exception 'taken username accepted';
  exception when unique_violation then null; end;

  -- kudos
  assert public.set_kudos(ann, r1, true) and public.set_kudos(ann, r1, true), 'kudos twice';
  j := public.friend_run(ann, r1);
  assert j ->> 'kudos' = '1' and j ->> 'mine' = 'true', 'kudos twice is one';
  assert public.run_kudos(r1) = '[]', 'names only for your own run';

  -- Cat, nobody's friend
  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
  assert public.friend_feed() = '[]' and public.friend_feed(who => ann) = '[]' and public.friend_run(ann, r1) is null, 'third user sees nothing';
  assert not public.set_shares(ann, '{}') and not public.approve_request(bob, '{}'), 'third user changes nothing';
  perform public.remove_friend(bob);

  -- Ann: who gave kudos, then removes Bob
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  assert public.friends_home() -> 'kudos' -> 0 -> 'person' ->> 'name' = 'Bob Baker' and public.run_kudos(r1) -> 0 ->> 'name' = 'Bob Baker', 'owner sees who';
  perform public.kudos_seen('2000-01-01');
  assert jsonb_array_length(public.friends_home() -> 'kudos') = 1, 'kudos newer than the ones shown stay new';
  perform public.kudos_seen((public.friends_home() -> 'kudos' -> 0 ->> 'createdAt')::timestamptz);
  assert public.friends_home() -> 'kudos' = '[]', 'seen';
  -- RA-66: a part of a merged run is in no feed
  reset role;
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits, merged_into) values (rh, ann, 'Part', '2026-06-01', '2026-06-01T07:00:00Z', 2, 700, 'apple_health', '[]', r1);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.friend_run(ann, rh) is null and public.friend_run(ann, r1) is not null and public.friend_feed()::text not like '%' || rh || '%', 'a part is hidden, the merged run is not';
  reset role;
  update public.runs set merged_into = null where id = rh;
  set local role authenticated;
  assert public.friend_run(ann, rh) is not null and public.friend_feed()::text like '%' || rh || '%', 'undone: it is back';
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);

  perform public.remove_friend(bob);
  assert public.run_kudos(r1) = '[]', 'kudos go with the friend';

  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.friend_run(ann, r1) is null and public.friend_feed() = '[]' and public.friends_home() -> 'friends' = '[]', 'removed friend sees nothing';

  reset role;
  set local role anon;
  begin
    perform public.find_user('ann_' || tag);
    raise exception 'signed out can search';
  exception when insufficient_privilege then null; end;
  begin
    perform public.search_users('ann_' || tag);
    raise exception 'signed out can search by a part';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

select 'friends checks passed' as result;
rollback;
