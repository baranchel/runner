-- RA-49: checks what a coach can and can't read. Run in the Supabase SQL Editor after the coach migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r0 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); shoe uuid := gen_random_uuid();
  tag text := substr(md5(random()::text), 1, 8);
  j jsonb; run jsonb; keys text[]; n int;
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
      '{"119":10,"120":20,"179":30,"180":40}', '[[120,130]]', shoe, '{"tempC":20,"humidity":50}', 7, true, '{"distanceKm":10.5,"maxHr":null,"name":"Easy one"}');
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits)
    values (r0, ann, 'Old', '2025-06-01', '2025-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]'),
           (r2, ann, 'Later', '2026-06-03', '2026-06-03T07:00:00Z', 4, 1300, 'apple_health', '[]');
  update public.runs set photo = ann || '/' || r1 || '_a.jpg' where id = r1;

  set local role authenticated;

  -- Bob asks to coach Ann
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.find_user('ann_' || tag) ->> 'coaching' = 'none', 'search: not coaching';
  begin
    perform public.send_coach_request(bob);
    raise exception 'coached yourself';
  exception when check_violation then null; end;
  assert public.send_coach_request(ann) = 'sent' and public.send_coach_request(ann) = 'sent', 'request sent, twice is one';
  j := public.coach_home('2026-06-01');
  assert jsonb_array_length(j -> 'sent') = 1 and j -> 'sent' -> 0 ->> 'name' = 'Ann A' and j -> 'trainees' = '[]', 'sent: short name, no trainee yet';
  assert public.find_user('ann_' || tag) ->> 'coaching' = 'sent', 'search: request waiting';
  assert public.trainee_data(ann) is null, 'waiting request sees nothing';
  assert not public.approve_coach(bob), 'nobody approves their own request';

  -- Ann sees the request with the full name, and approves
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  j := public.coach_home('2026-06-01');
  assert j -> 'received' -> 0 ->> 'name' = 'Bob Baker' and j -> 'coaches' = '[]', 'request: full name';
  assert public.find_user('bob_' || tag) ->> 'name' = 'Bob Baker', 'search: the one who asks has a full name';
  assert public.approve_coach(bob) and public.approve_coach(bob), 'approve, and again after a timeout';
  j := public.coach_home('2026-06-01');
  assert j -> 'coaches' -> 0 ->> 'name' = 'Bob Baker' and j -> 'received' = '[]', 'my coach';
  assert public.trainee_data(bob) is null, 'the trainee sees nothing of the coach';
  assert public.friend_feed() = '[]', 'a coach link is not a friendship';

  -- Bob, now the coach
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.find_user('ann_' || tag) ->> 'coaching' = 'coach' and public.find_user('ann_' || tag) ->> 'name' = 'Ann Archer', 'search: coaching, full name';
  j := public.coach_home('2026-06-01') -> 'trainees' -> 0;
  assert j ->> 'name' = 'Ann Archer' and (j ->> 'weekKm')::float8 = 14.5 and (j ->> 'weekRuns')::int = 2, format('week: corrected distance, %s', j);
  assert j ->> 'lastLabel' = 'Later' and j ->> 'lastAt' like '2026-06-03%' and j ->> 'lastDay' = '2026-06-03', format('latest run %s', j);
  j := public.coach_home('2026-06-02') -> 'trainees' -> 0;
  assert (j ->> 'weekKm')::float8 = 4 and (j ->> 'weekRuns')::int = 1, 'week starts where the coach says';
  j := public.trainee_data(ann);
  assert jsonb_array_length(j -> 'runs') = 2, 'the run before the start date is hidden';
  run := j -> 'runs' -> 1;
  assert run ->> 'id' = r1::text and j -> 'runs' -> 0 ->> 'id' = r2::text, 'newest first';
  assert (run ->> 'distance_km')::float8 = 10.5 and run -> 'max_hr' = 'null' and run ->> 'name' = 'Easy one' and run -> 'edits' = '{"distanceKm": 10.5}',
    'edits applied; only that the distance was corrected is told';
  assert run ->> 'notes' = 'secret note' and (run ->> 'calories')::float8 = 600 and run -> 'weather' ->> 'tempC' = '20'
    and run -> 'splits' -> 0 ->> 'avgHr' = '149' and run -> 'hr_hist' ->> '180' = '40' and run ->> 'shoe_id' = shoe::text, 'every running field';
  assert (run ->> 'rpe')::int = 7 and not run ? 'indoor', 'effort always, the treadmill only with maps (routes.sql)';
  assert run ->> 'photo' = ann || '/' || r1 || '_a.jpg' and public.can_see_run_photo(run ->> 'photo'), 'the coach sees the photo';
  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(run) k;
  assert keys = array['avg_hr', 'bests', 'cadence', 'calories', 'date', 'distance_km', 'edits', 'elev_gain', 'healthkit_uuid', 'hr_curve', 'hr_hist',
    'id', 'max_hr', 'merge', 'min_hr', 'name', 'needs_type', 'notes', 'photo', 'rpe', 'segments', 'shoe_id', 'source', 'splits', 'splits_mi', 'started_at',
    'stride_m', 'sub_type', 'time_sec', 'type_id', 'weather'], format('run fields %s', keys);
  assert j -> 'zoneStarts' = '[120,140,160,180]' and jsonb_array_length(j -> 'types') = 7 and j -> 'shoes' -> 0 ->> 'model' = 'Pegasus', 'types, shoes, zones';
  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(j) k;
  assert keys = array['comments', 'kudos', 'maps', 'runs', 'shoes', 'targets', 'types', 'weekStart', 'zoneStarts'], 'nothing else of the trainee';
  assert public.friend_run(ann, r1) is null, 'coaching does not open the friend functions';

  -- direct reads
  select count(*) into n from public.runs where user_id = ann;
  assert n = 0, 'runs stay private';
  begin
    perform 1 from public.coachings;
    raise exception 'coachings readable';
  exception when insufficient_privilege then null; end;
  begin
    perform private.coached_run(r) from public.runs r;
    raise exception 'private schema usable';
  exception when insufficient_privilege then null; end;

  -- Cat, a stranger to both
  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
  assert public.trainee_data(ann) is null and public.coach_home('2026-06-01') -> 'trainees' = '[]', 'third user sees nothing';
  assert not public.approve_coach(bob), 'third user approves nothing';
  perform public.remove_coaching(bob, ann);
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.trainee_data(ann) is not null, 'third user removes nothing';

  -- RA-66: the coach sees the merged run, not its parts, and not what it was made from
  reset role;
  update public.runs set merge = jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('id', r1, 'uuid', r1, 'km', 10, 'sec', 3000, 'rest', 0), jsonb_build_object('id', r2, 'uuid', r2, 'km', 4, 'sec', 1300, 'rest', 90)), 'before', '{"notes": "old"}'::jsonb) where id = r1;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.trainee_data(ann)::text like '%' || r1 || '%' and public.trainee_data(ann)::text not like '%' || r2 || '%', 'a part is hidden';
  assert (select x -> 'merge' from jsonb_array_elements(public.trainee_data(ann) -> 'runs') x where x ->> 'id' = r1::text) = '{"parts": [{"km": 10, "sec": 3000, "rest": 0}, {"km": 4, "sec": 1300, "rest": 90}]}', 'only distance, time and rest of the parts';
  reset role;
  update public.runs set merge = null where id = r1;
  set local role authenticated;
  assert public.trainee_data(ann)::text like '%' || r2 || '%', 'undone: it is back';

  -- both directions are separate links; Ann ends Bob's coaching
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
  assert public.send_coach_request(bob) = 'sent', 'the trainee may coach the coach too';
  perform public.remove_coaching(bob, ann);
  assert public.coach_home('2026-06-01') -> 'coaches' = '[]', 'coach removed';
  assert jsonb_array_length(public.coach_home('2026-06-01') -> 'sent') = 1, 'the other direction stays';
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  assert public.trainee_data(ann) is null and public.coach_home('2026-06-01') -> 'trainees' = '[]', 'removed coach sees nothing';
  assert not public.can_see_run_photo(ann || '/' || r1 || '_a.jpg'), 'and not after';
  assert jsonb_array_length(public.coach_home('2026-06-01') -> 'received') = 1, 'the request the other way waits';

  reset role;
  set local role anon;
  begin
    perform public.coach_home('2026-06-01');
    raise exception 'signed out can read';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

select 'coach checks passed' as result;
rollback;
