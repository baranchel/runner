-- RA-67: who may read and write races. Run in the Supabase SQL Editor after the races migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

create function pg_temp.as_user(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.refused(statement text) returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when insufficient_privilege or check_violation or foreign_key_violation or not_null_violation then return true; end $$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  tag text := substr(md5(random()::text), 1, 8); race text := 'test-' || tag; seen timestamptz; n int;
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com');
  insert into public.races (id, name, date, code, country, country_name, tz) values (race, 'Test', '2027-03-19', 'TST', 'IL', 'Israel', 'Asia/Jerusalem');

  set local role authenticated;
  perform pg_temp.as_user(ann);

  -- the shared list: everyone reads, nobody writes
  assert exists (select 1 from public.races where id = race), 'signed in: reads the list';
  assert pg_temp.refused(format('insert into public.races (id, name, date, code, country, country_name, tz) values (%L, ''x'', ''2027-01-01'', ''XXX'', ''IL'', ''x'', ''UTC'')', race || 'x')), 'no new race';
  assert pg_temp.refused(format('update public.races set name = ''x'' where id = %L', race)), 'no change';
  assert pg_temp.refused(format('delete from public.races where id = %L', race)), 'no delete';

  -- my races: own rows only
  insert into public.my_races (id, race_id, status, distance_km) values (a1, race, 'signed', 42.195);
  insert into public.my_races (id, status, name, date, start_time, website) values (a2, 'interested', 'Park run', '2027-01-02', '08:00', 'https://a.com');
  assert (select user_id from public.my_races where id = a1) = ann, 'the owner is the caller';
  insert into public.my_races (id, race_id, status) values (gen_random_uuid(), race, 'signed');   -- twice is allowed (two phones offline)
  perform pg_temp.as_user(bob);
  select count(*) into n from public.my_races; assert n = 0, 'nobody else sees them';
  update public.my_races set deleted = true where id = a1; get diagnostics n = row_count; assert n = 0, 'nor changes them';
  delete from public.my_races where id = a1; get diagnostics n = row_count; assert n = 0, 'nor deletes them';
  assert pg_temp.refused(format('insert into public.my_races (id, user_id, status, name, date) values (gen_random_uuid(), %L, ''signed'', ''x'', ''2027-01-01'')', ann)), 'nothing in her name';

  -- bad values
  assert pg_temp.refused('insert into public.my_races (id, status) values (gen_random_uuid(), ''signed'')'), 'by hand: name and date';
  assert pg_temp.refused('insert into public.my_races (id, status, race_id) values (gen_random_uuid(), ''signed'', ''no-such-race'')'), 'a race that exists';
  assert pg_temp.refused('insert into public.my_races (id, status, name, date) values (gen_random_uuid(), ''maybe'', ''x'', ''2027-01-01'')'), 'status';
  assert pg_temp.refused('insert into public.my_races (id, status, name, date, start_time) values (gen_random_uuid(), ''signed'', ''x'', ''2027-01-01'', ''24:00'')'), 'start time';
  assert pg_temp.refused('insert into public.my_races (id, status, name, date, website) values (gen_random_uuid(), ''signed'', ''x'', ''2027-01-01'', ''javascript:x'')'), 'website';

  -- signed out: nothing
  reset role; set local role anon;
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  assert pg_temp.refused('select * from public.races') or not exists (select 1 from public.races), 'signed out: no list';
  assert pg_temp.refused('select * from public.my_races') or not exists (select 1 from public.my_races), 'signed out: no races of others';

  -- a deleted account takes its races along, the list stays
  reset role;
  delete from auth.users where id = ann;
  assert not exists (select 1 from public.my_races where id in (a1, a2)) and exists (select 1 from public.races where id = race), 'account deletion';
end $$;

rollback;
