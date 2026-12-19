-- RA-54: who may set, change, remove and read a coach's target. Run in the Supabase SQL Editor after the coach-targets migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

create function pg_temp.as_user(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;
-- 40 km a week, from today
create function pg_temp.week(id uuid, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'kind', 'km', 'period', 'week', 'repeats', true, 'goal_km', 40, 'starts_on', current_date) || more
$$;
create function pg_temp.refused(who uuid, t jsonb) returns boolean language plpgsql as $$
begin
  perform public.set_coach_target(who, t);
  return false;
exception when check_violation then return true; end $$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid(); dan uuid := gen_random_uuid();
  own uuid := gen_random_uuid(); t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); t3 uuid := gen_random_uuid(); t4 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); tag text := substr(md5(random()::text), 1, 8);
  x public.targets; j jsonb; keys text[]; i int;
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com'), (dan, tag || 'd@example.com');
  update public.profiles set username = 'ann_' || tag, first_name = 'Ann', last_name = 'Archer', week_start = 1 where user_id = ann;
  update public.profiles set username = 'bob_' || tag, first_name = 'Bob', last_name = 'Baker' where user_id = bob;
  -- a run dated tomorrow: the trainee can be ahead of the server's day
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits, bests, edits)
    values (r1, ann, 'Run', current_date + 1, now(), 5, 1500, 'apple_health', '[]', '{"5": 1480}', '{"timeSec": 1490, "name": "Mine"}');

  set local role authenticated;

  -- Ann's own target; what the app sends can't make it a coach's
  perform pg_temp.as_user(ann);
  insert into public.targets (id, kind, period, repeats, goal_km, starts_on, position, set_by, notice) values (own, 'km', 'month', true, 100, current_date, 3, bob, 'new');
  select * into x from public.targets where id = own;
  assert x.set_by is null and x.notice is null, 'an own target has no coach';
  update public.targets set set_by = bob, notice = 'new', goal_km = 110 where id = own;
  select * into x from public.targets where id = own;
  assert x.set_by is null and x.notice is null and x.goal_km = 110, 'own target: the goal changes, the coach does not';

  -- before approval: nothing
  perform pg_temp.as_user(bob);
  assert public.set_coach_target(ann, pg_temp.week(t1)) = 'gone', 'a stranger sets nothing';
  perform public.send_coach_request(ann);
  assert public.set_coach_target(ann, pg_temp.week(t1)) = 'gone', 'a waiting request sets nothing';
  perform pg_temp.as_user(ann); perform public.approve_coach(bob); 
  perform pg_temp.as_user(cat); perform public.send_coach_request(ann);
  perform pg_temp.as_user(ann); perform public.approve_coach(cat);

  -- Bob sets one
  perform pg_temp.as_user(bob);
  assert public.set_coach_target(ann, pg_temp.week(t1)) = 'ok' and public.set_coach_target(ann, pg_temp.week(t1)) = 'ok', 'set, and again after a timeout';
  assert public.set_coach_target(ann, pg_temp.week(own)) = 'gone', 'not her own target';
  assert public.set_coach_target(dan, pg_temp.week(t2)) = 'gone', 'not his trainee';
  assert public.set_coach_target(dan, pg_temp.week(t1)) = 'gone', 'the same id for someone else';
  assert pg_temp.refused(ann, pg_temp.week(t2, '{"goal_km": 0}')) and pg_temp.refused(ann, pg_temp.week(t2, '{"goal_km": null}'))
    and pg_temp.refused(ann, pg_temp.week(t2, '{"period": null}')) and pg_temp.refused(ann, pg_temp.week(t2, '{"kind": "x"}'))
    and pg_temp.refused(ann, pg_temp.week(t2, '{"kind": null}')) and pg_temp.refused(ann, pg_temp.week(t2, '{"goal_runs": 3}'))
    and pg_temp.refused(ann, pg_temp.week(t2, '{"starts_on": "2020-01-01"}')) and pg_temp.refused(ann, pg_temp.week(t2, '{"starts_on": null}'))
    and pg_temp.refused(ann, pg_temp.week(t2, '{"kind": "run", "period": null, "repeats": false, "goal_km": 0.5, "goal_sec": 100}'))
    and pg_temp.refused(ann, pg_temp.week(t2, '{"kind": "run", "period": null, "repeats": false, "due_on": "2020-01-01"}')), 'bad targets';
  assert (select count(*) from public.targets) = 0, 'a coach reads no targets directly';
  j := public.trainee_data(ann);
  assert jsonb_array_length(j -> 'targets') = 1 and j -> 'targets' -> 0 ->> 'id' = t1::text and j -> 'weekStart' = '1', 'his target only, and her week start';
  select array_agg(k order by k collate "C") into keys from jsonb_object_keys(j -> 'targets' -> 0) k;
  assert keys = array['celebrated_on', 'deleted', 'due_on', 'ended_on', 'goal_km', 'goal_runs', 'goal_sec', 'id', 'kind', 'period', 'position', 'repeats', 'starts_on'], format('target fields %s', keys);
  assert j -> 'runs' -> 0 -> 'bests' = '{"5": 1480}' and j -> 'runs' -> 0 -> 'edits' = '{"timeSec": 1490}' and j -> 'runs' -> 0 ->> 'name' = 'Mine', 'measured stretches, and that the time was corrected';

  -- Cat, her other coach, and Dan, nobody to her
  perform pg_temp.as_user(cat);
  assert public.trainee_data(ann) -> 'targets' = '[]', 'another coach does not see it';
  assert public.set_coach_target(ann, pg_temp.week(t1, '{"goal_km": 10}')) = 'gone' and not public.remove_coach_target(ann, t1, false), 'nor change or remove it';
  assert public.set_coach_target(ann, pg_temp.week(t2), t1) = 'gone', 'nor replace it';
  assert public.set_coach_target(ann, pg_temp.week(c1)) = 'ok', 'she sets her own';
  perform pg_temp.as_user(dan);
  assert not public.remove_coach_target(ann, t1, false) and public.trainee_data(ann) is null, 'a stranger: nothing';
  perform public.send_request(ann, '{}'); perform pg_temp.as_user(ann); assert public.approve_request(dan, '{}'), 'now a friend';
  perform pg_temp.as_user(dan);
  assert public.set_coach_target(ann, pg_temp.week(t2)) = 'gone' and not public.remove_coach_target(ann, t1, false) and public.trainee_data(ann) is null, 'a friend: nothing';

  -- Ann: last in her list, the goal is fixed, the rest is hers
  perform pg_temp.as_user(ann);
  assert public.set_coach_target(ann, pg_temp.week(t2)) = 'gone', 'nobody coaches themself';
  select * into x from public.targets where id = t1;
  assert x.set_by = bob and x.notice = 'new' and x.position = 4 and x.user_id = ann, 'arrives as new, last';
  update public.targets set set_by = null, goal_km = 1, goal_runs = 2, goal_sec = 3, repeats = false, starts_on = '2020-01-01', due_on = '2020-01-01', notice = 'changed', position = 0, celebrated_on = current_date where id = t1;
  select * into x from public.targets where id = t1;
  assert x.set_by = bob and x.goal_km = 40 and x.goal_runs is null and x.goal_sec is null and x.repeats and x.starts_on = current_date and x.due_on is null and x.notice = 'new', 'the coach''s part stays';
  assert x.position = 0 and x.celebrated_on = current_date, 'make main and the celebration work';
  update public.targets set notice = null where id = t1;
  assert (select notice is null from public.targets where id = t1), 'seen';

  -- Bob changes it
  perform pg_temp.as_user(bob);
  assert public.set_coach_target(ann, pg_temp.week(t1)) = 'ok', 'the same again';
  perform pg_temp.as_user(ann); assert (select notice is null from public.targets where id = t1), 'nothing changed: no notice';
  perform pg_temp.as_user(bob); assert public.set_coach_target(ann, pg_temp.week(t1, '{"goal_km": 45}')) = 'ok', 'changed';
  perform pg_temp.as_user(ann); select * into x from public.targets where id = t1;
  assert x.goal_km = 45 and x.notice = 'changed' and x.position = 0, 'a notice; her order stays';
  -- reached, so replaced: the old one stays with her, stopped after her latest run
  perform pg_temp.as_user(bob);
  assert public.set_coach_target(ann, pg_temp.week(t2, '{"goal_km": 50}'), t1) = 'ok' and public.set_coach_target(ann, pg_temp.week(t2, '{"goal_km": 50}'), t1) = 'ok', 'replaced, and again after a timeout';
  assert jsonb_array_length(public.trainee_data(ann) -> 'targets') = 1, 'the old one left his page';
  perform pg_temp.as_user(ann); select * into x from public.targets where id = t1;
  assert x.set_by is null and x.ended_on = current_date + 1 and not x.deleted, 'the old one is hers, its medal kept';
  select * into x from public.targets where id = t2;
  assert x.position = 0 and x.notice = 'changed' and x.set_by = bob, 'the new one takes its place';

  -- Ann removes it; Bob sees that, can't bring it back, and clears it
  update public.targets set deleted = true where id = t2;
  perform pg_temp.as_user(bob);
  assert public.trainee_data(ann) -> 'targets' -> 0 -> 'deleted' = 'true', 'removed by her';
  assert public.set_coach_target(ann, pg_temp.week(t2)) = 'gone', 'stays removed';
  assert public.remove_coach_target(ann, t2, true), 'cleared';
  assert public.trainee_data(ann) -> 'targets' = '[]', 'off his page';
  perform pg_temp.as_user(ann);
  assert (select deleted and ended_on is null from public.targets where id = t2), 'as she left it';

  -- Bob removes: reached or not
  perform pg_temp.as_user(bob);
  perform public.set_coach_target(ann, pg_temp.week(t3)); perform public.set_coach_target(ann, pg_temp.week(t4));
  assert public.remove_coach_target(ann, t3, true) and public.remove_coach_target(ann, t4, false) and not public.remove_coach_target(ann, own, false), 'removed; not her own';
  perform pg_temp.as_user(ann);
  assert (select not deleted and ended_on is not null and set_by is null from public.targets where id = t3), 'reached: medals kept';
  assert (select deleted and set_by is null from public.targets where id = t4), 'not reached: gone';
  assert (select not deleted and ended_on is null from public.targets where id = own), 'her own target untouched';

  -- at most 20
  perform pg_temp.as_user(bob);
  for i in 1..20 loop assert public.set_coach_target(ann, pg_temp.week(gen_random_uuid())) = 'ok', 'up to 20'; end loop;
  assert public.set_coach_target(ann, pg_temp.week(gen_random_uuid())) = 'full', 'no more than 20';

  -- the end of coaching, then the end of an account
  perform pg_temp.as_user(ann); perform public.remove_coaching(bob, ann);
  assert (select count(*) from public.targets where set_by = bob or (notice is not null and set_by is distinct from cat)) = 0, 'nothing is Bob''s any more';
  assert (select count(*) from public.targets where not deleted and ended_on is null) = 22, 'and she keeps them all';
  assert (select set_by = cat from public.targets where id = c1), 'the other coach is untouched';
  perform pg_temp.as_user(bob);
  assert public.set_coach_target(ann, pg_temp.week(gen_random_uuid())) = 'gone' and public.trainee_data(ann) is null, 'former coach: nothing';
  reset role;
  set local role authenticated;
  perform pg_temp.as_user(bob); perform public.send_coach_request(dan); perform pg_temp.as_user(dan); perform public.approve_coach(bob);
  perform pg_temp.as_user(bob); assert public.set_coach_target(dan, pg_temp.week(gen_random_uuid())) = 'ok', 'Dan is his trainee now';
  reset role;
  delete from auth.users where id = dan;
  assert (select count(*) from public.targets where user_id = dan) = 0, 'an account that still has a coach can be deleted';
  delete from auth.users where id = cat;
  assert (select set_by is null and notice is null and not deleted from public.targets where id = c1), 'the coach''s account is gone, the target stays';
  delete from auth.users where id = ann;
  assert (select count(*) from public.targets where user_id = ann) = 0, 'the trainee''s account takes the targets along';

  set local role anon;
  begin
    perform public.set_coach_target(ann, pg_temp.week(t1));
    raise exception 'signed out can set';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

select 'coach target checks passed' as result;
rollback;
