# One place per person: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Someone who is both a friend and a coach or trainee shows in one place, and a former coach sees nothing until the trainee chooses again.

**Architecture:** `friendships` and `coachings` stay separate. A trainee's side of a friendship with their coach is always null ("not chosen"), kept so by the Supabase functions. That alone keeps trainees out of the coach's feed and keeps access closed when coaching ends. The phone only groups people by two flags from `friends_home()`.

**Tech Stack:** Supabase Postgres functions, Expo / React Native, Zustand. JavaScript and SQL only, no new build.

Spec: `docs/superpowers/specs/2026-12-19-people-links-design.md`. Branch: `feature/people`.

**Tested while planning (scratch copy, 2026-12-19):** with every change below `npx tsc --noEmit` is clean, all 32 self-checks pass and the iOS bundle builds. `friends.sql`, `coach.sql` and the new `people-links.sql` pass on a local Postgres (pglite), both on the new `schema.sql` and on today's schema + migration with an existing pair. Five faults planted on purpose were all caught. **Not tested:** the real Supabase project, and any screen on a phone.

**Differences from the first draft of the spec**
1. `friend_feed` needs no change: a trainee's null side already keeps their runs out of the coach's feed.
2. A coach who is also a friend opens a small page from the Your coach row, with **Remove friend**. Without it the trainee could not end only the friendship.

**After the build (2026-12-19):** an independent review led to small fixes in the screens and `useCoachStore` (request text after coaching ended, refused kudos, stale rows). The branch is right where it differs from the diffs below.

**Git (Bar's rules):** no commit until Bar has OKed the files and messages, no AI attribution, push only when told.

The diffs were made against `main` at a56cfc8. Apply them with `git apply --ignore-whitespace`: some files have Windows line endings on disk.

---

### Task 1: Database

**Files:** Create `supabase/migrations/2026-12-19-people-links.sql`, `supabase/tests/people-links.sql` · Modify `supabase/schema.sql`, `supabase/tests/coach.sql`

- [ ] **Step 1: Add the tests**

````diff
diff --git a/supabase/tests/coach.sql b/supabase/tests/coach.sql
index 05eac14..3630fbe 100644
--- a/supabase/tests/coach.sql
+++ b/supabase/tests/coach.sql
@@ -1,120 +1,120 @@
--- RA-49: checks what a coach can and can't read. Run in the Supabase SQL Editor after the coach migration.
--- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
-begin;
-
-do $$
-declare
-  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
-  r1 uuid := gen_random_uuid(); r0 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); shoe uuid := gen_random_uuid();
-  tag text := substr(md5(random()::text), 1, 8);
-  j jsonb; run jsonb; keys text[]; n int;
-begin
-  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com');
-  update public.profiles set username = 'ann_' || tag, first_name = 'Ann', last_name = 'Archer', runs_from = '2026-01-01', zone_starts = '[120,140,160,180]' where user_id = ann;
-  update public.profiles set username = 'bob_' || tag, first_name = 'Bob', last_name = 'Baker' where user_id = bob;
-  update public.profiles set username = 'cat_' || tag, first_name = 'Cat', last_name = 'Cole' where user_id = cat;
-  insert into public.shoes (id, user_id, brand, model, in_use_from, limit_km) values (shoe, ann, 'Nike', 'Pegasus', '2026-01-01', 700);
-  insert into public.runs (id, user_id, type_id, name, date, started_at, distance_km, time_sec, avg_hr, max_hr, min_hr, elev_gain, cadence, stride_m, calories,
-      source, notes, splits, segments, hr_hist, hr_curve, shoe_id, weather, edits)
-    values (r1, ann, (select id from public.run_types where user_id = ann and name = 'Easy'), 'Morning', '2026-06-01', '2026-06-01T06:00:00.123456Z',
-      10, 3000, 150, 170, 120, 55, 172, 1.1, 600, 'apple_health', 'secret note',
-      '[{"km":1,"timeSec":300,"avgHr":149,"cadence":171,"strideM":1.1}]',
-      '[{"type":"rep","label":"Step 1","distanceKm":1,"timeSec":300,"avgHr":151}]',
-      '{"119":10,"120":20,"179":30,"180":40}', '[[120,130]]', shoe, '{"tempC":20,"humidity":50}', '{"distanceKm":10.5,"maxHr":null,"name":"Easy one"}');
-  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits)
-    values (r0, ann, 'Old', '2025-06-01', '2025-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]'),
-           (r2, ann, 'Later', '2026-06-03', '2026-06-03T07:00:00Z', 4, 1300, 'apple_health', '[]');
-
-  set local role authenticated;
-
-  -- Bob asks to coach Ann
-  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
-  assert public.find_user('ann_' || tag) ->> 'coaching' = 'none', 'search: not coaching';
-  begin
-    perform public.send_coach_request(bob);
-    raise exception 'coached yourself';
-  exception when check_violation then null; end;
-  assert public.send_coach_request(ann) = 'sent' and public.send_coach_request(ann) = 'sent', 'request sent, twice is one';
-  j := public.coach_home('2026-06-01');
-  assert jsonb_array_length(j -> 'sent') = 1 and j -> 'sent' -> 0 ->> 'name' = 'Ann A' and j -> 'trainees' = '[]', 'sent: short name, no trainee yet';
-  assert public.find_user('ann_' || tag) ->> 'coaching' = 'sent', 'search: request waiting';
-  assert public.trainee_data(ann) is null, 'waiting request sees nothing';
-  assert not public.approve_coach(bob), 'nobody approves their own request';
-
-  -- Ann sees the request with the full name, and approves
-  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
-  j := public.coach_home('2026-06-01');
-  assert j -> 'received' -> 0 ->> 'name' = 'Bob Baker' and j -> 'coaches' = '[]', 'request: full name';
-  assert public.find_user('bob_' || tag) ->> 'name' = 'Bob Baker', 'search: the one who asks has a full name';
-  assert public.approve_coach(bob) and public.approve_coach(bob), 'approve, and again after a timeout';
-  j := public.coach_home('2026-06-01');
-  assert j -> 'coaches' -> 0 ->> 'name' = 'Bob Baker' and j -> 'received' = '[]', 'my coach';
-  assert public.trainee_data(bob) is null, 'the trainee sees nothing of the coach';
-  assert public.friend_feed() = '[]', 'a coach link is not a friendship';
-
-  -- Bob, now the coach
-  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
-  assert public.find_user('ann_' || tag) ->> 'coaching' = 'coach' and public.find_user('ann_' || tag) ->> 'name' = 'Ann Archer', 'search: coaching, full name';
-  j := public.coach_home('2026-06-01') -> 'trainees' -> 0;
-  assert j ->> 'name' = 'Ann Archer' and (j ->> 'weekKm')::float8 = 14.5 and (j ->> 'weekRuns')::int = 2, format('week: corrected distance, %s', j);
-  assert j ->> 'lastLabel' = 'Later' and j ->> 'lastAt' like '2026-06-03%' and j ->> 'lastDay' = '2026-06-03', format('latest run %s', j);
-  j := public.coach_home('2026-06-02') -> 'trainees' -> 0;
-  assert (j ->> 'weekKm')::float8 = 4 and (j ->> 'weekRuns')::int = 1, 'week starts where the coach says';
-  j := public.trainee_data(ann);
-  assert jsonb_array_length(j -> 'runs') = 2, 'the run before the start date is hidden';
-  run := j -> 'runs' -> 1;
-  assert run ->> 'id' = r1::text and j -> 'runs' -> 0 ->> 'id' = r2::text, 'newest first';
-  assert (run ->> 'distance_km')::float8 = 10.5 and run -> 'max_hr' = 'null' and run ->> 'name' = 'Easy one' and run -> 'edits' = '{}',
-    'edits applied, never sent';
-  assert run ->> 'notes' = 'secret note' and (run ->> 'calories')::float8 = 600 and run -> 'weather' ->> 'tempC' = '20'
-    and run -> 'splits' -> 0 ->> 'avgHr' = '149' and run -> 'hr_hist' ->> '180' = '40' and run ->> 'shoe_id' = shoe::text, 'every running field';
-  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(run) k;
-  assert keys = array['avg_hr', 'cadence', 'calories', 'date', 'distance_km', 'edits', 'elev_gain', 'healthkit_uuid', 'hr_curve', 'hr_hist',
-    'id', 'max_hr', 'min_hr', 'name', 'needs_type', 'notes', 'segments', 'shoe_id', 'source', 'splits', 'splits_mi', 'started_at',
-    'stride_m', 'sub_type', 'time_sec', 'type_id', 'weather'], format('run fields %s', keys);
-  assert j -> 'zoneStarts' = '[120,140,160,180]' and jsonb_array_length(j -> 'types') = 7 and j -> 'shoes' -> 0 ->> 'model' = 'Pegasus', 'types, shoes, zones';
-  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(j) k;
-  assert keys = array['runs', 'shoes', 'types', 'zoneStarts'], 'nothing else of the trainee';
-  assert public.friend_run(ann, r1) is null, 'coaching does not open the friend functions';
-
-  -- direct reads
-  select count(*) into n from public.runs where user_id = ann;
-  assert n = 0, 'runs stay private';
-  begin
-    perform 1 from public.coachings;
-    raise exception 'coachings readable';
-  exception when insufficient_privilege then null; end;
-  begin
-    perform private.coached_run(r) from public.runs r;
-    raise exception 'private schema usable';
-  exception when insufficient_privilege then null; end;
-
-  -- Cat, a stranger to both
-  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
-  assert public.trainee_data(ann) is null and public.coach_home('2026-06-01') -> 'trainees' = '[]', 'third user sees nothing';
-  assert not public.approve_coach(bob), 'third user approves nothing';
-  perform public.remove_coaching(bob, ann);
-  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
-  assert public.trainee_data(ann) is not null, 'third user removes nothing';
-
-  -- both directions are separate links; Ann ends Bob's coaching
-  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
-  assert public.send_coach_request(bob) = 'sent', 'the trainee may coach the coach too';
-  perform public.remove_coaching(bob, ann);
-  assert public.coach_home('2026-06-01') -> 'coaches' = '[]', 'coach removed';
-  assert jsonb_array_length(public.coach_home('2026-06-01') -> 'sent') = 1, 'the other direction stays';
-  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
-  assert public.trainee_data(ann) is null and public.coach_home('2026-06-01') -> 'trainees' = '[]', 'removed coach sees nothing';
-  assert jsonb_array_length(public.coach_home('2026-06-01') -> 'received') = 1, 'the request the other way waits';
-
-  reset role;
-  set local role anon;
-  begin
-    perform public.coach_home('2026-06-01');
-    raise exception 'signed out can read';
-  exception when insufficient_privilege then null; end;
-  reset role;
-end $$;
-
-select 'coach checks passed' as result;
-rollback;
+-- RA-49: checks what a coach can and can't read. Run in the Supabase SQL Editor after the coach migration.
+-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
+begin;
+
+do $$
+declare
+  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
+  r1 uuid := gen_random_uuid(); r0 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); shoe uuid := gen_random_uuid();
+  tag text := substr(md5(random()::text), 1, 8);
+  j jsonb; run jsonb; keys text[]; n int;
+begin
+  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com');
+  update public.profiles set username = 'ann_' || tag, first_name = 'Ann', last_name = 'Archer', runs_from = '2026-01-01', zone_starts = '[120,140,160,180]' where user_id = ann;
+  update public.profiles set username = 'bob_' || tag, first_name = 'Bob', last_name = 'Baker' where user_id = bob;
+  update public.profiles set username = 'cat_' || tag, first_name = 'Cat', last_name = 'Cole' where user_id = cat;
+  insert into public.shoes (id, user_id, brand, model, in_use_from, limit_km) values (shoe, ann, 'Nike', 'Pegasus', '2026-01-01', 700);
+  insert into public.runs (id, user_id, type_id, name, date, started_at, distance_km, time_sec, avg_hr, max_hr, min_hr, elev_gain, cadence, stride_m, calories,
+      source, notes, splits, segments, hr_hist, hr_curve, shoe_id, weather, edits)
+    values (r1, ann, (select id from public.run_types where user_id = ann and name = 'Easy'), 'Morning', '2026-06-01', '2026-06-01T06:00:00.123456Z',
+      10, 3000, 150, 170, 120, 55, 172, 1.1, 600, 'apple_health', 'secret note',
+      '[{"km":1,"timeSec":300,"avgHr":149,"cadence":171,"strideM":1.1}]',
+      '[{"type":"rep","label":"Step 1","distanceKm":1,"timeSec":300,"avgHr":151}]',
+      '{"119":10,"120":20,"179":30,"180":40}', '[[120,130]]', shoe, '{"tempC":20,"humidity":50}', '{"distanceKm":10.5,"maxHr":null,"name":"Easy one"}');
+  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits)
+    values (r0, ann, 'Old', '2025-06-01', '2025-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]'),
+           (r2, ann, 'Later', '2026-06-03', '2026-06-03T07:00:00Z', 4, 1300, 'apple_health', '[]');
+
+  set local role authenticated;
+
+  -- Bob asks to coach Ann
+  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
+  assert public.find_user('ann_' || tag) ->> 'coaching' = 'none', 'search: not coaching';
+  begin
+    perform public.send_coach_request(bob);
+    raise exception 'coached yourself';
+  exception when check_violation then null; end;
+  assert public.send_coach_request(ann) = 'sent' and public.send_coach_request(ann) = 'sent', 'request sent, twice is one';
+  j := public.coach_home('2026-06-01');
+  assert jsonb_array_length(j -> 'sent') = 1 and j -> 'sent' -> 0 ->> 'name' = 'Ann A' and j -> 'trainees' = '[]', 'sent: short name, no trainee yet';
+  assert public.find_user('ann_' || tag) ->> 'coaching' = 'sent', 'search: request waiting';
+  assert public.trainee_data(ann) is null, 'waiting request sees nothing';
+  assert not public.approve_coach(bob), 'nobody approves their own request';
+
+  -- Ann sees the request with the full name, and approves
+  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
+  j := public.coach_home('2026-06-01');
+  assert j -> 'received' -> 0 ->> 'name' = 'Bob Baker' and j -> 'coaches' = '[]', 'request: full name';
+  assert public.find_user('bob_' || tag) ->> 'name' = 'Bob Baker', 'search: the one who asks has a full name';
+  assert public.approve_coach(bob) and public.approve_coach(bob), 'approve, and again after a timeout';
+  j := public.coach_home('2026-06-01');
+  assert j -> 'coaches' -> 0 ->> 'name' = 'Bob Baker' and j -> 'received' = '[]', 'my coach';
+  assert public.trainee_data(bob) is null, 'the trainee sees nothing of the coach';
+  assert public.friend_feed() = '[]', 'a coach link is not a friendship';
+
+  -- Bob, now the coach
+  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
+  assert public.find_user('ann_' || tag) ->> 'coaching' = 'coach' and public.find_user('ann_' || tag) ->> 'name' = 'Ann Archer', 'search: coaching, full name';
+  j := public.coach_home('2026-06-01') -> 'trainees' -> 0;
+  assert j ->> 'name' = 'Ann Archer' and (j ->> 'weekKm')::float8 = 14.5 and (j ->> 'weekRuns')::int = 2, format('week: corrected distance, %s', j);
+  assert j ->> 'lastLabel' = 'Later' and j ->> 'lastAt' like '2026-06-03%' and j ->> 'lastDay' = '2026-06-03', format('latest run %s', j);
+  j := public.coach_home('2026-06-02') -> 'trainees' -> 0;
+  assert (j ->> 'weekKm')::float8 = 4 and (j ->> 'weekRuns')::int = 1, 'week starts where the coach says';
+  j := public.trainee_data(ann);
+  assert jsonb_array_length(j -> 'runs') = 2, 'the run before the start date is hidden';
+  run := j -> 'runs' -> 1;
+  assert run ->> 'id' = r1::text and j -> 'runs' -> 0 ->> 'id' = r2::text, 'newest first';
+  assert (run ->> 'distance_km')::float8 = 10.5 and run -> 'max_hr' = 'null' and run ->> 'name' = 'Easy one' and run -> 'edits' = '{}',
+    'edits applied, never sent';
+  assert run ->> 'notes' = 'secret note' and (run ->> 'calories')::float8 = 600 and run -> 'weather' ->> 'tempC' = '20'
+    and run -> 'splits' -> 0 ->> 'avgHr' = '149' and run -> 'hr_hist' ->> '180' = '40' and run ->> 'shoe_id' = shoe::text, 'every running field';
+  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(run) k;
+  assert keys = array['avg_hr', 'cadence', 'calories', 'date', 'distance_km', 'edits', 'elev_gain', 'healthkit_uuid', 'hr_curve', 'hr_hist',
+    'id', 'max_hr', 'min_hr', 'name', 'needs_type', 'notes', 'segments', 'shoe_id', 'source', 'splits', 'splits_mi', 'started_at',
+    'stride_m', 'sub_type', 'time_sec', 'type_id', 'weather'], format('run fields %s', keys);
+  assert j -> 'zoneStarts' = '[120,140,160,180]' and jsonb_array_length(j -> 'types') = 7 and j -> 'shoes' -> 0 ->> 'model' = 'Pegasus', 'types, shoes, zones';
+  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(j) k;
+  assert keys = array['kudos', 'runs', 'shoes', 'types', 'zoneStarts'], 'nothing else of the trainee';
+  assert public.friend_run(ann, r1) is null, 'coaching does not open the friend functions';
+
+  -- direct reads
+  select count(*) into n from public.runs where user_id = ann;
+  assert n = 0, 'runs stay private';
+  begin
+    perform 1 from public.coachings;
+    raise exception 'coachings readable';
+  exception when insufficient_privilege then null; end;
+  begin
+    perform private.coached_run(r) from public.runs r;
+    raise exception 'private schema usable';
+  exception when insufficient_privilege then null; end;
+
+  -- Cat, a stranger to both
+  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
+  assert public.trainee_data(ann) is null and public.coach_home('2026-06-01') -> 'trainees' = '[]', 'third user sees nothing';
+  assert not public.approve_coach(bob), 'third user approves nothing';
+  perform public.remove_coaching(bob, ann);
+  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
+  assert public.trainee_data(ann) is not null, 'third user removes nothing';
+
+  -- both directions are separate links; Ann ends Bob's coaching
+  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);
+  assert public.send_coach_request(bob) = 'sent', 'the trainee may coach the coach too';
+  perform public.remove_coaching(bob, ann);
+  assert public.coach_home('2026-06-01') -> 'coaches' = '[]', 'coach removed';
+  assert jsonb_array_length(public.coach_home('2026-06-01') -> 'sent') = 1, 'the other direction stays';
+  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
+  assert public.trainee_data(ann) is null and public.coach_home('2026-06-01') -> 'trainees' = '[]', 'removed coach sees nothing';
+  assert jsonb_array_length(public.coach_home('2026-06-01') -> 'received') = 1, 'the request the other way waits';
+
+  reset role;
+  set local role anon;
+  begin
+    perform public.coach_home('2026-06-01');
+    raise exception 'signed out can read';
+  exception when insufficient_privilege then null; end;
+  reset role;
+end $$;
+
+select 'coach checks passed' as result;
+rollback;
diff --git a/supabase/tests/people-links.sql b/supabase/tests/people-links.sql
new file mode 100644
index 0000000..0eff5a8
--- /dev/null
+++ b/supabase/tests/people-links.sql
@@ -0,0 +1,112 @@
+-- Friends who are also coach and trainee. Run in the Supabase SQL Editor after the people-links migration.
+-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
+begin;
+
+-- Who the next calls come from.
+create function pg_temp.as_user(who uuid) returns void language sql as $$
+  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
+$$;
+
+do $$
+declare
+  avi uuid := gen_random_uuid(); dana uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
+  ra uuid := gen_random_uuid(); rd uuid := gen_random_uuid(); rd0 uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
+  tag text := substr(md5(random()::text), 1, 8);
+  j jsonb;
+begin
+  insert into auth.users (id, email) values (avi, tag || 'a@example.com'), (dana, tag || 'd@example.com'), (cat, tag || 'c@example.com');
+  update public.profiles set username = 'avi_' || tag, first_name = 'Avi', last_name = 'Cohen' where user_id = avi;
+  update public.profiles set username = 'dana_' || tag, first_name = 'Dana', last_name = 'Katz', runs_from = '2026-01-01' where user_id = dana;
+  update public.profiles set username = 'cat_' || tag, first_name = 'Cat', last_name = 'Cole' where user_id = cat;
+  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits) values
+    (ra, avi, 'A', '2026-06-01', '2026-06-01T06:00:00Z', 5, 1500, 'apple_health', '[]'),
+    (rd, dana, 'D', '2026-06-02', '2026-06-02T06:00:00Z', 5, 1500, 'apple_health', '[]'),
+    (rd0, dana, 'Old', '2025-06-02', '2025-06-02T06:00:00Z', 5, 1500, 'apple_health', '[]'),
+    (rc, cat, 'C', '2026-05-01', '2026-05-01T06:00:00Z', 5, 1500, 'apple_health', '[]');
+  set local role authenticated;
+
+  -- friends first: Dana shares notes, Avi the map. Cat is Avi's friend too.
+  perform pg_temp.as_user(avi);
+  perform public.send_request(dana, array['map']); perform public.send_request(cat, '{}');
+  perform pg_temp.as_user(cat); perform public.approve_request(avi, '{}');
+  perform pg_temp.as_user(dana); perform public.approve_request(avi, array['notes']);
+  perform pg_temp.as_user(avi);
+  assert jsonb_array_length(public.friend_feed()) = 2 and public.friend_run(dana, rd) ? 'notes', 'friends see each other';
+  assert not public.set_shares(dana, null), 'a friend must choose something';
+
+  -- a request that only waits changes nothing
+  perform public.send_coach_request(dana);
+  assert jsonb_array_length(public.friend_feed()) = 2, 'waiting coach request: still in the feed';
+  perform public.remove_coaching(avi, dana);
+  assert public.friend_run(dana, rd) ? 'notes', 'cancelled coach request: her choice stays';
+
+  -- coaching starts
+  perform public.send_coach_request(dana);
+  perform pg_temp.as_user(dana); assert public.approve_coach(avi), 'approved';
+  j := public.friends_home() -> 'friends' -> 0;
+  assert j -> 'shares' = 'null' and j -> 'coachesMe' = 'true' and j -> 'coachedByMe' = 'false', format('her choice is cleared %s', j);
+  assert public.find_user('avi_' || tag) -> 'coachesMe' = 'true', 'search: he coaches me';
+  assert jsonb_array_length(public.friend_feed()) = 1 and public.friend_run(avi, ra) ? 'map', 'the trainee still sees the coach';
+  assert public.set_shares(avi, array['hr']) and public.friends_home() -> 'friends' -> 0 -> 'shares' = 'null', 'a trainee cannot store a choice for the coach';
+  perform pg_temp.as_user(avi);
+  j := public.friend_feed(null, null, 1);
+  assert jsonb_array_length(j) = 1 and j -> 0 ->> 'owner' = cat::text, 'feed without trainees, and the page is still full';
+  assert (select l -> 'coachedByMe' from jsonb_array_elements(public.friends_home() -> 'friends') l where l -> 'person' ->> 'id' = dana::text) = 'true', 'marked as my trainee';
+
+  -- kudos from a coach
+  assert public.trainee_data(dana) -> 'kudos' = '{}', 'no kudos yet';
+  assert public.set_kudos(dana, rd, true) and not public.set_kudos(dana, rd0, true), 'a coach gives kudos, not on a hidden run';
+  assert public.trainee_data(dana) -> 'kudos' -> rd::text = '{"kudos": 1, "mine": true}', 'the coach sees them';
+  perform pg_temp.as_user(cat); assert not public.set_kudos(dana, rd, true), 'a stranger cannot';
+  perform pg_temp.as_user(dana); assert public.run_kudos(rd) -> 0 ->> 'name' = 'Avi Cohen' and public.set_kudos(avi, ra, true), 'the trainee sees who, and gives back as a friend';
+
+  -- coaching ends: friends, but he sees nothing until she chooses
+  perform pg_temp.as_user(avi); perform public.remove_coaching(avi, dana);
+  assert jsonb_array_length(public.friend_feed()) = 1 and public.friend_run(dana, rd) is null and public.trainee_data(dana) is null, 'ended: nothing of hers';
+  assert not public.set_kudos(dana, rd, true), 'ended: no kudos';
+  perform pg_temp.as_user(dana);
+  j := public.friends_home() -> 'friends' -> 0;
+  assert j -> 'shares' = 'null' and j -> 'coachesMe' = 'false', 'she has to choose';
+  assert jsonb_array_length(public.run_kudos(rd)) = 1 and jsonb_array_length(public.friend_feed()) = 1, 'kudos stay, she still sees his runs';
+  assert public.set_shares(avi, array['map']), 'she chooses';
+  perform pg_temp.as_user(avi);
+  assert jsonb_array_length(public.friend_feed()) = 2 and not public.friend_run(dana, rd) ? 'notes', 'back in the feed with the new choice only';
+
+  -- the friendship ends while coaching goes on
+  perform public.send_coach_request(dana);
+  perform pg_temp.as_user(dana); perform public.approve_coach(avi); perform public.remove_friend(avi);
+  assert public.friend_feed() = '[]' and jsonb_array_length(public.run_kudos(rd)) = 1, 'she loses his runs; his kudos stay';
+  perform pg_temp.as_user(avi); assert public.trainee_data(dana) is not null, 'he still coaches';
+
+  -- she asks: nothing to choose, whatever her phone sends; coaching ends before he answers
+  perform pg_temp.as_user(dana); assert public.send_request(avi, array['hr', 'notes']) = 'sent', 'she asks';
+  perform pg_temp.as_user(avi);
+  assert public.friends_home() -> 'received' -> 0 -> 'shares' = 'null', 'request without a choice';
+  perform public.remove_coaching(avi, dana);
+  assert public.approve_request(dana, array['map']) and public.friend_run(dana, rd) is null, 'approved later: still nothing until she chooses';
+
+  -- he asks while he coaches: her approval carries no choice
+  perform public.remove_friend(dana);
+  perform public.send_coach_request(dana); perform pg_temp.as_user(dana); perform public.approve_coach(avi);
+  perform pg_temp.as_user(avi); perform public.send_request(dana, array['splits']);
+  perform pg_temp.as_user(dana); assert public.approve_request(avi, array['hr']), 'one tap';
+  assert public.friends_home() -> 'friends' -> 0 -> 'shares' = 'null' and public.friend_run(avi, ra) ? 'splits', 'only his side is chosen';
+
+  -- they coach each other: neither is in the other's feed; one end keeps the other
+  perform public.send_coach_request(avi); perform pg_temp.as_user(avi); perform public.approve_coach(dana);
+  assert jsonb_array_length(public.friend_feed()) = 1, 'only Cat';
+  perform pg_temp.as_user(dana); assert public.friend_feed() = '[]', 'both directions: not in her feed';
+  perform public.remove_coaching(avi, dana);
+  j := public.friends_home() -> 'friends' -> 0;
+  assert j -> 'coachedByMe' = 'true' and j -> 'coachesMe' = 'false' and public.trainee_data(avi) is not null, 'she still coaches him';
+
+  -- last link: kudos go
+  perform public.set_kudos(avi, ra, true);
+  perform public.remove_friend(avi); perform public.remove_coaching(dana, avi);
+  assert public.run_kudos(rd) = '[]', 'kudos go with the last link';
+  perform pg_temp.as_user(avi); assert public.run_kudos(ra) = '[]', 'in both directions';
+  reset role;
+end $$;
+
+select 'people links checks passed' as result;
+rollback;
````

- [ ] **Step 2: Add the migration**

````diff
diff --git a/supabase/migrations/2026-12-19-people-links.sql b/supabase/migrations/2026-12-19-people-links.sql
new file mode 100644
index 0000000..b4c0136
--- /dev/null
+++ b/supabase/migrations/2026-12-19-people-links.sql
@@ -0,0 +1,201 @@
+-- Friends and coaches: one place per person. Run once in the Supabase SQL Editor, then publish the app update.
+-- Rule: a trainee's side of a friendship with their coach is always null ("not chosen"), so when coaching ends
+-- the coach sees nothing until the trainee chooses.
+begin;
+
+alter table public.friendships
+  alter column requester_shares drop not null,
+  alter column addressee_shares drop not null;
+
+-- c coaches t (accepted)
+create or replace function private.coaches(c uuid, t uuid) returns boolean
+language sql stable set search_path = '' as $$
+  select exists (select 1 from public.coachings x where x.coach = c and x.trainee = t and x.accepted_at is not null)
+$$;
+
+update public.friendships f set
+  requester_shares = case when private.coaches(f.addressee, f.requester) then null else f.requester_shares end,
+  addressee_shares = case when private.coaches(f.requester, f.addressee) then null else f.addressee_shares end
+where private.coaches(f.addressee, f.requester) or private.coaches(f.requester, f.addressee);
+
+-- Kudos between two people go when their last accepted link does.
+create or replace function private.forget_kudos(a uuid, b uuid) returns void
+language sql set search_path = '' as $$
+  delete from public.kudos
+  where ((owner = a and giver = b) or (owner = b and giver = a))
+    and not private.coaches(a, b) and not private.coaches(b, a)
+    and not exists (select 1 from public.friendships f where f.accepted_at is not null
+      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)))
+$$;
+
+-- Every run the caller may see as a friend, with what its owner shares (null = not chosen yet: nothing). The one place that decides "may see".
+-- It also keeps a trainee out of their coach's feed, as a trainee's side is always null.
+-- ponytail: the feed sorts all friends' runs per request; add an index on (user_id, started_at) if it gets slow.
+create or replace view private.friend_runs as
+select r as run, case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end as shares
+from public.friendships f
+join public.runs r on r.user_id = case when f.requester = auth.uid() then f.addressee else f.requester end
+join public.profiles p on p.user_id = r.user_id
+where f.accepted_at is not null
+  and auth.uid() in (f.requester, f.addressee)
+  and case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end is not null
+  and r.date >= coalesce(p.runs_from, '-infinity'::date);
+
+-- Exact username. Strangers get "Dana K"; friends, a coach or trainee, and someone who asked you, their full name.
+-- coaching = whether I coach them: 'none' / 'sent' (waiting) / 'coach'. coachesMe = they coach me.
+create or replace function public.find_user(uname text) returns jsonb
+language plpgsql stable security definer set search_path = '' as $$
+declare
+  me  uuid := auth.uid();
+  who uuid;
+  rel text;
+  coaching text;
+  linked boolean;
+begin
+  select user_id into who from public.profiles where username = lower(trim(uname));
+  if who is null then return null; end if;
+  if who = me then rel := 'self';
+  else
+    select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
+    from public.friendships where (requester = me and addressee = who) or (requester = who and addressee = me);
+  end if;
+  rel := coalesce(rel, 'none');
+  select case when accepted_at is not null then 'coach' else 'sent' end into coaching
+  from public.coachings where coach = me and trainee = who;
+  linked := exists (select 1 from public.coachings c
+    where (c.coach = who and c.trainee = me) or (c.coach = me and c.trainee = who and c.accepted_at is not null));
+  return private.person(who, rel in ('none', 'sent') and not linked)
+    || jsonb_build_object('relation', rel, 'coaching', coalesce(coaching, 'none'), 'coachesMe', private.coaches(who, me));
+end $$;
+
+-- 'sent', or how the two are already connected ('friend' / 'sent' / 'received').
+-- Asking again while it waits replaces what I share: the app may retry after a timeout the server didn't notice.
+-- A trainee never chooses for their coach: null, whatever the phone sent.
+create or replace function public.send_request(other uuid, shares text[]) returns text
+language plpgsql security definer set search_path = '' as $$
+declare
+  me  uuid := auth.uid();
+  rel text;
+begin
+  if private.coaches(other, me) then shares := null; end if;
+  insert into public.friendships (requester, addressee, requester_shares) values (me, other, shares) on conflict do nothing;
+  update public.friendships set requester_shares = shares where requester = me and addressee = other and accepted_at is null;
+  select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
+  from public.friendships where (requester = me and addressee = other) or (requester = other and addressee = me);
+  return rel;
+end $$;
+
+-- Only the one who was asked. Approving twice (a retry) keeps the latest shares. false = the request is gone.
+create or replace function public.approve_request(other uuid, shares text[]) returns boolean
+language plpgsql security definer set search_path = '' as $$
+begin
+  if private.coaches(other, auth.uid()) then shares := null; end if;
+  update public.friendships set accepted_at = coalesce(accepted_at, now()), addressee_shares = shares
+  where requester = other and addressee = auth.uid();
+  return found;
+end $$;
+
+-- Decline, cancel and remove.
+create or replace function public.remove_friend(other uuid) returns void
+language plpgsql security definer set search_path = '' as $$
+declare me uuid := auth.uid();
+begin
+  delete from public.friendships where (requester = me and addressee = other) or (requester = other and addressee = me);
+  perform private.forget_kudos(me, other);
+end $$;
+
+-- Only the caller's own side. false = not linked, or nothing chosen.
+create or replace function public.set_shares(other uuid, shares text[]) returns boolean
+language plpgsql security definer set search_path = '' as $$
+declare me uuid := auth.uid();
+begin
+  if private.coaches(other, me) then shares := null;
+  elsif shares is null then return false; end if;
+  update public.friendships set
+    requester_shares = case when requester = me then shares else requester_shares end,
+    addressee_shares = case when addressee = me then shares else addressee_shares end
+  where (requester = me and addressee = other) or (requester = other and addressee = me);
+  return found;
+end $$;
+
+-- Friends and sent requests come with what I share; received ones with what they will share. null = not chosen.
+create or replace function public.friends_home() returns jsonb
+language sql stable security definer set search_path = '' as $$
+  with links as (
+    select case when f.requester = auth.uid() then f.addressee else f.requester end as who,
+      f.accepted_at is not null as friends, f.requester = auth.uid() as asked, f.requester_shares, f.addressee_shares
+    from public.friendships f where auth.uid() in (f.requester, f.addressee)
+  ), people as (
+    select friends, asked, private.person(who, not friends and asked) ->> 'name' as name,
+      jsonb_build_object('person', private.person(who, not friends and asked),
+        'shares', case when friends and not asked then addressee_shares else requester_shares end,
+        'coachesMe', private.coaches(who, auth.uid()), 'coachedByMe', private.coaches(auth.uid(), who)) as link
+    from links
+  )
+  select jsonb_build_object(
+    'friends',  (select coalesce(jsonb_agg(link order by name), '[]') from people where friends),
+    'received', (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and not asked),
+    'sent',     (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and asked),
+    'kudos',    (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(k.giver), 'runId', k.run_id, 'createdAt', k.created_at) order by k.created_at desc), '[]')
+                 from public.kudos k where k.owner = auth.uid() and not k.seen))
+$$;
+
+-- For a run seen as a friend or as a coach. false = the run isn't visible to the caller.
+create or replace function public.set_kudos(owner_id uuid, run uuid, given boolean) returns boolean
+language plpgsql security definer set search_path = '' as $$
+begin
+  if not exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = set_kudos.run)
+    and not (private.coaches(auth.uid(), owner_id) and exists (select 1 from private.trainee_runs(owner_id) r where r.id = set_kudos.run)) then
+    return false;
+  end if;
+  if given then
+    insert into public.kudos (owner, run_id, giver) values (owner_id, set_kudos.run, auth.uid()) on conflict do nothing;
+  else
+    delete from public.kudos k where k.owner = owner_id and k.run_id = set_kudos.run and k.giver = auth.uid();
+  end if;
+  return true;
+end $$;
+
+-- Only the trainee. Approving twice (a retry) is fine. false = the request is gone.
+-- What they shared with this person as a friend is cleared: the coach sees everything now, and nothing after it ends until they choose again.
+create or replace function public.approve_coach(coach_id uuid) returns boolean
+language plpgsql security definer set search_path = '' as $$
+declare me uuid := auth.uid();
+begin
+  update public.coachings set accepted_at = coalesce(accepted_at, now()) where coach = coach_id and trainee = me;
+  if not found then return false; end if;
+  update public.friendships set
+    requester_shares = case when requester = me then null else requester_shares end,
+    addressee_shares = case when addressee = me then null else addressee_shares end
+  where (requester = me and addressee = coach_id) or (requester = coach_id and addressee = me);
+  return true;
+end $$;
+
+-- Decline, cancel and remove, by either of the two.
+create or replace function public.remove_coaching(coach_id uuid, trainee_id uuid) returns void
+language plpgsql security definer set search_path = '' as $$
+begin
+  delete from public.coachings where coach = coach_id and trainee = trainee_id and auth.uid() in (coach, trainee);
+  if found then perform private.forget_kudos(coach_id, trainee_id); end if;
+end $$;
+
+-- Everything a coach sees of one trainee; null = not (or no longer) their coach. kudos: only runs that have some.
+create or replace function public.trainee_data(trainee_id uuid) returns jsonb
+language sql stable security definer set search_path = '' as $$
+  select case when private.coaches(auth.uid(), trainee_id) then
+    jsonb_build_object(
+      'runs',  (select coalesce(jsonb_agg(private.coached_run(r) order by r.date desc, r.started_at desc nulls last), '[]')
+                from private.trainee_runs(trainee_id) r),
+      'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'hue', t.hue)), '[]')
+                from public.run_types t where t.user_id = trainee_id and not t.deleted),
+      'shoes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'brand', s.brand, 'model', s.model, 'name', s.name, 'color', s.color)), '[]')
+                from public.shoes s where s.user_id = trainee_id),
+      'kudos', (select coalesce(jsonb_object_agg(x.run_id, jsonb_build_object('kudos', x.n, 'mine', x.mine)), '{}')
+                from (select k.run_id, count(*) as n, bool_or(k.giver = auth.uid()) as mine from public.kudos k
+                      where k.owner = trainee_id and k.run_id in (select r.id from private.trainee_runs(trainee_id) r)
+                      group by k.run_id) x),
+      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id))
+  end
+$$;
+
+commit;
````

- [ ] **Step 3: Bring `schema.sql` in line** (same function bodies; `coachings` moves above the friend functions that read it)

````diff
diff --git a/supabase/schema.sql b/supabase/schema.sql
index 843844e..aa72319 100644
--- a/supabase/schema.sql
+++ b/supabase/schema.sql
@@ -217,13 +217,13 @@ create trigger touch before insert or update on public.targets for each row exec
 create schema private;
 
 -- One row per pair, whoever asked first. accepted_at null = request waiting.
--- shares = what that side lets the other see; the allowed names are the ones private.shared_run() knows.
+-- shares = what that side lets the other see (null = not chosen: nothing; always so for a trainee towards their coach); the allowed names are the ones private.shared_run() knows.
 create table public.friendships (
   requester        uuid not null references auth.users on delete cascade,
   addressee        uuid not null references auth.users on delete cascade,
-  requester_shares text[] not null
+  requester_shares text[]
     check (requester_shares <@ array['map', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'shoe']),
-  addressee_shares text[] not null default '{}'
+  addressee_shares text[] default '{}'
     check (addressee_shares <@ array['map', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'shoe']),
   accepted_at      timestamptz,
   created_at       timestamptz not null default now(),
@@ -249,7 +249,40 @@ alter table public.friendships enable row level security;
 alter table public.kudos       enable row level security;
 revoke all on public.friendships, public.kudos from anon, authenticated;
 
--- Every run the caller may see, with what its owner shares. The one place that decides "may see".
+-- One row per coach and trainee. accepted_at null = the request waits for the trainee.
+-- The coach shares nothing; the trainee shares every run (private.coached_run).
+create table public.coachings (
+  coach       uuid not null references auth.users on delete cascade,
+  trainee     uuid not null references auth.users on delete cascade,
+  accepted_at timestamptz,
+  created_at  timestamptz not null default now(),
+  primary key (coach, trainee),
+  check (coach <> trainee)
+);
+create index coachings_trainee on public.coachings (trainee);
+
+-- No policies and no grants: the app reaches it only through the functions below.
+alter table public.coachings enable row level security;
+revoke all on public.coachings from anon, authenticated;
+
+-- c coaches t (accepted)
+create function private.coaches(c uuid, t uuid) returns boolean
+language sql stable set search_path = '' as $$
+  select exists (select 1 from public.coachings x where x.coach = c and x.trainee = t and x.accepted_at is not null)
+$$;
+
+-- Kudos between two people go when their last accepted link does.
+create function private.forget_kudos(a uuid, b uuid) returns void
+language sql set search_path = '' as $$
+  delete from public.kudos
+  where ((owner = a and giver = b) or (owner = b and giver = a))
+    and not private.coaches(a, b) and not private.coaches(b, a)
+    and not exists (select 1 from public.friendships f where f.accepted_at is not null
+      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)))
+$$;
+
+-- Every run the caller may see as a friend, with what its owner shares (null = not chosen yet: nothing). The one place that decides "may see".
+-- It also keeps a trainee out of their coach's feed, as a trainee's side is always null.
 -- ponytail: the feed sorts all friends' runs per request; add an index on (user_id, started_at) if it gets slow.
 create view private.friend_runs as
 select r as run, case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end as shares
@@ -258,6 +291,7 @@ join public.runs r on r.user_id = case when f.requester = auth.uid() then f.addr
 join public.profiles p on p.user_id = r.user_id
 where f.accepted_at is not null
   and auth.uid() in (f.requester, f.addressee)
+  and case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end is not null
   and r.date >= coalesce(p.runs_from, '-infinity'::date);
 
 create function private.person(who uuid, short boolean default false) returns jsonb
@@ -346,7 +380,7 @@ $$;
 -- What the app calls. Each one checks auth.uid() itself.
 
 -- Exact username. Strangers get "Dana K"; friends, a coach or trainee, and someone who asked you, their full name.
--- coaching = whether I coach them: 'none' / 'sent' (waiting) / 'coach'.
+-- coaching = whether I coach them: 'none' / 'sent' (waiting) / 'coach'. coachesMe = they coach me.
 create function public.find_user(uname text) returns jsonb
 language plpgsql stable security definer set search_path = '' as $$
 declare
@@ -369,17 +403,19 @@ begin
   linked := exists (select 1 from public.coachings c
     where (c.coach = who and c.trainee = me) or (c.coach = me and c.trainee = who and c.accepted_at is not null));
   return private.person(who, rel in ('none', 'sent') and not linked)
-    || jsonb_build_object('relation', rel, 'coaching', coalesce(coaching, 'none'));
+    || jsonb_build_object('relation', rel, 'coaching', coalesce(coaching, 'none'), 'coachesMe', private.coaches(who, me));
 end $$;
 
 -- 'sent', or how the two are already connected ('friend' / 'sent' / 'received').
 -- Asking again while it waits replaces what I share: the app may retry after a timeout the server didn't notice.
+-- A trainee never chooses for their coach: null, whatever the phone sent.
 create function public.send_request(other uuid, shares text[]) returns text
 language plpgsql security definer set search_path = '' as $$
 declare
   me  uuid := auth.uid();
   rel text;
 begin
+  if private.coaches(other, me) then shares := null; end if;
   insert into public.friendships (requester, addressee, requester_shares) values (me, other, shares) on conflict do nothing;
   update public.friendships set requester_shares = shares where requester = me and addressee = other and accepted_at is null;
   select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
@@ -391,6 +427,7 @@ end $$;
 create function public.approve_request(other uuid, shares text[]) returns boolean
 language plpgsql security definer set search_path = '' as $$
 begin
+  if private.coaches(other, auth.uid()) then shares := null; end if;
   update public.friendships set accepted_at = coalesce(accepted_at, now()), addressee_shares = shares
   where requester = other and addressee = auth.uid();
   return found;
@@ -402,14 +439,16 @@ language plpgsql security definer set search_path = '' as $$
 declare me uuid := auth.uid();
 begin
   delete from public.friendships where (requester = me and addressee = other) or (requester = other and addressee = me);
-  delete from public.kudos where (owner = me and giver = other) or (owner = other and giver = me);
+  perform private.forget_kudos(me, other);
 end $$;
 
--- Only the caller's own side.
+-- Only the caller's own side. false = not linked, or nothing chosen.
 create function public.set_shares(other uuid, shares text[]) returns boolean
 language plpgsql security definer set search_path = '' as $$
 declare me uuid := auth.uid();
 begin
+  if private.coaches(other, me) then shares := null;
+  elsif shares is null then return false; end if;
   update public.friendships set
     requester_shares = case when requester = me then shares else requester_shares end,
     addressee_shares = case when addressee = me then shares else addressee_shares end
@@ -417,7 +456,7 @@ begin
   return found;
 end $$;
 
--- Friends and sent requests come with what I share; received ones with what they will share.
+-- Friends and sent requests come with what I share; received ones with what they will share. null = not chosen.
 create function public.friends_home() returns jsonb
 language sql stable security definer set search_path = '' as $$
   with links as (
@@ -425,14 +464,16 @@ language sql stable security definer set search_path = '' as $$
       f.accepted_at is not null as friends, f.requester = auth.uid() as asked, f.requester_shares, f.addressee_shares
     from public.friendships f where auth.uid() in (f.requester, f.addressee)
   ), people as (
-    select friends, asked, private.person(who, not friends and asked) as person,
-      case when friends and not asked then addressee_shares else requester_shares end as shares
+    select friends, asked, private.person(who, not friends and asked) ->> 'name' as name,
+      jsonb_build_object('person', private.person(who, not friends and asked),
+        'shares', case when friends and not asked then addressee_shares else requester_shares end,
+        'coachesMe', private.coaches(who, auth.uid()), 'coachedByMe', private.coaches(auth.uid(), who)) as link
     from links
   )
   select jsonb_build_object(
-    'friends',  (select coalesce(jsonb_agg(jsonb_build_object('person', person, 'shares', shares) order by person ->> 'name'), '[]') from people where friends),
-    'received', (select coalesce(jsonb_agg(jsonb_build_object('person', person, 'shares', shares) order by person ->> 'name'), '[]') from people where not friends and not asked),
-    'sent',     (select coalesce(jsonb_agg(jsonb_build_object('person', person, 'shares', shares) order by person ->> 'name'), '[]') from people where not friends and asked),
+    'friends',  (select coalesce(jsonb_agg(link order by name), '[]') from people where friends),
+    'received', (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and not asked),
+    'sent',     (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and asked),
     'kudos',    (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(k.giver), 'runId', k.run_id, 'createdAt', k.created_at) order by k.created_at desc), '[]')
                  from public.kudos k where k.owner = auth.uid() and not k.seen))
 $$;
@@ -458,11 +499,12 @@ language sql stable security definer set search_path = '' as $$
   from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = friend_run.run
 $$;
 
--- false = the run isn't visible to the caller.
+-- For a run seen as a friend or as a coach. false = the run isn't visible to the caller.
 create function public.set_kudos(owner_id uuid, run uuid, given boolean) returns boolean
 language plpgsql security definer set search_path = '' as $$
 begin
-  if not exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = set_kudos.run) then
+  if not exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = set_kudos.run)
+    and not (private.coaches(auth.uid(), owner_id) and exists (select 1 from private.trainee_runs(owner_id) r where r.id = set_kudos.run)) then
     return false;
   end if;
   if given then
@@ -500,22 +542,6 @@ grant execute on function
 -- ─── Coach (RA-49) ───────────────────────────────────────────────────────────
 -- Check after any change here: supabase/tests/coach.sql (and supabase/tests/friends.sql)
 
--- One row per coach and trainee. accepted_at null = the request waits for the trainee.
--- The coach shares nothing; the trainee shares every run (private.coached_run).
-create table public.coachings (
-  coach       uuid not null references auth.users on delete cascade,
-  trainee     uuid not null references auth.users on delete cascade,
-  accepted_at timestamptz,
-  created_at  timestamptz not null default now(),
-  primary key (coach, trainee),
-  check (coach <> trainee)
-);
-create index coachings_trainee on public.coachings (trainee);
-
--- No policies and no grants: the app reaches it only through the functions below.
-alter table public.coachings enable row level security;
-revoke all on public.coachings from anon, authenticated;
-
 -- A coach reads each trainee's runs by day (up to ~100 trainees per call).
 create index runs_user_date on public.runs (user_id, date);
 
@@ -577,18 +603,27 @@ begin
 end $$;
 
 -- Only the trainee. Approving twice (a retry) is fine. false = the request is gone.
+-- What they shared with this person as a friend is cleared: the coach sees everything now, and nothing after it ends until they choose again.
 create function public.approve_coach(coach_id uuid) returns boolean
 language plpgsql security definer set search_path = '' as $$
+declare me uuid := auth.uid();
 begin
-  update public.coachings set accepted_at = coalesce(accepted_at, now()) where coach = coach_id and trainee = auth.uid();
-  return found;
+  update public.coachings set accepted_at = coalesce(accepted_at, now()) where coach = coach_id and trainee = me;
+  if not found then return false; end if;
+  update public.friendships set
+    requester_shares = case when requester = me then null else requester_shares end,
+    addressee_shares = case when addressee = me then null else addressee_shares end
+  where (requester = me and addressee = coach_id) or (requester = coach_id and addressee = me);
+  return true;
 end $$;
 
 -- Decline, cancel and remove, by either of the two.
 create function public.remove_coaching(coach_id uuid, trainee_id uuid) returns void
-language sql security definer set search_path = '' as $$
-  delete from public.coachings where coach = coach_id and trainee = trainee_id and auth.uid() in (coach, trainee)
-$$;
+language plpgsql security definer set search_path = '' as $$
+begin
+  delete from public.coachings where coach = coach_id and trainee = trainee_id and auth.uid() in (coach, trainee);
+  if found then perform private.forget_kudos(coach_id, trainee_id); end if;
+end $$;
 
 -- My trainees (with this week and the latest run), coach requests I sent, my coaches, coach requests waiting for me.
 create function public.coach_home(week_from date) returns jsonb
@@ -607,11 +642,10 @@ language sql stable security definer set search_path = '' as $$
     'received', (select coalesce(jsonb_agg(private.person(t.who)), '[]') from theirs t where t.accepted_at is null))
 $$;
 
--- Everything a coach sees of one trainee; null = not (or no longer) their coach.
+-- Everything a coach sees of one trainee; null = not (or no longer) their coach. kudos: only runs that have some.
 create function public.trainee_data(trainee_id uuid) returns jsonb
 language sql stable security definer set search_path = '' as $$
-  select case when exists (select 1 from public.coachings c
-      where c.coach = auth.uid() and c.trainee = trainee_id and c.accepted_at is not null) then
+  select case when private.coaches(auth.uid(), trainee_id) then
     jsonb_build_object(
       'runs',  (select coalesce(jsonb_agg(private.coached_run(r) order by r.date desc, r.started_at desc nulls last), '[]')
                 from private.trainee_runs(trainee_id) r),
@@ -619,6 +653,10 @@ language sql stable security definer set search_path = '' as $$
                 from public.run_types t where t.user_id = trainee_id and not t.deleted),
       'shoes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'brand', s.brand, 'model', s.model, 'name', s.name, 'color', s.color)), '[]')
                 from public.shoes s where s.user_id = trainee_id),
+      'kudos', (select coalesce(jsonb_object_agg(x.run_id, jsonb_build_object('kudos', x.n, 'mine', x.mine)), '{}')
+                from (select k.run_id, count(*) as n, bool_or(k.giver = auth.uid()) as mine from public.kudos k
+                      where k.owner = trainee_id and k.run_id in (select r.id from private.trainee_runs(trainee_id) r)
+                      group by k.run_id) x),
       'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id))
   end
 $$;
````

- [ ] **Step 4: Run on a local Postgres.** In a scratch folder: `npm install @electric-sql/pglite@0.2` and a small Node script that creates the roles `anon` / `authenticated`, `auth.users (id uuid primary key, email text)`, `auth.uid()` reading `request.jwt.claims`, and `storage.buckets (id text primary key, name text, public boolean)`. Run `schema.sql`, then the three files in `supabase/tests/`. Then again with the old `schema.sql` (`git show main:supabase/schema.sql`) + the migration. Expected: no error.

### Task 2: Logic, calls and stores

**Files:** Modify `src/friends/friends.ts`, `src/coach/coach.ts` (+ their checks), `src/api/friends.ts`, `src/store/useFriendsStore.ts`, `src/store/useCoachStore.ts`

- [ ] **Step 1: Add the checks**

````diff
diff --git a/src/coach/coach.check.ts b/src/coach/coach.check.ts
index 6927127..0746249 100644
--- a/src/coach/coach.check.ts
+++ b/src/coach/coach.check.ts
@@ -1,7 +1,7 @@
 // Run: node src/coach/coach.check.ts
 import type { RunRow } from '../db/merge.ts'
 import type { Run } from '../types/index.ts'
-import { fromServer, hasNew, lastRunText, monthYear, weekFrom, isNewRun, matches, newestAt, summary, traineeList, type Trainee } from './coach.ts'
+import { fromServer, hasNew, lastRunText, monthYear, weekFrom, isNewRun, matches, newestAt, summary, traineeList, withTraineeKudos, type Trainee } from './coach.ts'
 
 function eq(actual: unknown, expected: unknown, msg: string) {
   const a = JSON.stringify(actual), e = JSON.stringify(expected)
@@ -36,16 +36,22 @@ const row = (id: string, date: string, distance_km: number, time_sec: number, hr
   notes: null, splits: [], segments: null, hr_hist, hr_curve: null, needs_type: false, weather: null, edits: {},
 })
 const set = fromServer({ runs: [row('a', '2026-06-10', 10, 3000, { '130': 600, '150': 1200 }), row('b', '2026-06-02', 5, 1500)],
-  types: [{ id: 't1', name: 'Easy', hue: 170 }], shoes: [], zoneStarts: null }, new Date(2026, 5, 10))
+  types: [{ id: 't1', name: 'Easy', hue: 170 }], shoes: [], zoneStarts: null, kudos: { a: { kudos: 2, mine: false } } }, new Date(2026, 5, 10))
 eq(set.runs.map(r => [r.id, r.distanceKm, r.edits]), [['a', 10, {}], ['b', 5, {}]], 'rows → runs')
 eq(set.typeMap.t1, { id: 't1', name: 'Easy', hue: 170, defaultShoeId: null }, 'run types')
 eq(set.starts.length, 4, 'no saved zone starts → default ones')
 eq(Object.keys(set.eff).sort(), ['a', 'b'], 'sub-types worked out for every run')
-eq(fromServer({ runs: [], types: [], shoes: [], zoneStarts: [120, 140, 160, 180] }, new Date()).starts, [120, 140, 160, 180], 'saved zone starts win')
+eq(fromServer({ runs: [], types: [], shoes: [], zoneStarts: [120, 140, 160, 180], kudos: {} }, new Date()).starts, [120, 140, 160, 180], 'saved zone starts win')
+
+// kudos from the coach
+eq(withTraineeKudos(set, 'a', true).kudos.a, { kudos: 3, mine: true }, 'given')
+eq(withTraineeKudos(set, 'b', true).kudos.b, { kudos: 1, mine: true }, 'the first one')
+eq(withTraineeKudos(withTraineeKudos(set, 'a', true), 'a', false).kudos.a, { kudos: 2, mine: false }, 'taken back')
+eq(withTraineeKudos(set, 'b', false) === set, true, 'nothing to take back')
 
 // page numbers: Wed 10 Jun 2026; Sunday weeks start 7 Jun, Monday weeks 8 Jun
 const runs: Run[] = set.runs.concat(fromServer({ runs: [row('c', '2026-06-07', 8, 2400), row('d', '2026-05-12', 6, 1800), row('e', '2026-05-11', 20, 6000), row('f', '2026-06-11', 3, 900)],
-  types: [], shoes: [], zoneStarts: null }, new Date()).runs)
+  types: [], shoes: [], zoneStarts: null, kudos: {} }, new Date()).runs)
 const today = new Date(2026, 5, 10, 9)
 const sun = summary(runs, today, 0, [120, 140, 160, 180])
 eq(sun.d30, { km: 29, runs: 4, pace: 300, zone: { n: 3, pct: 67 } }, 'last 30 days: 12 May – 10 Jun, a later run left out')
diff --git a/src/friends/friends.check.ts b/src/friends/friends.check.ts
index 2a38535..876145a 100644
--- a/src/friends/friends.check.ts
+++ b/src/friends/friends.check.ts
@@ -1,7 +1,7 @@
 // Run: node src/friends/friends.check.ts
 import {
-  asRun, cleanUsername, DEFAULT_SHARES, initials, mergeFeed, names, sharesText, toggleShare, validUsername, withKudos,
-  type FeedItem, type Person,
+  asRun, cleanUsername, DEFAULT_SHARES, inFeed, initials, justFriends, linkMode, mergeFeed, names, removeFriendText, sharesText, toChoose, toggleShare,
+  validUsername, withKudos, type FeedItem, type Link, type Person,
 } from './friends.ts'
 
 function eq(actual: unknown, expected: unknown, msg: string) {
@@ -31,6 +31,17 @@ eq(names([a, b, c, d]), 'Dana Katz, Yoni Levi and 2 others', 'four')
 eq(names([a, a, b]), 'Dana Katz and Yoni Levi', 'same person twice')
 eq([initials('Dana Katz'), initials('bar'), initials('Mary Ann Smith'), initials(' ')], ['DK', 'B', 'MA', '?'], 'initials')
 
+// one place per person
+const l = (person: Person, shares: Link['shares'], coachesMe = false, coachedByMe = false): Link => ({ person, shares, coachesMe, coachedByMe })
+const links = [l(a, ['map']), l(b, null, true), l(c, [], false, true), l(d, null)]  // friend, my coach, my trainee, stopped coaching me
+const ids = (x: Link[]) => x.map(y => y.person.id)
+eq(ids(inFeed(links)), ['a', 'b', 'd'], 'feed: everyone but my trainee')
+eq(ids(justFriends(links)), ['a', 'd'], 'friends list: no coach, no trainee')
+eq(ids(toChoose(links)), ['d'], 'only the former coach waits for my choice')
+eq(ids(toChoose([l(a, null, false, true), l(b, null, true, true)])), ['a'], 'I still coach them, they stopped coaching me')
+eq(links.map(linkMode), ['edit', 'coach', 'edit', 'choose'], 'sharing page; an empty choice is a choice')
+eq(links.map(x => removeFriendText(x).includes('kudos')), [true, false, false, true], 'kudos go only with the last link')
+
 // feed
 const item = (owner: string, id: string): FeedItem => ({
   id, owner, date: '2026-12-16', startedAt: '2026-12-16T06:00:00Z', distanceKm: 8.2, timeSec: 2710, person: p(owner, owner), kudos: 1, mine: false,
````

- [ ] **Step 2: Run them.** `node src/friends/friends.check.ts` and `node src/coach/coach.check.ts`. Expected: both FAIL (missing exports).

- [ ] **Step 3: Implement**

````diff
diff --git a/src/api/friends.ts b/src/api/friends.ts
index ce32ebb..a13b98b 100644
--- a/src/api/friends.ts
+++ b/src/api/friends.ts
@@ -30,10 +30,10 @@ export async function claimUsername(userId: string, username: string): Promise<'
 
 export const FEED_PAGE = 30
 
-/** data null = nobody has that name. */
+/** data null = nobody has that name. shares null below = the other one coaches me: nothing to choose. */
 export const findUser = (uname: string) => call<Found | null>('find_user', { uname })
-export const sendRequest = (other: string, shares: Share[]) => call<Relation>('send_request', { other, shares })
-export const approveRequest = (other: string, shares: Share[]) => call<boolean>('approve_request', { other, shares })
+export const sendRequest = (other: string, shares: Share[] | null) => call<Relation>('send_request', { other, shares })
+export const approveRequest = (other: string, shares: Share[] | null) => call<boolean>('approve_request', { other, shares })
 /** Decline, cancel and remove. */
 export const removeFriend = (other: string) => call<null>('remove_friend', { other })
 export const setShares = (other: string, shares: Share[]) => call<boolean>('set_shares', { other, shares })
diff --git a/src/coach/coach.ts b/src/coach/coach.ts
index ef52482..70647f7 100644
--- a/src/coach/coach.ts
+++ b/src/coach/coach.ts
@@ -21,29 +21,42 @@ export interface Trainee extends Person {
 export interface Coach extends Person { since: string }
 export interface CoachHome { trainees: Trainee[]; sent: Person[]; coaches: Coach[]; received: Person[] }
 export interface TraineeShoe { id: string; brand: string; model: string; name: string | null; color: ColorKey | null }
+export interface RunKudos { kudos: number; mine: boolean }
 export interface TraineeData {
   runs: RunRow[]                            // edits already applied by the server
   types: { id: string; name: string; hue: number }[]
   shoes: TraineeShoe[]
   zoneStarts: Starts | null
+  kudos: Record<string, RunKudos>           // by run id; only runs that have some
 }
 
 /** One trainee's runs and what the run screen needs to show them. Memory only, never the run store. */
 export interface TraineeSet {
   runs: Run[]; types: RunType[]; typeMap: Record<string, RunType>; shoes: TraineeShoe[]; starts: Starts
   eff: Record<string, SubType | null>  // saved ?? detected sub-types, worked out once per load
+  kudos: Record<string, RunKudos>
 }
 
 export function fromServer(d: TraineeData, today: Date): TraineeSet {
   const runs = d.runs.map(rowToRun)
   const types: RunType[] = d.types.map(t => ({ ...t, defaultShoeId: null }))
   return {
-    runs, types, typeMap: Object.fromEntries(types.map(t => [t.id, t])), shoes: d.shoes, eff: effectiveAll(runs, fartlekIds(types)),
+    runs, types, typeMap: Object.fromEntries(types.map(t => [t.id, t])), shoes: d.shoes, eff: effectiveAll(runs, fartlekIds(types)), kudos: d.kudos,
     // a trainee whose phone never saved zone starts: the default method on their runs' HRmax
     starts: d.zoneStarts ?? zoneStarts(null, effectiveHrMax(null, runs, today)),
   }
 }
 
+/** My kudos on one of their runs on / off; the same set when nothing changes. */
+export function withTraineeKudos(set: TraineeSet, run: string, on: boolean): TraineeSet {
+  const now = set.kudos[run] ?? { kudos: 0, mine: false }
+  return now.mine === on ? set : { ...set, kudos: { ...set.kudos, [run]: { kudos: now.kudos + (on ? 1 : -1), mine: on } } }
+}
+
+/** The question before a coach removes a trainee. */
+export const removeTraineeText = (first: string, friends: boolean) =>
+  friends ? `You're still friends. You'll see ${first}'s runs again once they choose what to share.` : `You won't see ${first}'s runs any more.`
+
 // ─── Trainees list ───────────────────────────────────────────────────────────
 
 /** Typed anywhere in the name or username, any case. */
diff --git a/src/friends/friends.ts b/src/friends/friends.ts
index 6600910..28ef05e 100644
--- a/src/friends/friends.ts
+++ b/src/friends/friends.ts
@@ -28,8 +28,10 @@ export const sharesText = (on: readonly Share[]) =>
 
 export interface Person { id: string; username: string | null; name: string }
 export type Relation = 'none' | 'sent' | 'received' | 'friend' | 'self'
-export interface Found extends Person { relation: Relation; coaching: 'none' | 'sent' | 'coach' }  // coaching: whether I coach them (RA-49)
-export interface Link { person: Person; shares: Share[] }  // friends + sent: what I share; received: what they will share
+export interface Found extends Person { relation: Relation; coaching: 'none' | 'sent' | 'coach'; coachesMe: boolean }  // coaching: whether I coach them (RA-49)
+/** friends + sent: what I share; received: what they will share. null = not chosen: the other side sees nothing
+ *  (always so for a trainee towards their coach, who sees everything anyway). */
+export interface Link { person: Person; shares: Share[] | null; coachesMe: boolean; coachedByMe: boolean }
 export interface NewKudos { person: Person; runId: string; createdAt: string }
 export interface Home { friends: Link[]; received: Link[]; sent: Link[]; kudos: NewKudos[] }  // kudos: not opened yet, newest first
 
@@ -48,6 +50,26 @@ export interface FriendRun extends FeedItem {
   shoe?: { brand: string; model: string; name: string | null } | null
 }
 
+// ─── One place per person ────────────────────────────────────────────────────
+
+/** Friends whose runs are in the Friends feed: the people I coach are under Trainees instead. */
+export const inFeed = (friends: readonly Link[]): Link[] => friends.filter(l => !l.coachedByMe)
+/** Rows under Your friends: my coaches and my trainees have their own place. */
+export const justFriends = (friends: readonly Link[]): Link[] => friends.filter(l => !l.coachedByMe && !l.coachesMe)
+/** Friends who see nothing of mine until I choose: they stopped coaching me. */
+export const toChoose = (friends: readonly Link[]): Link[] => friends.filter(l => l.shares == null && !l.coachesMe)
+/** What the sharing page shows for a friend. */
+export const linkMode = (l: Link): 'coach' | 'choose' | 'edit' => (l.coachesMe ? 'coach' : l.shares == null ? 'choose' : 'edit')
+
+/** The question before a friendship ends. */
+export function removeFriendText(l: Pick<Link, 'person' | 'coachesMe' | 'coachedByMe'>): string {
+  const first = l.person.name.split(' ')[0]
+  if (l.coachesMe && l.coachedByMe) return 'You still coach each other and see each other’s runs.'
+  if (l.coachesMe) return `You won't see ${first}'s runs any more. ${first} still sees yours as your coach.`
+  if (l.coachedByMe) return `${first} won't see your runs any more. You still see theirs as their coach.`
+  return "You won't see each other's runs any more, and kudos between you are deleted."
+}
+
 // ─── Helpers ─────────────────────────────────────────────────────────────────
 
 export const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?'
diff --git a/src/store/useCoachStore.ts b/src/store/useCoachStore.ts
index 4387e2d..d7ae4ad 100644
--- a/src/store/useCoachStore.ts
+++ b/src/store/useCoachStore.ts
@@ -2,7 +2,8 @@
 // totals, badges or targets. Only `seen` (newest run start shown per trainee) is kept on this phone, for the new-run dots.
 import { create } from 'zustand'
 import { coachHome, traineeData } from '../api/coach'
-import { fromServer, weekFrom, type CoachHome, type TraineeSet } from '../coach/coach'
+import { setKudos } from '../api/friends'
+import { fromServer, weekFrom, withTraineeKudos, type CoachHome, type TraineeSet } from '../coach/coach'
 import { getMeta, setMeta } from '../db/queries'
 import { unitsNow } from './useProfileStore'
 
@@ -15,6 +16,8 @@ type State = {
   /** false = couldn't load (offline); what was loaded before stays. */
   loadTrainee: (id: string) => Promise<boolean>
   markSeen: (id: string, at: string) => void
+  /** Shows at once, goes back if the server refuses. false = it went back; null = ignored, one is on its way for this run. */
+  giveKudos: (id: string, run: string, on: boolean) => Promise<boolean | null>
   /** After removing a trainee: their runs leave memory. */
   drop: (id: string) => void
   reset: () => void
@@ -28,6 +31,7 @@ function readSeen(): Record<string, string> {
 const EMPTY = { home: null, failed: false, trainees: {}, seen: {} }
 let epoch = 0        // bumped by reset (logout): an answer that was on its way must not show for the next user
 let homeRequest = 0  // an older home answer is dropped
+const givingKudos = new Set<string>()
 
 export const useCoachStore = create<State>((set, get) => ({
   ...EMPTY,
@@ -55,6 +59,21 @@ export const useCoachStore = create<State>((set, get) => ({
     setMeta(SEEN, JSON.stringify(seen))
   },
 
+  giveKudos: async (id, run, on) => {
+    if (givingKudos.has(run)) return null
+    givingKudos.add(run)
+    const e = epoch
+    const show = (v: boolean) => set(s => {
+      const t = s.trainees[id]
+      return t && t !== 'gone' ? { trainees: { ...s.trainees, [id]: withTraineeKudos(t, run, v) } } : {}
+    })
+    show(on)
+    const ok = (await setKudos(id, run, on))?.data === true
+    givingKudos.delete(run)
+    if (!ok && e === epoch) show(!on)
+    return ok
+  },
+
   drop: id => set(s => { const { [id]: _, ...rest } = s.trainees; return { trainees: rest } }),
 
   reset: () => { epoch++; set(EMPTY) },
diff --git a/src/store/useFriendsStore.ts b/src/store/useFriendsStore.ts
index 43b194d..a6ba178 100644
--- a/src/store/useFriendsStore.ts
+++ b/src/store/useFriendsStore.ts
@@ -61,8 +61,8 @@ export const useFriendsStore = create<State>((set, get) => ({
 
   saveShares: async (id, shares) => {
     const e = epoch
-    const before = get().home?.friends.find(l => l.person.id === id)?.shares
-    const show = (v: Share[]) => {
+    const before = get().home?.friends.find(l => l.person.id === id)
+    const show = (v: Share[] | null) => {
       homeRequest++  // a home answer on its way still has the old choice
       set(s => (s.home ? { home: { ...s.home, friends: s.home.friends.map(l => (l.person.id === id ? { ...l, shares: v } : l)) } } : {}))
     }
@@ -71,7 +71,7 @@ export const useFriendsStore = create<State>((set, get) => ({
     saving = turn
     const ok = (await turn)?.data === true
     if (e !== epoch) return ok
-    if (!ok && before) show(before)
+    if (!ok && before) show(before.shares)
     await get().loadHome()
     return ok
   },
````

- [ ] **Step 4: Run both again.** Expected: "friends checks passed" and the coach check without an error.

### Task 3: Screens

**Files:** Create `src/components/TraineeKudos.tsx` · Modify `app/(tabs)/_layout.tsx`, `app/friends/index.tsx`, `app/friends/[id].tsx`, `app/run/[id].tsx`, `app/trainee/[tid].tsx`, `src/components/FriendsFeed.tsx`, `src/components/TraineesList.tsx`, `src/run/RunSource.tsx` (comment)

Looks stay as they are; the redesign is the next spec.

- [ ] **Step 1: Apply**

````diff
diff --git a/app/(tabs)/_layout.tsx b/app/(tabs)/_layout.tsx
index c2cd53c..1e746e4 100644
--- a/app/(tabs)/_layout.tsx
+++ b/app/(tabs)/_layout.tsx
@@ -2,6 +2,7 @@ import { useEffect } from 'react'
 import { useIsFocused, useRouter } from 'expo-router'
 import { NativeTabs } from 'expo-router/native-tabs'
 import { useNews } from '../../src/achievements/useAchievements'
+import { toChoose } from '../../src/friends/friends'
 import { useFriendsStore } from '../../src/store/useFriendsStore'
 import { useCoachStore } from '../../src/store/useCoachStore'
 import { useProfileStore, useZoneStarts } from '../../src/store/useProfileStore'
@@ -36,7 +37,7 @@ function useSavedZones() {
 export default function TabLayout() {
   useMoment()
   useSavedZones()
-  const friendNews = useFriendsStore(s => !!s.home && s.home.received.length + s.home.kudos.length > 0)
+  const friendNews = useFriendsStore(s => !!s.home && s.home.received.length + s.home.kudos.length + toChoose(s.home.friends).length > 0)
   const coachRequest = useCoachStore(s => (s.home?.received.length ?? 0) > 0)  // RA-49
   const waiting = friendNews || coachRequest
   return (
diff --git a/app/friends/[id].tsx b/app/friends/[id].tsx
index 0489c15..9263f52 100644
--- a/app/friends/[id].tsx
+++ b/app/friends/[id].tsx
@@ -1,10 +1,11 @@
-// RA-48: what one person sees of my runs. mode: send = before asking, approve = answering their request, edit = a friend (saves per tap).
+// RA-48: what one person sees of my runs. mode: send = before asking, approve = answering their request, edit = a friend (saves per tap),
+// choose = they stopped coaching me and see nothing until I save, coach = a friend who coaches me: nothing to choose.
 import { useState } from 'react'
 import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
 import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
 import { approveRequest, removeFriend, sendRequest } from '../../src/api/friends'
 import { PersonRow } from '../../src/components/Person'
-import { DEFAULT_SHARES, SHARE_LABEL, SHARES, toggleShare, type Share } from '../../src/friends/friends'
+import { DEFAULT_SHARES, removeFriendText, SHARE_LABEL, SHARES, toggleShare, type Share } from '../../src/friends/friends'
 import { useFriendsStore } from '../../src/store/useFriendsStore'
 import { Group, Section } from '../../src/components/ui'
 import { buttons, font, palette, shape } from '../../src/utils/tokens'
@@ -13,11 +14,11 @@ const failed = () => Alert.alert("Couldn't save", 'Check your connection and try
 
 export default function FriendSharing() {
   const router = useRouter()
-  const { id, mode, name, username } = useLocalSearchParams<{ id: string; mode: 'send' | 'approve' | 'edit'; name: string; username: string }>()
+  const { id, mode, name, username } = useLocalSearchParams<{ id: string; mode: 'send' | 'approve' | 'edit' | 'choose' | 'coach'; name: string; username: string }>()
   const navigation = useNavigation()
   const { home, refresh, saveShares } = useFriendsStore()
   const friend = home?.friends.find(l => l.person.id === id)
-  const [picked, setPicked] = useState<Share[]>(DEFAULT_SHARES)  // send / approve: chosen here, sent with the button
+  const [picked, setPicked] = useState<Share[]>(DEFAULT_SHARES)  // send / approve / choose: chosen here, sent with the button
   const shares = mode === 'edit' ? friend?.shares ?? [] : picked
   const [busy, setBusy] = useState(false)
   const leave = () => { if (navigation.isFocused()) router.back() }  // the user may have gone back while the answer was on its way
@@ -37,6 +38,11 @@ export default function FriendSharing() {
   const submit = async () => {
     if (busy) return
     setBusy(true)
+    if (mode === 'choose') {
+      const ok = await saveShares(id, shares)
+      setBusy(false)
+      return ok ? leave() : failed()
+    }
     const res = mode === 'send' ? await sendRequest(id, shares) : await approveRequest(id, shares)
     setBusy(false)
     if (!res) return failed()
@@ -46,7 +52,7 @@ export default function FriendSharing() {
     leave()
   }
 
-  const remove = () => Alert.alert(`Remove ${name}?`, "You won't see each other's runs any more, and kudos between you are deleted.", [
+  const remove = () => Alert.alert(`Remove ${name}?`, removeFriendText({ person: { id, name, username }, coachesMe: !!friend?.coachesMe, coachedByMe: !!friend?.coachedByMe }), [
     { text: 'Cancel', style: 'cancel' },
     { text: 'Remove', style: 'destructive', onPress: async () => {
       if (!(await removeFriend(id))) return failed()
@@ -59,9 +65,14 @@ export default function FriendSharing() {
     <ScrollView style={s.safe} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
         <PersonRow name={name} sub={username ? `@${username}` : null} />
         <Section title={`What ${first} sees`} />
-        <Text style={font.caption}>Always shared: date, distance, time and pace. This is about all your runs, past ones too.</Text>
+        {mode === 'coach' ? (
+          <Text style={font.support}>{first} is your coach and sees all your runs. If that ends, you choose what {first} sees as a friend.</Text>
+        ) : (
+          <Text style={font.caption}>Always shared: date, distance, time and pace. This is about all your runs, past ones too.</Text>
+        )}
+        {mode === 'choose' && <Text style={font.caption}>{first} sees none of your runs until you save.</Text>}
 
-        <Group>
+        {mode !== 'coach' && <Group>
           {SHARES.map(x => (
             <View key={x} style={s.row}>
               <View style={{ flex: 1, gap: 2 }}>
@@ -72,15 +83,16 @@ export default function FriendSharing() {
                 trackColor={{ true: palette.running, false: palette.fill }} ios_backgroundColor={palette.fill} />
             </View>
           ))}
-        </Group>
+        </Group>}
 
-        {mode === 'edit' ? (
-          <TouchableOpacity onPress={remove} activeOpacity={0.7} style={s.remove}><Text style={s.removeText}>Remove friend</Text></TouchableOpacity>
-        ) : (
+        {(mode === 'send' || mode === 'approve' || mode === 'choose') && (
           <TouchableOpacity style={[buttons.primary, s.cta, busy && { opacity: 0.5 }]} onPress={submit} disabled={busy} activeOpacity={0.82}>
-            <Text style={buttons.primaryText}>{mode === 'send' ? 'Send request' : 'Approve'}</Text>
+            <Text style={buttons.primaryText}>{mode === 'send' ? 'Send request' : mode === 'approve' ? 'Approve' : 'Save'}</Text>
           </TouchableOpacity>
         )}
+        {(mode === 'edit' || mode === 'choose' || mode === 'coach') && (
+          <TouchableOpacity onPress={remove} activeOpacity={0.7} style={s.remove}><Text style={s.removeText}>Remove friend</Text></TouchableOpacity>
+        )}
     </ScrollView>
   )
 }
diff --git a/app/friends/index.tsx b/app/friends/index.tsx
index d292c26..557ba0e 100644
--- a/app/friends/index.tsx
+++ b/app/friends/index.tsx
@@ -3,10 +3,10 @@ import { useCallback, useState } from 'react'
 import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
 import { useFocusEffect, useRouter } from 'expo-router'
 import { approveCoach, removeCoaching, sendCoachRequest } from '../../src/api/coach'
-import { findUser, removeFriend } from '../../src/api/friends'
+import { approveRequest, findUser, removeFriend, sendRequest } from '../../src/api/friends'
 import { PersonRow } from '../../src/components/Person'
 import { SwipeToRemove } from '../../src/components/SwipeToRemove'
-import { cleanUsername, sharesText, validUsername, type Found, type Person } from '../../src/friends/friends'
+import { cleanUsername, justFriends, linkMode, removeFriendText, sharesText, validUsername, type Found, type Link, type Person } from '../../src/friends/friends'
 import { useAuthStore } from '../../src/store/useAuthStore'
 import { useCoachStore } from '../../src/store/useCoachStore'
 import { useFriendsStore } from '../../src/store/useFriendsStore'
@@ -47,9 +47,33 @@ export default function Friends() {
     } else setFound(res.data)
   }
 
-  const open = (p: Person, mode: 'send' | 'approve' | 'edit') =>
+  const friendLink = (p: Person) => home?.friends.find(l => l.person.id === p.id)
+
+  const open = (p: Person, mode: 'send' | 'approve' | 'edit' | 'choose' | 'coach') =>
     router.push({ pathname: '/friends/[id]', params: { id: p.id, mode, name: p.name, username: p.username ?? '' } })
 
+  // My coach sees everything anyway, so there is nothing to choose: one tap (null = no choice).
+  const addFriend = async (p: Found) => {
+    if (!p.coachesMe) return open(p, 'send')
+    if (busy) return
+    setBusy(true)
+    const res = await sendRequest(p.id, null)
+    setBusy(false)
+    if (!res) return Alert.alert("Couldn't send", NO_CONNECTION)
+    setFound({ ...p, relation: res.data })
+    refresh()
+  }
+  const approveFriend = async (l: Link) => {
+    if (!l.coachesMe) return open(l.person, 'approve')
+    if (busy) return
+    setBusy(true)
+    const res = await approveRequest(l.person.id, null)
+    setBusy(false)
+    if (!res) return Alert.alert("Couldn't save", NO_CONNECTION)
+    if (!res.data) Alert.alert('Request not there any more', `${l.person.name.split(' ')[0]} cancelled it.`)
+    refresh()
+  }
+
   // RA-49: ask to coach someone found by username; they approve or decline.
   const askToCoach = (p: Found) => Alert.alert(`Coach ${p.name}?`, `Once ${p.name.split(' ')[0]} approves, you'll see all their runs. You share nothing.`, [
     { text: 'Cancel', style: 'cancel' },
@@ -63,13 +87,15 @@ export default function Friends() {
 
   // coach = who coaches, trainee = who is coached; decline, cancel and remove alike
   const endCoaching = async (coachId: string, traineeId: string) => {
-    if (busy) return
+    if (busy) return false
     setBusy(true)
     const res = await removeCoaching(coachId, traineeId)
     setBusy(false)
-    if (!res) return Alert.alert("Couldn't save", NO_CONNECTION)
+    if (!res) { Alert.alert("Couldn't save", NO_CONNECTION); return false }
     setFound(null)
     loadCoach()
+    refresh()  // a friend moves between the lists
+    return true
   }
 
   const approve = async (p: Person) => {
@@ -80,17 +106,24 @@ export default function Friends() {
     if (!res) return Alert.alert("Couldn't save", NO_CONNECTION)
     if (!res.data) Alert.alert('Request not there any more', `${p.name.split(' ')[0]} cancelled it.`)
     loadCoach()
+    refresh()
   }
 
   // swipe a row left: close() slides it back when the user cancels or the save fails
-  const removeCoach = (p: Person, close: () => void) => Alert.alert(`Remove ${p.name} as your coach?`, `${p.name.split(' ')[0]} won't see your runs any more.`, [
+  const removeCoach = (p: Person, close: () => void) => Alert.alert(`Remove ${p.name} as your coach?`, friendLink(p)
+    ? `You're still friends. Next you choose what ${p.name.split(' ')[0]} sees.` : `${p.name.split(' ')[0]} won't see your runs any more.`, [
     { text: 'Cancel', style: 'cancel', onPress: close },
-    { text: 'Remove', style: 'destructive', onPress: () => { if (myId) endCoaching(p.id, myId).then(close) } },
+    { text: 'Remove', style: 'destructive', onPress: async () => {
+      const friend = !!friendLink(p)
+      const ended = !!myId && await endCoaching(p.id, myId)
+      close()
+      if (ended && friend) open(p, 'choose')
+    } },
   ])
 
-  const removeFriendRow = (p: Person, close: () => void) => Alert.alert(`Remove ${p.name}?`, "You won't see each other's runs any more, and kudos between you are deleted.", [
+  const removeFriendRow = (l: Link, close: () => void) => Alert.alert(`Remove ${l.person.name}?`, removeFriendText(l), [
     { text: 'Cancel', style: 'cancel', onPress: close },
-    { text: 'Remove', style: 'destructive', onPress: () => remove(p).then(close) },
+    { text: 'Remove', style: 'destructive', onPress: () => remove(l.person).then(close) },
   ])
 
   const remove = async (p: Person) => {
@@ -103,6 +136,8 @@ export default function Friends() {
     refresh()
   }
 
+  const friends = justFriends(home?.friends ?? [])
+
   return (
     <ScrollView style={s.safe} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
       contentInsetAdjustmentBehavior="automatic">
@@ -121,7 +156,7 @@ export default function Friends() {
         {found && (
           <View style={s.card}>
             <PersonRow name={found.name} sub={at(found)}>
-              {found.relation === 'none' && <Small label="Add friend" onPress={() => open(found, 'send')} main />}
+              {found.relation === 'none' && <Small label="Add friend" onPress={() => addFriend(found)} main />}
               {found.relation === 'sent' && <Text style={font.caption}>Request sent</Text>}
               {found.relation === 'friend' && <Text style={font.caption}>Already friends</Text>}
             </PersonRow>
@@ -148,9 +183,9 @@ export default function Friends() {
             {home?.received.map(l => (
               <View key={l.person.id} style={s.item}>
                 <PersonRow name={l.person.name} sub={at(l.person)} />
-                <Text style={font.caption}>You will see: {sharesText(l.shares)}.</Text>
+                <Text style={font.caption}>{l.shares ? `You will see: ${sharesText(l.shares)}.` : 'You already see all their runs as their coach.'}</Text>
                 <View style={s.actions}>
-                  <Small label="Approve" onPress={() => open(l.person, 'approve')} main />
+                  <Small label="Approve" onPress={() => approveFriend(l)} main />
                   <Small label="Decline" onPress={() => remove(l.person)} />
                 </View>
               </View>
@@ -179,21 +214,21 @@ export default function Friends() {
           <Group title={coach.coaches.length === 1 ? 'Your coach' : 'Your coaches'}>
             {coach.coaches.map(p => (
               <SwipeToRemove key={`coach-${p.id}`} label="Remove" radius={0} background={palette.card} ask={close => removeCoach(p, close)}>
-                <View style={s.item}>
-                  <PersonRow name={p.name} sub={at(p)} />
+                <TouchableOpacity style={s.item} activeOpacity={0.7} disabled={!friendLink(p)} onPress={() => open(p, 'coach')}>
+                  <PersonRow name={p.name} sub={[at(p), friendLink(p) && 'also your friend'].filter(Boolean).join(' · ')}>{friendLink(p) && <Chevron />}</PersonRow>
                   <Text style={font.caption}>{COACH_SEES}</Text>
-                </View>
+                </TouchableOpacity>
               </SwipeToRemove>
             ))}
           </Group>
         )}
 
-        {!!home?.friends.length && (
+        {friends.length > 0 && (
           <Group title="Your friends">
-            {home.friends.map(l => (
-              <SwipeToRemove key={l.person.id} label="Remove" radius={0} background={palette.card} ask={close => removeFriendRow(l.person, close)}>
-                <TouchableOpacity style={s.item} activeOpacity={0.7} onPress={() => open(l.person, 'edit')}>
-                  <PersonRow name={l.person.name} sub={at(l.person)}><Chevron /></PersonRow>
+            {friends.map(l => (
+              <SwipeToRemove key={l.person.id} label="Remove" radius={0} background={palette.card} ask={close => removeFriendRow(l, close)}>
+                <TouchableOpacity style={s.item} activeOpacity={0.7} onPress={() => open(l.person, linkMode(l))}>
+                  <PersonRow name={l.person.name} sub={l.shares ? at(l.person) : `Choose what ${l.person.name.split(' ')[0]} sees`}><Chevron /></PersonRow>
                 </TouchableOpacity>
               </SwipeToRemove>
             ))}
diff --git a/app/run/[id].tsx b/app/run/[id].tsx
index 01d10f9..be681d3 100644
--- a/app/run/[id].tsx
+++ b/app/run/[id].tsx
@@ -7,6 +7,7 @@ import { RouteMap } from '../../src/components/RouteMap'
 import { hasLiveMap } from '../../src/routes/picture'
 import { usePlace } from '../../src/routes/usePlace'
 import { useRoute } from '../../src/routes/useRoute'
+import { TraineeKudos } from '../../src/components/TraineeKudos'
 import { RunCard } from '../../src/components/RunCard'
 import { names, type Person } from '../../src/friends/friends'
 import { pick, pickRunType } from '../../src/components/RunPickerList'
@@ -558,7 +559,7 @@ export default function RunDetail() {
           )}
           <Text style={font.number}>{run.name}</Text>
           <Text style={font.caption}>Synced from {SOURCE_LABEL[run.source] ?? run.source}</Text>
-          {!readOnly && <KudosLine id={run.id} />}
+          {readOnly ? <TraineeKudos run={run.id} /> : <KudosLine id={run.id} />}
         </View>
 
         {/* own runs only: routes never leave the phone, so a trainee's run has none */}
diff --git a/app/trainee/[tid].tsx b/app/trainee/[tid].tsx
index 0d00226..6ad0b03 100644
--- a/app/trainee/[tid].tsx
+++ b/app/trainee/[tid].tsx
@@ -3,15 +3,17 @@ import { useEffect, useMemo, useState } from 'react'
 import { ActivityIndicator, Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
 import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
 import { removeCoaching } from '../../src/api/coach'
-import { isNewRun, monthYear, newestAt, summary } from '../../src/coach/coach'
+import { isNewRun, monthYear, newestAt, removeTraineeText, summary } from '../../src/coach/coach'
 import { PersonRow } from '../../src/components/Person'
 import { RunCard } from '../../src/components/RunCard'
 import { Gone, RunSourceProvider, useTraineeSource } from '../../src/run/RunSource'
 import { useAuthStore } from '../../src/store/useAuthStore'
 import { useCoachStore } from '../../src/store/useCoachStore'
+import { useFriendsStore } from '../../src/store/useFriendsStore'
 import { useUnits } from '../../src/store/useProfileStore'
 import { fmtDistance, fmtPace } from '../../src/utils/format'
-import { Section } from '../../src/components/ui'
+import { Chevron, Section } from '../../src/components/ui'
+import { linkMode } from '../../src/friends/friends'
 import { font, palette, shape } from '../../src/utils/tokens'
 
 const BAR_H = 56
@@ -24,6 +26,7 @@ export default function TraineePage() {
   const me = useAuthStore(s => s.session?.user.id)
   const gone = useCoachStore(s => s.trainees[tid] === 'gone')
   const since = useCoachStore(s => s.home?.trainees.find(t => t.id === tid)?.since)
+  const friend = useFriendsStore(s => s.home?.friends.find(l => l.person.id === tid))
   const seen = useCoachStore(s => s.seen[tid])
   const source = useTraineeSource(tid)
   const [before] = useState(seen)  // dots = runs newer than the last visit; kept while the page is open
@@ -39,11 +42,12 @@ export default function TraineePage() {
   }, [source, tid])
 
   const pull = async () => { setRefreshing(true); await load(); setRefreshing(false) }
-  const remove = () => Alert.alert(`Remove ${name}?`, `You won't see ${first}'s runs any more.`, [
+  const remove = () => Alert.alert(`Remove ${name}?`, removeTraineeText(first, !!friend), [
     { text: 'Cancel', style: 'cancel' },
     { text: 'Remove', style: 'destructive', onPress: async () => {
       if (!me || !(await removeCoaching(me, tid))) return Alert.alert("Couldn't save", 'Check your connection and try again.')
       useCoachStore.getState().loadHome()
+      useFriendsStore.getState().refresh()  // still a friend: back in that list
       if (navigation.isFocused()) router.back()
       useCoachStore.getState().drop(tid)
     } },
@@ -58,6 +62,14 @@ export default function TraineePage() {
   const header = (
     <View style={s.head}>
       <PersonRow name={name} sub={[username ? `@${username}` : null, since ? `your trainee since ${monthYear(since)}` : null].filter(Boolean).join(' · ')} />
+      {friend && (
+        <TouchableOpacity style={s.friend} activeOpacity={0.7} accessibilityRole="button"
+          onPress={() => router.push({ pathname: '/friends/[id]', params: { id: tid, mode: linkMode(friend), name, username } })}>
+          <Text style={[font.body, { flex: 1 }]}>Also your friend</Text>
+          <Text style={font.support}>What {first} sees</Text>
+          <Chevron />
+        </TouchableOpacity>
+      )}
       {failed && <Text style={font.caption}>Couldn't load {first}'s runs. Check your connection and pull down to try again.</Text>}
       {sum && (
         <>
@@ -126,6 +138,7 @@ const s = StyleSheet.create({
   list:     { paddingHorizontal: 16, paddingBottom: 32 },
   head:     { gap: 12, marginBottom: 12 },
   card:     { ...shape.card, gap: 6 },
+  friend:   { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
   title:    { fontWeight: '600' },
   bars:     { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: BAR_H, marginTop: 4 },
   barCol:   { flex: 1, height: BAR_H, justifyContent: 'flex-end' },
diff --git a/src/components/FriendsFeed.tsx b/src/components/FriendsFeed.tsx
index 4af89de..299dbc1 100644
--- a/src/components/FriendsFeed.tsx
+++ b/src/components/FriendsFeed.tsx
@@ -3,7 +3,7 @@ import { useCallback, useState } from 'react'
 import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
 import { useFocusEffect, useRouter } from 'expo-router'
 import { FEED_PAGE } from '../api/friends'
-import { feedKey, names, type FeedItem } from '../friends/friends'
+import { feedKey, inFeed, justFriends, names, toChoose, type FeedItem } from '../friends/friends'
 import { useCoachStore } from '../store/useCoachStore'
 import { useFriendsStore } from '../store/useFriendsStore'
 import { useUnits } from '../store/useProfileStore'
@@ -13,8 +13,8 @@ import { Icon } from './Icon'
 import { PersonRow } from './Person'
 import { Chevron } from './ui'
 
-/** "Give kudos" / "Kudos given", shared by the feed card and the friend's run. */
-export function KudosButton({ item, onPress }: { item: FeedItem; onPress: () => void }) {
+/** "Give kudos" / "Kudos given", shared by the feed card, the friend's run and a trainee's run. */
+export function KudosButton({ item, onPress }: { item: Pick<FeedItem, 'kudos' | 'mine'>; onPress: () => void }) {
   return (
     <View style={s.kudosRow}>
       <Text style={font.caption}>{item.kudos === 0 ? 'No kudos yet' : `${item.kudos} kudos`}</Text>
@@ -47,7 +47,7 @@ export function FriendsFeed() {
     if ((await giveKudos(x, !x.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
   }
   const news = home?.kudos ?? []
-  const noFriends = home != null && home.friends.length === 0
+  const noFriends = home != null && inFeed(home.friends).length === 0
 
   return (
     <FlatList
@@ -63,7 +63,7 @@ export function FriendsFeed() {
         <View style={s.head}>
           {home != null && (
             <TouchableOpacity style={s.link} activeOpacity={0.7} onPress={() => router.push('/friends')} accessibilityRole="button">
-              <Text style={font.bodyStrong}>Your friends ({home.friends.length})</Text>
+              <Text style={font.bodyStrong}>Your friends ({justFriends(home.friends).length})</Text>
               <Chevron />
             </TouchableOpacity>
           )}
@@ -73,6 +73,13 @@ export function FriendsFeed() {
               <Chevron />
             </TouchableOpacity>
           )}
+          {toChoose(home?.friends ?? []).map(({ person: p }) => (
+            <TouchableOpacity key={p.id} style={s.news} activeOpacity={0.7} accessibilityRole="button"
+              onPress={() => router.push({ pathname: '/friends/[id]', params: { id: p.id, mode: 'choose', name: p.name, username: p.username ?? '' } })}>
+              <Text style={s.newsText}>{p.name.split(' ')[0]} no longer coaches you. You're still friends. Choose what {p.name.split(' ')[0]} sees.</Text>
+              <Chevron />
+            </TouchableOpacity>
+          ))}
           {failed && <Text style={font.caption}>Couldn't load new runs. Check your connection and pull down to try again.</Text>}
           {news.length > 0 && (
             <TouchableOpacity style={s.news} activeOpacity={0.7}
diff --git a/src/components/TraineeKudos.tsx b/src/components/TraineeKudos.tsx
new file mode 100644
index 0000000..eaf0648
--- /dev/null
+++ b/src/components/TraineeKudos.tsx
@@ -0,0 +1,19 @@
+// A coach's kudos on a trainee's run, the only thing to change on that screen. Data from useCoachStore (memory only).
+import { Alert } from 'react-native'
+import { useLocalSearchParams } from 'expo-router'
+import { useCoachStore } from '../store/useCoachStore'
+import { KudosButton } from './FriendsFeed'
+
+const NONE = { kudos: 0, mine: false }
+
+export function TraineeKudos({ run }: { run: string }) {
+  const { tid } = useLocalSearchParams<{ tid: string }>()
+  const item = useCoachStore(s => {
+    const t = s.trainees[tid]
+    return t && t !== 'gone' ? t.kudos[run] ?? NONE : NONE
+  })
+  const press = async () => {
+    if ((await useCoachStore.getState().giveKudos(tid, run, !item.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
+  }
+  return <KudosButton item={item} onPress={press} />
+}
diff --git a/src/components/TraineesList.tsx b/src/components/TraineesList.tsx
index 94d922a..762896e 100644
--- a/src/components/TraineesList.tsx
+++ b/src/components/TraineesList.tsx
@@ -4,9 +4,10 @@ import { useCallback, useState } from 'react'
 import { Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
 import { useFocusEffect, useRouter } from 'expo-router'
 import { removeCoaching } from '../api/coach'
-import { hasNew, lastRunText, traineeList, type Trainee } from '../coach/coach'
+import { hasNew, lastRunText, removeTraineeText, traineeList, type Trainee } from '../coach/coach'
 import { useAuthStore } from '../store/useAuthStore'
 import { useCoachStore } from '../store/useCoachStore'
+import { useFriendsStore } from '../store/useFriendsStore'
 import { useUnits } from '../store/useProfileStore'
 import { fmtDistance } from '../utils/format'
 import { buttons, font, palette, shape } from '../utils/tokens'
@@ -25,12 +26,14 @@ export function TraineesList() {
   useFocusEffect(useCallback(() => { loadHome() }, []))
 
   const pull = async () => { setRefreshing(true); await loadHome(); setRefreshing(false) }
-  const remove = (t: Trainee, close: () => void) => Alert.alert(`Remove ${t.name}?`, `You won't see ${t.name.split(' ')[0]}'s runs any more.`, [
+  const isFriend = (id: string) => !!useFriendsStore.getState().home?.friends.some(l => l.person.id === id)
+  const remove = (t: Trainee, close: () => void) => Alert.alert(`Remove ${t.name}?`, removeTraineeText(t.name.split(' ')[0], isFriend(t.id)), [
     { text: 'Cancel', style: 'cancel', onPress: close },
     { text: 'Remove', style: 'destructive', onPress: async () => {
       if (!me || !(await removeCoaching(me, t.id))) { close(); return Alert.alert("Couldn't save", 'Check your connection and try again.') }
       drop(t.id)
       loadHome()
+      useFriendsStore.getState().refresh()  // still a friend: back in that list
     } },
   ])
   const list = traineeList(home?.trainees ?? [], text)
diff --git a/src/run/RunSource.tsx b/src/run/RunSource.tsx
index 1d173ea..5985120 100644
--- a/src/run/RunSource.tsx
+++ b/src/run/RunSource.tsx
@@ -20,7 +20,7 @@ export interface RunSource {
   typeMap: Record<string, RunType>
   shoes: (ShoeRow | TraineeShoe)[]
   eff: Record<string, SubType | null>   // saved ?? detected sub-type per run
-  readOnly: boolean                     // a trainee's run: no edit, type, shoe, compare, kudos or badges
+  readOnly: boolean                     // a trainee's run: no edit, type, shoe, compare or badges; kudos can be given
   base: string                          // route of these run screens: '/run' or '/trainee/<id>/run'
 }
 type Given = RunSource & { starts: Starts }
````

- [ ] **Step 2: Check.** `npx tsc --noEmit`, every `*.check.ts` with `node`, and `npx expo export --platform ios --output-dir <scratch folder>`. Expected: no error.

### Task 4: Documentation

- [ ] **Step 1: `architecture.md` → Friends**, add:

> - **Friend and coach at once** (spec `2026-12-19-people-links-design.md`): the two links stay separate tables. A trainee's side of the friendship is always null = "not chosen" (`approve_coach`, `send_request`, `approve_request` and `set_shares` keep it so, whatever the phone sends), and `friend_runs` skips null sides. So a coach sees a trainee only under Trainees, and sees nothing after coaching ends until the trainee chooses (`toChoose()`, row in the feed + People dot). The phone groups people with `inFeed()` / `justFriends()` / `linkMode()` from the flags `coachesMe` / `coachedByMe`.
> - **Kudos** can also come from a coach (`set_kudos`; counts in `trainee_data().kudos`, button `TraineeKudos`). They are deleted when the last accepted link between two people ends (`private.forget_kudos`).

- [ ] **Step 2: `architecture.md`**, other lines: file tree gets `tests/people-links.sql` and the modes `choose | coach` of `friends/[id]`; in Coach, a trainee's run is read-only except kudos.
- [ ] **Step 3: `CLAUDE.md`**: Friends and Coach lines name `supabase/tests/people-links.sql` next to the other two, and the null rule in one sentence.
- [ ] **Step 4: `FRONTEND_SPEC.md` → People**: the "Choose what Avi sees" row (`runningTint`, like new kudos), "also your friend" on a coach row, "Also your friend" row on the trainee page, kudos on a trainee's run.
- [ ] **Step 5: `docs/HANDOFF.md`**: remove the open bug and "Waiting for Bar's decision"; add this branch, what Bar must do, and what comes next (People redesign, then RA-54).

### Task 5: Release and phone test (Bar)

- [ ] **Step 1:** Run `supabase/migrations/2026-12-19-people-links.sql` in the Supabase SQL Editor.
- [ ] **Step 2:** Run `supabase/tests/people-links.sql`, `coach.sql` and `friends.sql` there. No error = passed.
- [ ] **Step 3:** Right after it, publish: `eas update --branch preview --environment preview --message "Friends and coaches: one place per person"`.
- [ ] **Step 4: Test with two accounts** (A coaches B):
  1. Friends, then A coaches B: B leaves A's friends list and feed; B has one row for A, "also your friend".
  2. A gives kudos on B's run; B sees them on the run and in the feed row.
  3. A removes B as trainee: B gets "no longer coaches you" and the People dot; A sees none of B's runs.
  4. B saves a choice: B's runs are back in A's feed with only those fields.
  5. B removes A as coach: the choice opens right away.
  6. While A coaches B: each asks the other to be friends once. Only A is asked what to share.
  7. B opens A's coach row → Remove friend: A's runs leave B's feed, A still coaches B.
- [ ] **Step 5:** Show Bar the commit split: (1) docs: spec and plan, (2) database, (3) logic, calls and stores, (4) screens, (5) docs. Commit after the OK.
