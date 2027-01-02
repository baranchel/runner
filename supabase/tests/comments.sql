-- RA-52: who reads, writes, deletes and reports comments. Run in the Supabase SQL Editor after the comments migration.
-- Everything happens in a transaction that is rolled back, so nothing is kept. A failed check shows as an error; no error = all passed.
begin;

create function pg_temp.as_user(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true)
$$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid(); dan uuid := gen_random_uuid(); eve uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r0 uuid := gen_random_uuid(); rb uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid(); cb uuid := gen_random_uuid();
  tag text := substr(md5(random()::text), 1, 8);
  rh uuid := gen_random_uuid(); ch uuid := gen_random_uuid(); hide boolean;
  j jsonb; keys text[]; who uuid; i int;
begin
  insert into auth.users (id, email) values (ann, tag || 'a@example.com'), (bob, tag || 'b@example.com'), (cat, tag || 'c@example.com'), (dan, tag || 'd@example.com'), (eve, tag || 'e@example.com');
  update public.profiles set username = 'ann_' || tag, first_name = 'Ann', last_name = 'Archer', runs_from = '2026-01-01' where user_id = ann;
  update public.profiles set username = 'bob_' || tag, first_name = 'Bob', last_name = 'Baker' where user_id = bob;
  update public.profiles set username = 'cat_' || tag, first_name = 'Cat', last_name = 'Cole' where user_id = cat;
  update public.profiles set username = 'dan_' || tag, first_name = 'Dan', last_name = 'Dean' where user_id = dan;
  update public.profiles set username = 'eve_' || tag, first_name = 'Eve', last_name = 'East' where user_id = eve;
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits, edits) values
    (r1, ann, 'Morning', '2026-06-01', '2026-06-01T06:00:00Z', 10, 3000, 'apple_health', '[]', '{"distanceKm": 10.5}'),
    (r0, ann, 'Old',     '2025-06-01', '2025-06-01T06:00:00Z',  5, 1500, 'apple_health', '[]', '{}'),
    (rb, bob, 'Bobs',    '2026-06-02', '2026-06-02T06:00:00Z',  6, 1800, 'apple_health', '[]', '{}');
  -- Bob is a friend; Dan is one too, but Ann hasn't chosen what he sees; Cat coaches Ann; Eve is a stranger
  insert into public.friendships (requester, addressee, requester_shares, addressee_shares, accepted_at) values (ann, bob, '{}', '{}', now()), (dan, ann, '{}', null, now());
  insert into public.coachings (coach, trainee, accepted_at) values (cat, ann, now());

  set local role authenticated;

  -- nobody else
  foreach who in array array[dan, eve] loop
    perform pg_temp.as_user(who);
    assert public.run_comments(ann, r1) is null and public.add_comment(gen_random_uuid(), ann, r1, 'hi') = 'gone', 'no access: no reading, no writing';
  end loop;

  -- a friend writes
  perform pg_temp.as_user(bob);
  assert public.add_comment(c1, ann, r1, '  Great run!  ') = 'ok' and public.add_comment(c1, ann, r1, 'Great run!') = 'ok', 'the same id twice';
  assert public.run_comments(ann, r0) is null and public.add_comment(gen_random_uuid(), ann, r0, 'x') = 'gone', 'not on a run before the start date';
  j := public.run_comments(ann, r1);
  assert jsonb_array_length(j -> 'comments') = 1 and j -> 'comments' -> 0 ->> 'text' = 'Great run!' and j -> 'comments' -> 0 ->> 'mine' = 'true', 'one comment, trimmed';
  assert j ->> 'name' = 'Ann Archer' and (j ->> 'distanceKm')::float8 = 10.5 and j ->> 'date' = '2026-06-01' and j ->> 'own' = 'false' and j ->> 'coach' = 'false', 'the line at the top';
  begin perform public.add_comment(gen_random_uuid(), ann, r1, '   '); raise exception 'empty comment accepted'; exception when check_violation then null; end;
  begin perform public.add_comment(gen_random_uuid(), ann, r1, repeat('x', 501)); raise exception 'long comment accepted'; exception when check_violation then null; end;
  assert public.friend_run(ann, r1) ->> 'comments' = '1' and public.friend_feed() -> 0 ->> 'comments' = '1', 'the number';

  -- the coach reads a stranger's comment: short name, nothing about runs
  perform pg_temp.as_user(cat);
  j := public.run_comments(ann, r1);
  assert j ->> 'coach' = 'true' and j -> 'comments' -> 0 -> 'person' ->> 'name' = 'Bob B' and j -> 'comments' -> 0 ->> 'mine' = 'false', 'the coach reads, short name';
  select array_agg(k order by k) into keys from jsonb_object_keys(j -> 'comments' -> 0 -> 'person') k;
  assert keys = array['id', 'name', 'photo', 'username'], 'no more about a writer';
  select array_agg(k order by k) into keys from jsonb_object_keys(j -> 'comments' -> 0) k;
  assert keys = array['createdAt', 'id', 'mine', 'person', 'text'], 'no more about a comment';
  assert public.add_comment(c2, ann, r1, 'You started too fast') = 'ok', 'the coach writes';
  assert public.trainee_data(ann) -> 'comments' -> r1::text = '2', 'the number for the coach';
  assert not public.delete_comment(c1), 'not somebody else''s';

  -- the owner: bell, answer
  perform pg_temp.as_user(ann);
  j := public.friends_home() -> 'comments';
  assert jsonb_array_length(j) = 2 and j -> 0 -> 'person' ->> 'name' = 'Cat Cole' and j -> 0 ->> 'runId' = r1::text, 'under the bell, newest first';
  assert public.add_comment(c3, null, r1, 'Thanks') = 'ok' and jsonb_array_length(public.friends_home() -> 'comments') = 2, 'my own is not new for me';
  assert public.run_comments(null, r1) ->> 'own' = 'true' and jsonb_array_length(public.run_comments(null, r1) -> 'comments') = 3, 'null = my own run';
  assert public.run_comments(null, r0) is not null and public.run_comments(null, rb) is null, 'any run of mine, nobody else''s';
  perform public.comments_seen((j -> 1 ->> 'createdAt')::timestamptz);
  assert jsonb_array_length(public.friends_home() -> 'comments') = 1, 'a newer one stays new';
  perform public.comments_seen('infinity', r0);
  assert jsonb_array_length(public.friends_home() -> 'comments') = 1, 'only that run';
  perform public.comments_seen('infinity', r1);
  assert public.friends_home() -> 'comments' = '[]', 'seen';
  assert not public.set_kudos(ann, r1, true), 'still no kudos for myself';
  assert public.my_reactions() = jsonb_build_object('kudos', '{}'::jsonb, 'comments', jsonb_build_object(r1, 3)), 'the numbers in my list';
  perform pg_temp.as_user(bob);
  assert public.set_kudos(ann, r1, true) and public.my_reactions() = '{"kudos": {}, "comments": {}}', 'only on my own runs';
  perform pg_temp.as_user(ann);
  assert public.my_reactions() -> 'kudos' = jsonb_build_object(r1, 1), 'a friend''s kudos is counted';

  -- report: gone for the reporter only, and the copy stays
  perform pg_temp.as_user(bob);
  assert public.report_comment(c2) and public.report_comment(c2) and not public.report_comment(c1), 'twice is once; not my own';
  assert jsonb_array_length(public.run_comments(ann, r1) -> 'comments') = 2 and public.friend_run(ann, r1) ->> 'comments' = '2', 'hidden and not counted';
  perform pg_temp.as_user(eve);
  assert not public.report_comment(c1), 'a stranger reports nothing';
  perform pg_temp.as_user(cat);
  assert jsonb_array_length(public.run_comments(ann, r1) -> 'comments') = 3, 'others still see it';
  assert public.delete_comment(c2) and public.delete_comment(c2), 'my own, twice is fine';
  perform pg_temp.as_user(ann);
  assert public.delete_comment(c1), 'the owner deletes any';
  assert jsonb_array_length(public.run_comments(null, r1) -> 'comments') = 1, 'only mine is left';   -- on its own: one statement sees one state
  reset role;
  assert (select body from public.comment_reports where comment_id = c2 and reporter = bob) = 'You started too fast', 'the report survives';
  set local role authenticated;

  -- the limit
  perform pg_temp.as_user(cat);
  for i in 1..20 loop assert public.add_comment(gen_random_uuid(), ann, r1, 'n' || i) = 'ok', format('comment %s', i); end loop;
  assert public.add_comment(gen_random_uuid(), ann, r1, 'one more') = 'limit', 'the 21st has to wait';

  -- a link ends: comments between the two go, in both directions
  perform pg_temp.as_user(ann);
  assert public.add_comment(cb, bob, rb, 'Nice') = 'ok', 'Ann on Bob''s run';
  -- RA-66: a run that is part of a merged one is hidden from everybody, with its comments and kudos; undone, all is back
  reset role;
  insert into public.runs (id, user_id, name, date, started_at, distance_km, time_sec, source, splits) values (rh, ann, 'Part', '2026-06-04', '2026-06-04T06:00:00Z', 2, 700, 'apple_health', '[]');
  insert into public.comments (id, owner, run_id, writer, body) values (ch, ann, rh, bob, 'On a part');
  insert into public.kudos (owner, run_id, giver) values (ann, rh, bob);
  foreach hide in array array[true, false] loop
    update public.runs set merged_into = case when hide then r1 end where id = rh;
    set local role authenticated;
    foreach who in array array[ann, bob, cat] loop
      perform pg_temp.as_user(who);
      assert (public.run_comments(ann, rh) is null) = hide, 'a part: hidden when merged, readable when undone';
    end loop;
    perform pg_temp.as_user(ann);
    assert (public.friends_home() -> 'comments')::text like '%' || rh || '%' <> hide and (public.friends_home() -> 'kudos')::text like '%' || rh || '%' <> hide, 'the bell';
    perform pg_temp.as_user(bob);
    if hide then assert public.add_comment(gen_random_uuid(), ann, rh, 'x') = 'gone' and public.friend_run(ann, rh) is null, 'no writing on a part'; end if;
    reset role;
  end loop;
  delete from public.runs where id = rh;
  set local role authenticated;

  perform pg_temp.as_user(bob);
  assert public.add_comment(c1, ann, r1, 'Bye') = 'ok', 'Bob on Ann''s run';
  perform public.remove_friend(ann);
  assert public.run_comments(ann, r1) is null and public.add_comment(gen_random_uuid(), ann, r1, 'x') = 'gone', 'no access any more';
  assert public.run_comments(null, rb) -> 'comments' = '[]', 'Ann''s comment went';
  perform pg_temp.as_user(ann);
  assert jsonb_array_length(public.run_comments(null, r1) -> 'comments') = 21, 'Bob''s went, the coach''s and mine stay';

  begin perform 1 from public.comments; raise exception 'comments readable'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.comment_reports; raise exception 'reports readable'; exception when insufficient_privilege then null; end;

  reset role;
  set local role anon;
  begin perform public.run_comments(ann, r1); raise exception 'signed out: readable'; exception when insufficient_privilege then null; end;
  begin perform public.my_reactions(); raise exception 'signed out: numbers readable'; exception when insufficient_privilege then null; end;
  begin perform public.add_comment(gen_random_uuid(), ann, r1, 'x'); raise exception 'signed out: writable'; exception when insufficient_privilege then null; end;
  reset role;

  delete from public.runs where id = r1;
  assert not exists (select 1 from public.comments where run_id = r1), 'a deleted run takes its comments along';
end $$;

rollback;
