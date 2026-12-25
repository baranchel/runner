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

-- No right to read, or no rows: which of the two depends on the project's default rights. Run as text, because a missing right inside an assert stops the whole test.
create function pg_temp.hidden(tbl text) returns boolean language plpgsql as $$
declare n int;
begin
  execute 'select count(*) from ' || tbl into n;
  return n = 0;
exception when insufficient_privilege then return true; end $$;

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
  assert pg_temp.hidden('public.races'), 'signed out: no list';
  assert pg_temp.hidden('public.my_races'), 'signed out: no races of others';

  -- a deleted account takes its races along, the list stays
  reset role;
  delete from auth.users where id = ann;
  assert not exists (select 1 from public.my_races where id in (a1, a2)) and exists (select 1 from public.races where id = race), 'account deletion';
end $$;

-- RA-68: friends in races. Ann adds Bob and Cat; Dan is a stranger, Eve only asked to be a friend.
do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid(); dan uuid := gen_random_uuid(); eve uuid := gen_random_uuid();
  e uuid := gen_random_uuid(); h uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); copy uuid; x uuid; f uuid; f_dan uuid := gen_random_uuid(); crowd uuid[] := '{}';
  tag text := substr(md5(random()::text), 1, 8); race text := 'test-' || tag; past text := 'past-' || tag; j jsonb; day date := current_date + 90;
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com'), (dan, tag || 'd@example.com'), (eve, tag || 'e@example.com');
  update public.profiles set first_name = 'Ann' where user_id = ann;
  update public.profiles set first_name = 'Bob' where user_id = bob;
  update public.profiles set first_name = 'Cat' where user_id = cat;
  insert into public.races (id, name, date, code, country, country_name, tz) values
    (race, 'Test', day, 'TST', 'IL', 'Israel', 'Asia/Jerusalem'), (past, 'Past', current_date - 5, 'PST', 'IL', 'Israel', 'Asia/Jerusalem');
  insert into public.friendships (requester, addressee, accepted_at) values (ann, bob, now()), (cat, ann, now()), (bob, cat, now()), (eve, ann, null);

  set local role authenticated;
  perform pg_temp.as_user(ann);
  insert into public.my_races (id, race_id, status, distance_km, target_sec) values (e, race, 'signed', 42.195, 13500);
  assert pg_temp.refused('select * from public.race_invites'), 'the table itself is closed';
  assert pg_temp.refused(format('insert into public.race_invites (entry, inviter, friend) values (%L, %L, %L)', e, ann, bob)), 'also for writing';

  -- who can be added, and by whom
  assert public.invite_to_race(e, array[bob, cat, dan, eve, ann, null]) = 'ok', 'adds friends';
  assert jsonb_array_length(public.races_home() -> 'people') = 2, 'no stranger, no open request, not myself';
  assert (select bool_and(p ->> 'state' = 'open' and p -> 'km' = 'null') from jsonb_array_elements(public.races_home() -> 'people') p), 'they have not answered';
  perform pg_temp.as_user(bob);
  assert public.invite_to_race(e, array[cat]) = 'gone', 'not with a race of someone else';
  perform pg_temp.as_user(dan);
  assert public.races_home() = '{"invites": [], "people": []}' and public.answer_race(e, true, 10) = 'gone', 'a stranger reads and answers nothing';
  assert not exists (select 1 from public.my_races where user_id = dan), 'and gets nothing';

  -- the invitation: no target time
  perform pg_temp.as_user(bob);
  j := public.races_home() -> 'invites' -> 0;
  assert j ->> 'entry' = e::text and j ->> 'raceId' = race and j -> 'person' ->> 'name' = 'Ann' and (j ->> 'km')::float8 = 42.195, 'what Bob sees';
  assert public.races_home()::text not like '%13500%' and public.races_home()::text not like '%target%', 'never a target time';
  assert public.answer_race(e, true, 10) = 'in', 'yes';
  assert public.answer_race(e, true, 42.195) = 'in' and public.answer_race(e, false) = 'in', 'a second answer changes nothing';
  assert (select count(*) = 1 and bool_and(race_id = race and status = 'signed' and distance_km = 10 and target_sec is null) from public.my_races where not deleted), 'one race of his own';
  assert jsonb_array_length(public.races_home() -> 'invites') = 0, 'answered';
  j := public.races_home() -> 'people' -> 0;
  assert jsonb_array_length(public.races_home() -> 'people') = 1 and j -> 'person' ->> 'name' = 'Ann' and j ->> 'state' = 'in' and (j ->> 'km')::float8 = 42.195, 'Bob sees Ann, not Cat';
  assert public.races_home()::text not like '%13500%', 'still no target time';
  update public.my_races set target_sec = 2718 where race_id = race;

  -- no, asked again, then added by herself
  perform pg_temp.as_user(cat);
  assert public.answer_race(e, false) = 'out', 'no thanks';
  assert public.races_home() = '{"invites": [], "people": []}', 'no thanks';
  perform pg_temp.as_user(ann);
  j := public.races_home() -> 'people';
  assert j -> 0 ->> 'state' = 'in' and (j -> 0 ->> 'km')::float8 = 10 and j -> 1 ->> 'state' = 'out' and j::text not like '%2718%', 'Ann sees both answers';
  assert public.invite_to_race(e, array[bob, cat]) = 'ok', 'asked again; Bob stays in';
  assert public.races_home() -> 'people' -> 0 ->> 'state' = 'in' and public.races_home() -> 'people' -> 1 ->> 'state' = 'open', 'asked again; Bob stays in';
  perform pg_temp.as_user(cat);
  insert into public.my_races (id, race_id, status) values (c, race, 'interested');
  assert jsonb_array_length(public.races_home() -> 'invites') = 0 and public.races_home() -> 'people' -> 0 ->> 'state' = 'in', 'adding it herself answers';
  -- Cat adds Bob, who has the race already; Bob adds Ann, who is with him already
  assert public.invite_to_race(c, array[bob]) = 'ok', 'in at once';
  assert public.races_home() -> 'people' -> 1 ->> 'state' = 'in', 'in at once';
  perform pg_temp.as_user(bob);
  select id into b from public.my_races where race_id = race;
  assert public.invite_to_race(b, array[ann]) = 'ok', 'nobody twice';
  assert jsonb_array_length(public.races_home() -> 'people') = 2, 'nobody twice';

  -- Bob removes his race
  update public.my_races set deleted = true where id = b;
  assert jsonb_array_length(public.races_home() -> 'people') = 0, 'Bob has nobody any more';
  perform pg_temp.as_user(ann);
  assert public.races_home() -> 'people' -> 0 ->> 'state' = 'out', 'Ann: Bob is not running';
  -- Ann removes hers: Cat keeps her own
  update public.my_races set deleted = true where id = e;
  assert public.races_home() = '{"invites": [], "people": []}' and public.invite_to_race(e, array[bob]) = 'gone', 'removed';
  perform pg_temp.as_user(cat);
  assert exists (select 1 from public.my_races where id = c and not deleted) and not exists (select 1 from jsonb_array_elements(public.races_home() -> 'people') p where p -> 'person' ->> 'name' = 'Ann'), 'Cat keeps her race';

  -- a race by hand: a copy that follows its changes; Dan has one of the same name
  perform pg_temp.as_user(dan);
  insert into public.my_races (id, status, name, date, city) values (f_dan, 'signed', 'Park run', day, 'Haifa');
  perform pg_temp.as_user(ann);
  insert into public.my_races (id, status, name, date, city, distance_km, target_sec) values (h, 'signed', 'Park run', day, 'Haifa', 5, 1500);
  assert public.invite_to_race(h, array[bob, cat]) = 'ok', 'by hand';
  perform pg_temp.as_user(bob);
  assert public.races_home() -> 'invites' -> 0 ->> 'name' = 'Park run' and public.answer_race(h, true, 5) = 'in', 'Bob joins';
  select id into copy from public.my_races where name = 'Park run' and target_sec is null;
  update public.my_races set city = 'Haifa port', run_id = gen_random_uuid() where id = copy;
  assert public.invite_to_race(copy, array[ann]) = 'ok', 'not back to who it came from';
  assert jsonb_array_length(public.races_home() -> 'people') = 1, 'not back to who it came from';
  -- Bob adds Eve, who isn't Ann's friend: she gets Bob's changes, never Ann's
  reset role; insert into public.friendships (requester, addressee, accepted_at) values (bob, eve, now()); set local role authenticated;
  assert public.invite_to_race(copy, array[eve]) = 'ok', 'Bob adds Eve';
  perform pg_temp.as_user(eve);
  assert public.answer_race(copy, true, 5) = 'in', 'Eve joins';
  perform pg_temp.as_user(bob);
  update public.my_races set city = 'Haifa beach' where id = copy;
  perform pg_temp.as_user(ann);
  assert jsonb_array_length(public.races_home() -> 'invites') = 0 and (select city = 'Haifa' from public.my_races where id = h), 'the copy never changes the original';
  update public.my_races set name = 'Park run 5K', start_time = '08:00', target_sec = 1400 where id = h;
  perform pg_temp.as_user(bob);
  assert (select name = 'Park run 5K' and start_time = '08:00' and city = 'Haifa beach' and run_id is not null and target_sec is null from public.my_races where id = copy), 'only what changed';
  perform pg_temp.as_user(eve);
  assert (select name = 'Park run' and city = 'Haifa beach' and start_time is null from public.my_races), 'Eve hears from Bob, not from Ann';
  perform pg_temp.as_user(dan);
  assert (select name = 'Park run' and start_time is null from public.my_races where id = f_dan), 'nobody else''s race changes';
  perform pg_temp.as_user(ann);
  update public.my_races set date = day + 1 where id = h;
  perform pg_temp.as_user(bob);
  assert (select date = day + 1 and run_id is null from public.my_races where id = copy), 'another day: no result any more';
  -- the friendship ends: the invitation goes, the copy stays as it is
  perform public.remove_friend(ann);
  assert public.races_home() -> 'invites' = '[]' and jsonb_array_length(public.races_home() -> 'people') = 1 and public.races_home()::text not like '%Ann%'
    and exists (select 1 from public.my_races where id = copy and not deleted), 'Bob keeps his race, with Eve but without Ann';
  perform pg_temp.as_user(ann);
  update public.my_races set name = 'Secret' where id = h;
  assert public.invite_to_race(h, array[bob]) = 'ok', 'a former friend can not be added';
  assert jsonb_array_length(public.races_home() -> 'people') = 1, 'a former friend can not be added';
  perform pg_temp.as_user(bob);
  assert (select name = 'Park run 5K' from public.my_races where id = copy) and public.answer_race(h, true) = 'gone', 'nor hears of changes';
  -- an unfriended open invitation goes too
  perform pg_temp.as_user(ann); perform public.remove_friend(cat);
  perform pg_temp.as_user(cat);
  assert public.races_home() -> 'invites' = '[]' and public.answer_race(h, true) = 'gone', 'open invitation of a former friend';

  -- over, cancelled, too many
  perform pg_temp.as_user(ann);
  x := gen_random_uuid(); insert into public.my_races (id, race_id, status) values (x, past, 'signed');
  assert public.invite_to_race(x, array[cat]) = 'over', 'a race of last week';
  x := gen_random_uuid(); insert into public.my_races (id, race_id, status) values (x, race, 'signed');
  reset role;
  update public.races set cancelled = true where id = race;
  set local role authenticated;
  assert public.invite_to_race(x, array[cat]) = 'over', 'cancelled';
  reset role;
  update public.races set cancelled = false where id = race;
  for i in 1..21 loop
    f := gen_random_uuid(); crowd := crowd || f;
    insert into auth.users (id, email) values (f, tag || i || '@example.com');
    insert into public.friendships (requester, addressee, accepted_at) values (ann, f, now());
  end loop;
  set local role authenticated;
  assert public.invite_to_race(x, crowd) = 'full', '21: nobody';
  assert jsonb_array_length(public.races_home() -> 'people') = 0, '21: nobody';
  assert public.invite_to_race(x, crowd[1:20]) = 'ok' and public.invite_to_race(x, crowd[1:20]) = 'ok' and public.invite_to_race(x, crowd[21:21]) = 'full', '20, and again, but not one more';

  -- yes without a distance
  perform pg_temp.as_user(crowd[1]);
  assert public.answer_race(x, true, null) = 'in', 'no distance known';

  -- signed out
  reset role; set local role anon;
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  assert pg_temp.refused('select public.races_home()') and pg_temp.refused(format('select public.invite_to_race(%L, %L)', x, array[bob])) and pg_temp.refused(format('select public.answer_race(%L, true)', x)), 'signed out: nothing';

  -- deleted accounts
  reset role;
  delete from auth.users where id = crowd[1];
  assert not exists (select 1 from public.race_invites where friend = crowd[1]), 'the friend is gone';
  delete from auth.users where id = ann;
  assert not exists (select 1 from public.race_invites where inviter = ann) and exists (select 1 from public.my_races where id = copy), 'the inviter is gone, copies stay';
end $$;

-- Two friends add the same person to the same race: one answer counts for both.
do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid(); a uuid; b uuid; race text; yes boolean;
begin
  insert into auth.users (id, email) values (ann, ann || '@example.com'), (bob, bob || '@example.com'), (cat, cat || '@example.com');
  insert into public.friendships (requester, addressee, accepted_at) values (ann, cat, now()), (cat, bob, now());
  foreach yes in array array[false, true] loop
    race := 'both-' || yes || '-' || substr(md5(random()::text), 1, 8); a := gen_random_uuid(); b := gen_random_uuid();
    insert into public.races (id, name, date, code, country, country_name, tz) values (race, 'Both', current_date + 9, 'BTH', 'IL', 'Israel', 'UTC');
    perform pg_temp.as_user(ann); insert into public.my_races (id, race_id, status) values (a, race, 'signed'); perform public.invite_to_race(a, array[cat]);
    perform pg_temp.as_user(bob); insert into public.my_races (id, race_id, status) values (b, race, 'signed'); perform public.invite_to_race(b, array[cat]);
    perform pg_temp.as_user(cat); perform public.answer_race(b, yes, 10);
    assert (select count(*) = 2 from public.race_invites i where i.entry in (a, b) and i.state = case when yes then 'in' else 'out' end), 'both: ' || yes;
    assert (select count(*) from public.my_races m where m.user_id = cat and m.race_id = race) = yes::int, 'one race: ' || yes;
  end loop;
end $$;

rollback;
