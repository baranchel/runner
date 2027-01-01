-- RA-66: merging and undoing is one update, and two phones can't spoil each other's. Run after the merge migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

create function pg_temp.parts(variadic ids uuid[]) returns jsonb language sql as $$
  select jsonb_build_object('parts', jsonb_agg(jsonb_build_object('id', i, 'uuid', i, 'km', 1, 'sec', 300, 'rest', 0) order by n), 'before', '{}'::jsonb) from unnest(ids) with ordinality x(i, n)
$$;
-- which run each of Ann's is part of, as letters
create function pg_temp.state(who uuid) returns text language sql as $$
  select string_agg(r.name || case when r.merge is not null then '*' else '' end || coalesce('>' || (select x.name from public.runs x where x.id = r.merged_into), ''), ' ' order by r.name) from public.runs r where r.user_id = who
$$;
create function pg_temp.refused(run uuid, m jsonb) returns boolean language plpgsql as $$
begin
  update public.runs set merge = m, distance_km = 99 where id = run;
  return false;
exception when raise_exception then return true;
end $$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); tag text := substr(md5(random()::text), 1, 8);
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); z uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com');
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits, segments) values
    (a, ann, 'A', '2026-06-01', '2026-06-01T06:00:00Z', 2, 700, 'apple_health', '[]', '[{"type": "rep"}]'), (b, ann, 'B', '2026-06-01', '2026-06-01T06:15:00Z', 5, 1500, 'apple_health', '[]', null),
    (c, ann, 'C', '2026-06-01', '2026-06-01T06:45:00Z', 1, 400, 'apple_health', '[]', null), (z, bob, 'Z', '2026-06-01', '2026-06-01T06:00:00Z', 3, 900, 'apple_health', '[]', null);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', ann, 'role', 'authenticated')::text, true);

  update public.runs set merge = pg_temp.parts(a, b), distance_km = 7 where id = a;
  assert pg_temp.state(ann) = 'A* B>A C', 'one update hides the part';
  update public.runs set merge = pg_temp.parts(a, b) where id = a;
  assert pg_temp.state(ann) = 'A* B>A C', 'sent twice is once';

  -- another phone, which doesn't know yet
  assert pg_temp.refused(b, pg_temp.parts(b, c)) and pg_temp.refused(a, pg_temp.parts(a, b, c)) and pg_temp.refused(c, pg_temp.parts(c, b)) and pg_temp.refused(c, pg_temp.parts(c, a)), 'overlapping merges';
  assert pg_temp.state(ann) = 'A* B>A C' and (select sum(distance_km) from public.runs where user_id = ann and merged_into is null) = 8, 'and nothing of them is left';

  update public.runs set merge = null, distance_km = 2 where id = a;
  assert pg_temp.state(ann) = 'A B C' and (select sum(distance_km) from public.runs where user_id = ann) = 8, 'one update undoes it';
  update public.runs set segments = '[{"type": "warmup", "part": 1}, {"type": "main", "part": 2}]', rpe = 5 where id = a;
  assert (select segments = '[{"type": "rep"}]' and rpe = 5 from public.runs where id = a), 'a late label: the steps stay, the rest is saved';

  assert pg_temp.refused(a, pg_temp.parts(a)) and pg_temp.refused(a, pg_temp.parts(a, a)) and pg_temp.refused(a, pg_temp.parts(a, gen_random_uuid())) and pg_temp.refused(a, pg_temp.parts(a, z)), 'one run, twice the same, an unknown one, somebody else''s';
  update public.runs set merge = pg_temp.parts(a, b, c), segments = '[{"type": "main", "part": 1}]' where id = a;
  assert pg_temp.state(ann) = 'A* B>A C>A' and (select segments -> 0 ? 'part' from public.runs where id = a), 'three, with their steps';
  reset role;
  assert (select merged_into is null and merge is null from public.runs where id = z), 'somebody else''s run is never touched';
end $$;

select 'merge checks passed' as result;
rollback;
