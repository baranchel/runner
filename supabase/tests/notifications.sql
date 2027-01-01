-- RA-59: who gets a message, and above all who doesn't. Run in the Supabase SQL Editor after the notifications migration.
-- Everything happens in a transaction that is rolled back, and private.send() is replaced inside it, so nothing is sent or kept.
-- A failed check shows as an error; no error = all passed.
begin;

create table public.t_sent (n serial, message jsonb);
create or replace function private.send(message jsonb) returns void language plpgsql set search_path = '' as $$
begin
  if message ->> 'to' like '%broken%' then raise exception 'no network'; end if;
  insert into public.t_sent (message) values (message);
end $$;

create function pg_temp.as_user(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;
-- a time zone where it is `h` o'clock now
create function pg_temp.zone_at(h int) returns text language sql as $$
  select 'Etc/GMT' || case when x = 0 then '' when x > 0 then '-' || x else '+' || -x end
  from (select case when d > 12 then d - 24 when d < -11 then d + 24 else d end as x from (select h - extract(hour from now() at time zone 'UTC')::int as d) y) z
$$;
-- what was sent since the last call: 'token: title | body', by token
create function pg_temp.got() returns text language plpgsql as $$
declare t text;
begin
  select coalesce(string_agg(substring(message ->> 'to' from '\[(\w+)') || ': ' || (message ->> 'title') || ' | ' || (message ->> 'body'), ' ; ' order by message ->> 'to', n), '') into t from public.t_sent;
  delete from public.t_sent;
  return t;
end $$;
create function pg_temp.is_eq(a text, b text, what text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception '%: expected "%", got "%"', what, b, a; end if;
end $$;
create function pg_temp.run_of(who uuid, id uuid, at timestamptz default now(), km float8 default 8.4) returns void language sql as $$
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits, needs_type)
    values (id, who, 'Run', at::date, at, km, km * 330, 'apple_health', '[]', true)
$$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid(); dan uuid := gen_random_uuid();
  tag text := substr(md5(random()::text), 1, 8);
  r1 uuid := gen_random_uuid(); r uuid; m jsonb; ok boolean; noon text := pg_temp.zone_at(12); i int;
  t1 uuid := gen_random_uuid(); slot text;
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com'), (dan, tag || 'd@example.com');
  update public.profiles set username = 'ann_' || tag, first_name = 'Ann', last_name = 'Archer' where user_id = ann;
  update public.profiles set username = 'bob_' || tag, first_name = 'Bob', last_name = 'Baker' where user_id = bob;
  update public.profiles set username = 'cat_' || tag, first_name = 'Cat' where user_id = cat;
  update public.profiles set username = 'dan_' || tag, first_name = 'Dan' where user_id = dan;

  -- ─── phones ───
  perform pg_temp.as_user(ann); perform public.register_device('ExponentPushToken[ann]', noon, 'km');
  perform pg_temp.as_user(bob); perform public.register_device('ExponentPushToken[bob]', noon, 'mi');
  perform pg_temp.as_user(cat); perform public.register_device('ExponentPushToken[cat]', 'Mars/Base', 'km');
  assert (select tz from public.devices where token = 'ExponentPushToken[cat]') = 'UTC', 'an unknown time zone';
  perform public.register_device('ExponentPushToken[cat]', noon, 'km');
  perform public.forget_device('ExponentPushToken[ann]');
  assert (select count(*) from public.devices where user_id = ann) = 1, 'nobody else forgets my phone';
  begin perform public.register_device('https://x', noon, 'km'); ok := false; exception when check_violation then ok := true; end;
  assert ok, 'only a push token';
  begin
    set local role authenticated;
    perform count(*) from public.devices; ok := false;
  exception when insufficient_privilege then ok := true; end;
  reset role;
  assert ok, 'the app cannot read phones';

  -- ─── friend request and approval ───
  perform pg_temp.as_user(bob); perform public.send_request(ann, '{}');
  select message into m from public.t_sent limit 1;
  assert m ->> 'categoryId' = 'request' and m -> 'data' = jsonb_build_object('kind', 'request', 'person', bob), 'button Accept';
  perform pg_temp.is_eq(pg_temp.got(), 'ann: Friend request | Bob Baker wants to be your friend', 'request');
  perform public.send_request(ann, '{}');
  perform pg_temp.is_eq(pg_temp.got(), '', 'asking again while it waits');
  perform pg_temp.run_of(bob, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'a waiting request hears about no run');
  perform public.remove_friend(ann); perform public.send_request(ann, '{}');
  select message into m from public.t_sent; delete from public.t_sent;
  assert m ->> 'sound' is null and m ->> 'interruptionLevel' = 'passive', 'cancel and ask again: no second sound within the hour';
  perform pg_temp.as_user(ann); perform public.approve_request(bob, '{}'); 
  select message into m from public.t_sent;
  assert m ->> 'sound' = 'default' and m -> 'data' ->> 'kind' = 'person' and not m ? 'categoryId' and (m -> 'data' ->> 'person')::uuid = ann and m -> 'data' ->> 'name' = 'Ann Archer', 'approved: opens her page';
  perform pg_temp.is_eq(pg_temp.got(), 'bob: You have a new friend | Ann Archer accepted your friend request', 'approved');
  perform public.approve_request(bob, '{}'); perform public.set_shares(bob, '{type}');
  perform pg_temp.is_eq(pg_temp.got(), '', 'a retry and a change of shares');

  -- ─── a friend's run: off until chosen ───
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'friends start off');
  perform pg_temp.as_user(bob);
  assert public.set_person_notify(ann, false, true), 'on for Ann only';
  assert not public.set_person_notify(cat, false, true) and not public.set_person_notify(ann, true, true), 'not linked';
  assert public.friends_home() -> 'friends' -> 0 -> 'notify' = 'true', 'the switch comes back';
  perform pg_temp.run_of(ann, r1);
  select message into m from public.t_sent;
  assert m ->> 'categoryId' = 'friendRun' and m -> 'data' ->> 'kind' = 'friendRun' and (m -> 'data' ->> 'run')::uuid = r1, 'opens the run';
  perform pg_temp.is_eq(pg_temp.got(), 'bob: Ann ran 5.22 mi | 8:51/mi', 'in his own unit, and Ann hears nothing about herself');
  perform pg_temp.run_of(bob, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'his choice is not hers');
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits) values (r1, ann, 'Run', current_date, now(), 1, 1, 'apple_health', '[]') on conflict do nothing;
  perform pg_temp.is_eq(pg_temp.got(), '', 'the same run again');
  perform pg_temp.run_of(ann, gen_random_uuid(), now() - interval '25 hours'); perform pg_temp.run_of(ann, gen_random_uuid(), now() + interval '3 hours');
  perform pg_temp.is_eq(pg_temp.got(), '', 'an old run and one from the future');
  update public.profiles set runs_from = current_date + 2 where user_id = ann;
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'before her start date');
  update public.profiles set runs_from = null where user_id = ann;
  update public.friendships set addressee_shares = null where addressee = ann;
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'she shares nothing');
  update public.friendships set addressee_shares = '{}' where addressee = ann;
  -- general setting on, Ann off
  update public.profiles set notify = '{"friendRuns": true}' where user_id = bob;
  perform public.set_person_notify(ann, false, null); perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), 'bob: Ann ran 5.22 mi | 8:51/mi', 'friends on');
  perform public.set_person_notify(ann, false, false); perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'friends on, Ann off');

  -- ─── kudos: one message per run, the first with a sound ───
  perform public.set_kudos(ann, r1, true);
  select message into m from public.t_sent;
  assert m ->> 'sound' = 'default' and m ->> 'collapseId' = 'k-' || r1, 'first kudos';
  perform pg_temp.is_eq(pg_temp.got(), 'ann: Bob gave you kudos | 8.40 km · ' || to_char(now()::date, 'Mon FMDD'), 'kudos');
  insert into public.kudos (owner, run_id, giver) values (ann, r1, cat);
  select message into m from public.t_sent;
  assert m ->> 'sound' is null and m ->> 'collapseId' = 'k-' || r1 and m ->> 'title' ~ '^(Bob and Cat|Cat and Bob) gave you kudos$', 'the second one takes its place quietly';
  insert into public.kudos (owner, run_id, giver) values (ann, r1, dan);
  assert (select message ->> 'title' from public.t_sent order by n desc limit 1) ~ '^\w+ and 2 others gave you kudos$', 'three';
  insert into public.kudos (owner, run_id, giver) values (ann, r1, ann);
  delete from public.t_sent where n < (select max(n) from public.t_sent);
  assert (select count(*) from public.t_sent) = 1 and pg_temp.got() !~ 'Ann', 'never for myself';
  update public.profiles set notify = '{"kudos": false}' where user_id = ann;
  delete from public.kudos where giver = bob; perform public.set_kudos(ann, r1, true);
  perform pg_temp.is_eq(pg_temp.got(), '', 'kudos off');

  -- ─── comments: to the owner only, never their text ───
  assert public.add_comment(gen_random_uuid(), ann, r1, 'my heart was at 190') = 'ok', 'Bob comments';
  select message into m from public.t_sent order by n desc limit 1;
  assert m ->> 'sound' = 'default' and m ->> 'collapseId' = 'c-' || r1 and m -> 'data' ->> 'kind' = 'comment' and m::text not like '%190%', 'first comment, without its text';
  perform pg_temp.is_eq(pg_temp.got(), 'ann: Bob commented on your run | 8.40 km · ' || to_char(now()::date, 'Mon FMDD'), 'comment');
  insert into public.comments (id, owner, run_id, writer, body) values (gen_random_uuid(), ann, r1, cat, 'x');
  select message into m from public.t_sent order by n desc limit 1;
  assert m ->> 'sound' is null and m ->> 'title' = 'Cat and Bob commented on your run', 'the second one takes its place quietly';
  perform pg_temp.got();
  insert into public.comment_reports (comment_id, reporter, writer, owner, run_id, body) select c.id, ann, c.writer, c.owner, c.run_id, c.body from public.comments c where c.writer = bob;
  insert into public.comments (id, owner, run_id, writer, body) values (gen_random_uuid(), ann, r1, cat, 'y');
  assert (select message ->> 'title' from public.t_sent order by n desc limit 1) = 'Cat commented on your run', 'nobody whose comment she reported';
  perform pg_temp.got();
  insert into public.comments (id, owner, run_id, writer, body) values (gen_random_uuid(), ann, r1, ann, 'x');
  perform pg_temp.is_eq(pg_temp.got(), '', 'my own comment');
  update public.profiles set notify = '{"kudos": false, "comments": false}' where user_id = ann;
  perform public.add_comment(gen_random_uuid(), ann, r1, 'again');
  perform pg_temp.is_eq(pg_temp.got(), '', 'comments off');
  update public.profiles set notify = '{"kudos": false}' where user_id = ann;
  update public.profiles set notify = null where user_id = ann;

  -- ─── coach ───
  perform pg_temp.as_user(cat); perform public.send_coach_request(ann);
  select message into m from public.t_sent limit 1;
  assert m ->> 'categoryId' = 'request' and m -> 'data' = jsonb_build_object('kind', 'request', 'person', cat, 'coach', true), 'button Accept, for a coach';
  perform pg_temp.is_eq(pg_temp.got(), 'ann: Coach request | Cat wants to coach you', 'coach request');
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'a waiting coach hears nothing');
  perform pg_temp.as_user(ann); perform public.approve_coach(cat);
  perform pg_temp.is_eq(pg_temp.got(), 'cat: You have a new trainee | Ann Archer accepted you as coach', 'approved');
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), 'cat: Ann ran 8.40 km | 5:30/km', 'every trainee, from the start');
  perform pg_temp.run_of(cat, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'a trainee hears nothing about the coach');
  perform pg_temp.as_user(cat);
  assert public.set_person_notify(ann, true, false), 'a trainee of mine';
  assert public.coach_home(current_date) -> 'trainees' -> 0 -> 'notify' = 'false', 'the switch comes back';
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'Ann off');

  -- a friend and coach gets one message, by the coach's switch
  insert into public.friendships (requester, addressee, requester_shares, addressee_shares, accepted_at, requester_notify) values (cat, ann, '{}', '{}', now(), true);
  delete from public.t_sent;
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'also a friend: the switch as a coach counts');
  perform public.set_person_notify(ann, true, null); perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), 'cat: Ann ran 8.40 km | 5:30/km', 'also a friend: one message');

  -- daily review
  slot := to_char(date_bin('15 minutes', now(), 'epoch') at time zone noon, 'HH24:MI');
  update public.profiles set notify = jsonb_build_object('trainees', 'daily', 'dailyAt', slot) where user_id = cat;
  perform private.send_reviews();
  perform pg_temp.is_eq(pg_temp.got(), '', 'nobody ran: no review');
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'daily: nothing at once');
  perform public.set_person_notify(ann, true, true); perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), 'cat: Ann ran 8.40 km | 5:30/km', 'daily and Ann on: at once …');
  perform private.send_reviews(now() + interval '15 minutes'); perform private.send_reviews(now() - interval '15 minutes');
  perform pg_temp.is_eq(pg_temp.got(), '', 'not her time');
  perform private.send_reviews(date_bin('15 minutes', now(), 'epoch') + interval '14 minutes');
  perform pg_temp.is_eq(pg_temp.got(), 'cat: 1 trainee ran | Ann', '… and in the review, once, even when the job is late');
  perform private.send_reviews();
  perform pg_temp.is_eq(pg_temp.got(), '', 'only once');
  perform public.set_person_notify(ann, true, false); perform pg_temp.run_of(ann, gen_random_uuid()); perform private.send_reviews();
  perform pg_temp.is_eq(pg_temp.got(), 'cat: 1 trainee ran | Ann', 'the review covers everyone, whatever the switches say');
  perform pg_temp.run_of(ann, gen_random_uuid());
  update public.profiles set notify = '{"trainees": "off"}' where user_id = cat;
  perform private.send_reviews();
  perform pg_temp.is_eq(pg_temp.got(), '', 'off');
  assert not exists (select 1 from private.review_runs where coach = cat), 'nothing is left waiting';
  perform public.set_person_notify(ann, true, null); perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'trainees off');
  update public.profiles set notify = '{"trainees": 5, "friendRuns": [1], "kudos": {"a": 1}, "dailyAt": null}' where user_id = cat;
  perform public.set_person_notify(ann, true, true); perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), 'cat: Ann ran 8.40 km | 5:30/km', 'nonsense in the settings breaks nothing');

  -- targets
  perform public.set_coach_target(ann, jsonb_build_object('id', t1, 'kind', 'km', 'period', 'week', 'repeats', true, 'goal_km', 40, 'starts_on', current_date));
  perform pg_temp.is_eq(pg_temp.got(), 'ann: New target | Cat set you a target', 'target');
  update public.targets set notice = null where id = t1;
  perform public.set_coach_target(ann, jsonb_build_object('id', t1, 'kind', 'km', 'period', 'week', 'repeats', true, 'goal_km', 50, 'starts_on', current_date));
  perform pg_temp.is_eq(pg_temp.got(), 'ann: Target changed | Cat changed your target', 'changed');
  insert into public.targets (id, user_id, kind, period, goal_km, starts_on) values (gen_random_uuid(), ann, 'km', 'week', 10, current_date);
  perform public.remove_coach_target(ann, t1, false);
  perform pg_temp.is_eq(pg_temp.got(), '', 'own targets and a removed one');

  -- coaching ends: nothing more
  perform public.remove_coaching(cat, ann); delete from public.friendships where requester = cat;
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'after coaching ended');

  -- ─── night, old phones, a failed message, logout ───
  update public.profiles set notify = '{"friendRuns": true}' where user_id = bob;
  perform pg_temp.as_user(bob); perform public.set_person_notify(ann, false, null);
  foreach i in array array[22, 3, 6] loop
    perform public.register_device('ExponentPushToken[bob]', pg_temp.zone_at(i), 'mi'); perform pg_temp.run_of(ann, gen_random_uuid());
    assert (select message ->> 'interruptionLevel' from public.t_sent) = 'passive', 'night';
    delete from public.t_sent;
  end loop;
  foreach i in array array[7, 21] loop
    delete from private.told where user_id = bob;
    perform public.register_device('ExponentPushToken[bob]', pg_temp.zone_at(i), 'mi'); perform pg_temp.run_of(ann, gen_random_uuid());
    assert (select message ->> 'sound' from public.t_sent) = 'default', 'day';
    delete from public.t_sent;
  end loop;
  perform pg_temp.run_of(ann, gen_random_uuid());
  assert (select message ->> 'interruptionLevel' from public.t_sent) = 'passive', 'one sound an hour per runner, however many runs';
  delete from public.t_sent;
  update public.devices set seen_at = now() - interval '61 days' where user_id = bob;
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), '', 'a phone not seen for 60 days');
  perform private.send_reviews();
  assert not exists (select 1 from public.devices where user_id = bob), 'and it is deleted';

  perform public.register_device('ExponentPushToken[broken]', noon, 'km');
  r := gen_random_uuid(); perform pg_temp.run_of(ann, r);
  assert exists (select 1 from public.runs where id = r and user_id = ann), 'a failed message never loses the run';
  -- one friend's broken phone (bob) doesn't stop the message to the next (dan), nor the coach's review (cat)
  insert into public.friendships (requester, addressee, requester_shares, addressee_shares, accepted_at, requester_notify) values (dan, ann, '{}', '{}', now(), true);
  insert into public.coachings (coach, trainee, accepted_at) values (cat, ann, now());
  update public.profiles set notify = '{"trainees": "daily"}' where user_id = cat;
  perform pg_temp.as_user(dan); perform public.register_device('ExponentPushToken[dan]', noon, 'km');
  delete from public.t_sent;
  perform pg_temp.run_of(ann, gen_random_uuid());
  perform pg_temp.is_eq(pg_temp.got(), 'dan: Ann ran 8.40 km | 5:30/km', 'one broken phone');
  assert exists (select 1 from private.review_runs where coach = cat), 'the review is kept';
  -- the next user of this phone
  perform pg_temp.as_user(dan); perform public.register_device('ExponentPushToken[ann]', noon, 'km');
  assert (select user_id from public.devices where token = 'ExponentPushToken[ann]') = dan, 'the phone moves with its user';
  for i in 1..12 loop perform public.register_device('ExponentPushToken[d' || i || ']', noon, 'km'); end loop;
  assert (select count(*) from public.devices where user_id = dan) = 10 and exists (select 1 from public.devices where token = 'ExponentPushToken[d12]'), 'at most 10 phones';
  perform public.forget_device('ExponentPushToken[d12]');
  assert not exists (select 1 from public.devices where token = 'ExponentPushToken[d12]'), 'logout';
end $$;

-- RA-68: added to a race
do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); e uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); noon text := pg_temp.zone_at(12); m jsonb;
begin
  insert into auth.users (id, email) values (ann, ann || '@example.com'), (bob, bob || '@example.com');
  update public.profiles set first_name = 'Ann' where user_id = ann;
  insert into public.friendships (requester, addressee, accepted_at) values (ann, bob, now());
  delete from public.t_sent;
  perform pg_temp.as_user(bob); perform public.register_device('ExponentPushToken[racebob]', noon, 'km');
  perform pg_temp.as_user(ann);
  -- RA-66: merging and undoing is silent
  delete from public.t_sent;
  declare ids uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  begin
    perform pg_temp.run_of(ann, ids[1]), pg_temp.run_of(ann, ids[2]);
    delete from public.t_sent;
    update public.runs set merge = jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('id', ids[1]), jsonb_build_object('id', ids[2])), 'before', '{}'::jsonb) where id = ids[1];
    update public.runs set merge = null where id = ids[1];
  end;
  perform pg_temp.is_eq(pg_temp.got(), '', 'merge and undo send nothing');
  insert into public.my_races (id, status, name, date, target_sec) values (e, 'signed', 'Park run', current_date + 30, 1500), (e2, 'signed', 'Other run', current_date + 40, null);
  perform public.invite_to_race(e, array[bob]);
  select message into m from public.t_sent;
  assert m ->> 'sound' = 'default' and m ->> 'categoryId' = 'race' and m -> 'data' = jsonb_build_object('kind', 'race', 'day', current_date + 30, 'entry', e), 'opens its day, with its buttons';
  perform pg_temp.is_eq(pg_temp.got(), 'racebob: Race with Ann | Ann added you to Park run · ' || to_char(current_date + 30, 'Mon FMDD'), 'added');
  perform public.invite_to_race(e, array[bob]);
  perform pg_temp.is_eq(pg_temp.got(), '', 'nothing for the same invitation again');
  perform public.invite_to_race(e2, array[bob]);
  assert (select message ->> 'interruptionLevel' = 'passive' from public.t_sent), 'one sound an hour per friend';
  delete from public.t_sent;
  perform pg_temp.as_user(bob); perform public.answer_race(e, false); perform public.answer_race(e2, true, 5);
  perform pg_temp.is_eq(pg_temp.got(), '', 'answers are silent');
  perform pg_temp.as_user(ann); perform public.invite_to_race(e, array[bob]);
  assert (select count(*) from public.t_sent) = 1, 'asked again after a no';
  delete from public.t_sent;
  update public.profiles set notify = '{"raceInvite": false}' where user_id = bob;
  perform pg_temp.as_user(bob); perform public.answer_race(e, false);
  perform pg_temp.as_user(ann); perform public.invite_to_race(e, array[bob]);
  perform pg_temp.is_eq(pg_temp.got(), '', 'switched off');
end $$;

rollback;
