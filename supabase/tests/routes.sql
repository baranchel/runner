-- Friends' maps: who gets a route, who gets the times, and when they are deleted. Run in the Supabase SQL Editor after the friends-maps migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

create function pg_temp.as_user(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;
-- What is stored for someone: [rows, rows with times]. Needs the owner's rights, the app can't read the table.
create function pg_temp.stored(who uuid) returns text language sql security definer as $$
  select count(*) || '/' || count(track) from public.routes where user_id = who
$$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r0 uuid := gen_random_uuid(); rb uuid := gen_random_uuid();
  tag text := substr(md5(random()::text), 1, 8);
  line jsonb := '[[1,2],[3,4]]'; track jsonb := '{"sec":60,"pts":[1,2,0,2,2,60],"gaps":[]}';
  rows jsonb; j jsonb;
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com');
  update public.profiles set first_name = 'Ann', last_name = 'Archer', runs_from = '2026-01-01' where user_id = ann;
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits) values
    (r1, ann, 'Street', '2026-06-01', '2026-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]'),
    (r2, ann, 'Treadmill', '2026-06-02', '2026-06-02T06:00:00Z', 5, 1500, 'apple_health', '[]'),
    (r0, ann, 'Old', '2025-06-01', '2025-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]'),
    (rb, bob, 'Bob', '2026-06-01', '2026-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]');
  rows := jsonb_build_array(
    jsonb_build_object('run', r1, 'line', line, 'track', track, 'full', true), jsonb_build_object('run', r2, 'line', null, 'track', null, 'full', true),
    jsonb_build_object('run', r0, 'line', line, 'track', track, 'full', true), jsonb_build_object('run', rb, 'line', line, 'track', track, 'full', true));
  set local role authenticated;

  -- nobody may see: nothing is asked for and nothing is kept
  perform pg_temp.as_user(ann);
  assert public.routes_missing() = '{"need": "none", "runs": []}' and public.save_routes(rows) = 'none' and pg_temp.stored(ann) = '0/0', 'nobody to show it to';
  assert public.friends_home() -> 'askMaps' = 'false', 'a new user is not asked';

  -- friends; an old app still sends "map": that gives nothing
  assert public.send_request(bob, array['map', 'splits']) = 'sent';
  perform pg_temp.as_user(bob); assert public.approve_request(ann, array['map']);
  assert public.friends_home() -> 'friends' -> 0 -> 'shares' = '[]', 'the old name is dropped';
  assert not public.friend_run(ann, r1) ? 'route' and not public.friend_feed() -> 0 ? 'route', 'no map from the old name';
  perform pg_temp.as_user(ann); assert public.set_shares(bob, array['map']) and public.routes_missing() ->> 'need' = 'none', 'nor later';

  -- Map on for Bob: lines only, even when the phone sends times
  assert public.set_shares(bob, array['route', 'splits']);
  assert public.routes_missing() = jsonb_build_object('need', 'line', 'runs', jsonb_build_array(r2, r1)), 'newest first, without the hidden run';
  assert public.save_routes(rows) = 'line' and pg_temp.stored(ann) = '2/0' and pg_temp.stored(bob) = '0/0', 'own visible runs, no times';
  assert public.routes_missing() -> 'runs' = '[]', 'a run without a route is not asked for again';
  perform pg_temp.as_user(bob);
  j := public.friend_run(ann, r1);
  assert j -> 'route' = line and not j ? 'track' and public.friend_run(ann, r2) -> 'route' = 'null', 'friend: the line';
  assert position('"pts"' in j::text || public.friend_feed()::text) = 0, 'friend: never the times, also with splits shared';
  assert (select x -> 'route' from jsonb_array_elements(public.friend_feed()) x where x ->> 'id' = r1::text) = line, 'feed: the line';
  assert public.trainee_routes(ann, array[r1]) = '{}' and public.trainee_track(ann, r1) is null, 'a friend is not a coach';
  perform pg_temp.as_user(cat);
  assert public.friend_run(ann, r1) is null and public.trainee_routes(ann, array[r1]) = '{}' and public.trainee_track(ann, r1) is null, 'a stranger: nothing';

  -- Map off again: gone from the server
  perform pg_temp.as_user(ann); perform public.set_shares(bob, array['splits']);
  assert pg_temp.stored(ann) = '0/0', 'map off deletes';
  perform public.set_shares(bob, array['route']); perform public.save_routes(rows);
  perform pg_temp.as_user(bob); perform public.remove_friend(ann);
  assert pg_temp.stored(ann) = '0/0', 'deleted when the other one ends it';

  -- Cat coaches Ann, approved in an old app: nothing until Ann is told
  perform pg_temp.as_user(cat); perform public.send_coach_request(ann);
  perform pg_temp.as_user(ann); assert public.approve_coach(cat), 'the old call still works';
  assert public.friends_home() -> 'askMaps' = 'true' and public.routes_missing() ->> 'need' = 'none', 'asked, and nothing uploaded';
  perform pg_temp.as_user(cat); assert public.trainee_data(ann) -> 'maps' = 'false' and not public.trainee_data(ann) -> 'runs' -> 0 ? 'indoor', 'coach: no maps yet, so no treadmill';
  perform pg_temp.as_user(ann); perform public.answer_maps('{}', array[bob]);
  assert public.friends_home() -> 'askMaps' = 'true', 'only the coaches that were on the page';
  perform public.answer_maps('{}', array[cat]);
  assert public.friends_home() -> 'askMaps' = 'false' and public.routes_missing() ->> 'need' = 'track', 'told';

  -- line first (times not readable), then both
  perform public.save_routes(jsonb_build_array(jsonb_build_object('run', r1, 'line', line, 'full', false)));
  assert public.routes_missing() -> 'runs' = jsonb_build_array(r2, r1), 'the times are still missing';
  assert public.save_routes(rows) = 'track' and pg_temp.stored(ann) = '2/1' and public.routes_missing() -> 'runs' = '[]', 'line and times';
  perform public.save_routes(jsonb_build_array(jsonb_build_object('run', r1, 'line', null, 'full', true)));
  assert pg_temp.stored(ann) = '2/1', 'a phone without the route does not remove it';
  perform pg_temp.as_user(cat);
  assert public.trainee_data(ann) -> 'maps' = 'true' and public.trainee_data(ann) -> 'runs' -> 0 ? 'indoor' and public.trainee_routes(ann, array[r1, r2, r0]) = jsonb_build_object(r1, line), 'coach: lines, not the hidden run';
  assert public.trainee_track(ann, r1) = track and public.trainee_track(ann, r0) is null, 'coach: times';
  perform pg_temp.as_user(bob);
  assert public.trainee_routes(ann, array[r1]) = '{}' and public.trainee_track(ann, r1) is null, 'not my trainee';

  -- a friend as well: when coaching ends only the line stays; with the friend gone nothing does
  perform public.send_request(ann, '{}'); perform pg_temp.as_user(ann); perform public.approve_request(bob, array['route']);
  perform public.remove_coaching(cat, ann);
  assert pg_temp.stored(ann) = '2/0' and public.routes_missing() = '{"need": "line", "runs": []}', 'coach gone: the times go, the lines stay';
  perform pg_temp.as_user(cat);
  assert public.trainee_track(ann, r1) is null and public.trainee_routes(ann, array[r1]) = '{}', 'former coach: nothing';

  -- RA-66: merged or undone = another route, so the old one goes and is asked for again; a part is never asked for
  reset role;
  insert into public.routes (user_id, run_id, line, full_sent) values (ann, r1, line, true), (ann, r2, null, true) on conflict (user_id, run_id) do update set line = excluded.line, full_sent = true;
  update public.runs set name = 'Same route' where id = r1;
  assert exists (select 1 from public.routes x where x.run_id = r1), 'another change keeps the route';
  update public.runs set merge = jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('id', r1), jsonb_build_object('id', r2)), 'before', '{}'::jsonb) where id = r1;
  assert (select x.merged_into = r1 from public.runs x where x.id = r2), 'the part is hidden by the same update';
  assert not exists (select 1 from public.routes x where x.run_id in (r1, r2)), 'both routes are gone';
  set local role authenticated;
  perform pg_temp.as_user(ann);
  j := public.routes_missing();
  assert j ->> 'need' <> 'none' and j -> 'runs' ? r1::text and not j -> 'runs' ? r2::text, 'only the merged run is asked for';
  reset role;
  update public.runs set merge = null where id = r1;
  assert (select x.merged_into is null from public.runs x where x.id = r2), 'undone by one update too';
  set local role authenticated;
  assert public.routes_missing() -> 'runs' ? r2::text, 'undone: the part is asked for again';
  perform public.save_routes(rows);

  -- an earlier start date hides nothing new; a later one removes the routes before it
  perform pg_temp.as_user(ann);
  update public.profiles set runs_from = '2026-06-02' where user_id = ann;
  perform public.routes_missing(); assert pg_temp.stored(ann) = '1/0', 'routes before the start date go';

  -- the page: on for the chosen friend, off for the others
  perform public.answer_maps('{}', '{}'); assert public.friends_home() -> 'friends' -> 0 -> 'shares' = '[]' and pg_temp.stored(ann) = '0/0', 'off';
  perform public.answer_maps(array[bob, cat], '{}'); assert public.friends_home() -> 'friends' -> 0 -> 'shares' = '["route"]', 'on, no doubles';
  perform public.answer_maps(array[bob], '{}'); assert public.friends_home() -> 'friends' -> 0 -> 'shares' = '["route"]', 'again';
  perform public.save_routes(rows);

  -- approved in the new app: told at once
  perform pg_temp.as_user(bob); perform public.send_coach_request(ann);
  perform pg_temp.as_user(ann); assert public.approve_coach(bob, true) and public.friends_home() -> 'askMaps' = 'false' and public.routes_missing() ->> 'need' = 'track', 'new approval';
  assert public.friends_home() -> 'friends' -> 0 -> 'shares' = 'null', 'their friend switch is cleared as before';
  perform public.save_routes(rows); assert pg_temp.stored(ann) = '1/0', 'treadmill run';

  -- limits and direct access
  begin
    perform public.save_routes(jsonb_build_array(jsonb_build_object('run', r2, 'line', to_jsonb(array_fill(1, array[60000])))));
    raise exception 'huge line accepted';
  exception when check_violation then null; end;
  begin
    perform 1 from public.routes; raise exception 'routes readable';
  exception when insufficient_privilege then null; end;

  -- the coach deletes their account
  reset role;
  delete from auth.users where id = bob;
  assert pg_temp.stored(ann) = '0/0', 'account deleted: routes go';
  set local role anon;
  begin
    perform public.trainee_track(ann, r1); raise exception 'signed out can read';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

select 'routes checks passed' as result;
rollback;
