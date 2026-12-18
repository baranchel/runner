-- RA-49 Coach. Run ONCE in the Supabase SQL Editor BEFORE opening the new app code.
-- Then run supabase/tests/coach.sql and supabase/tests/friends.sql: they check the privacy rules and keep nothing.

begin;

-- ─── Coach (RA-49) ───────────────────────────────────────────────────────────
-- Check after any change here: supabase/tests/coach.sql (and supabase/tests/friends.sql)

-- One row per coach and trainee. accepted_at null = the request waits for the trainee.
-- The coach shares nothing; the trainee shares every run (private.coached_run).
create table public.coachings (
  coach       uuid not null references auth.users on delete cascade,
  trainee     uuid not null references auth.users on delete cascade,
  accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  primary key (coach, trainee),
  check (coach <> trainee)
);
create index coachings_trainee on public.coachings (trainee);

-- No policies and no grants: the app reaches it only through the functions below.
alter table public.coachings enable row level security;
revoke all on public.coachings from anon, authenticated;

-- A coach reads each trainee's runs by day (up to ~100 trainees per call).
create index runs_user_date on public.runs (user_id, date);

-- A trainee's run for their coach: every field, the trainee's edits applied (the edits themselves stay home).
-- Built from an explicit list, so a column added to `runs` later stays private until someone adds it here.
-- Same shape as a synced row (src/db/merge.ts RunRow), so the app reads it with rowToRun().
create function private.coached_run(r public.runs) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'healthkit_uuid', null::text, 'type_id', r.type_id,
    'name', private.edited(r.edits, 'name', to_jsonb(r.name)),
    'date', r.date, 'started_at', r.started_at,
    'distance_km', private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km)),
    'time_sec', private.edited(r.edits, 'timeSec', to_jsonb(r.time_sec)),
    'avg_hr', private.edited(r.edits, 'avgHr', to_jsonb(r.avg_hr)),
    'max_hr', private.edited(r.edits, 'maxHr', to_jsonb(r.max_hr)),
    'min_hr', private.edited(r.edits, 'minHr', to_jsonb(r.min_hr)),
    'elev_gain', private.edited(r.edits, 'elevGain', to_jsonb(r.elev_gain)),
    'cadence', r.cadence, 'stride_m', r.stride_m, 'calories', r.calories, 'source', r.source, 'notes', r.notes,
    'splits', r.splits, 'splits_mi', r.splits_mi, 'segments', r.segments, 'hr_hist', r.hr_hist, 'hr_curve', r.hr_curve,
    'shoe_id', r.shoe_id, 'sub_type', r.sub_type, 'weather', r.weather,
    'needs_type', false, 'edits', '{}'::jsonb)
$$;

-- The trainee's runs a coach may see: from their start date on.
create function private.trainee_runs(who uuid) returns setof public.runs
language sql stable set search_path = '' as $$
  select r.* from public.runs r join public.profiles p on p.user_id = r.user_id
  where r.user_id = who and r.date >= coalesce(p.runs_from, '-infinity'::date)
$$;

-- This week's distance and runs (week_from = first day of the coach's week) and the latest run, for the Trainees list.
create function private.trainee_week(who uuid, week_from date) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'weekKm', coalesce((select sum(private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km))::float8)
                        from private.trainee_runs(who) r where r.date >= week_from), 0),
    'weekRuns', (select count(*) from private.trainee_runs(who) r where r.date >= week_from),
    'lastAt', null, 'lastDay', null, 'lastLabel', null)
  || coalesce((
    select jsonb_build_object('lastAt', coalesce(to_jsonb(r.started_at), to_jsonb(r.date)), 'lastDay', r.date,
      'lastLabel', coalesce(to_jsonb(t.name), private.edited(r.edits, 'name', to_jsonb(r.name))))
    from private.trainee_runs(who) r
    left join public.run_types t on t.id = r.type_id and t.user_id = r.user_id and not t.deleted
    order by r.date desc, r.started_at desc nulls last limit 1), '{}')
$$;

-- Exact username. Strangers get "Dana K"; friends, a coach or trainee, and someone who asked you, their full name.
-- coaching = whether I coach them: 'none' / 'sent' (waiting) / 'coach'.
create or replace function public.find_user(uname text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  who uuid;
  rel text;
  coaching text;
  linked boolean;
begin
  select user_id into who from public.profiles where username = lower(trim(uname));
  if who is null then return null; end if;
  if who = me then rel := 'self';
  else
    select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
    from public.friendships where (requester = me and addressee = who) or (requester = who and addressee = me);
  end if;
  rel := coalesce(rel, 'none');
  select case when accepted_at is not null then 'coach' else 'sent' end into coaching
  from public.coachings where coach = me and trainee = who;
  linked := exists (select 1 from public.coachings c
    where (c.coach = who and c.trainee = me) or (c.coach = me and c.trainee = who and c.accepted_at is not null));
  return private.person(who, rel in ('none', 'sent') and not linked)
    || jsonb_build_object('relation', rel, 'coaching', coalesce(coaching, 'none'));
end $$;

-- 'sent', or 'coach' when they already approved. Refuses yourself (check) and unknown users (foreign key).
create function public.send_coach_request(trainee_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  rel text;
begin
  insert into public.coachings (coach, trainee) values (me, trainee_id) on conflict do nothing;
  select case when accepted_at is not null then 'coach' else 'sent' end into rel
  from public.coachings where coach = me and trainee = trainee_id;
  return rel;
end $$;

-- Only the trainee. Approving twice (a retry) is fine. false = the request is gone.
create function public.approve_coach(coach_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.coachings set accepted_at = coalesce(accepted_at, now()) where coach = coach_id and trainee = auth.uid();
  return found;
end $$;

-- Decline, cancel and remove, by either of the two.
create function public.remove_coaching(coach_id uuid, trainee_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.coachings where coach = coach_id and trainee = trainee_id and auth.uid() in (coach, trainee)
$$;

-- My trainees (with this week and the latest run), coach requests I sent, my coaches, coach requests waiting for me.
create function public.coach_home(week_from date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select c.trainee as who, c.accepted_at from public.coachings c where c.coach = auth.uid()
  ), theirs as (
    select c.coach as who, c.accepted_at from public.coachings c where c.trainee = auth.uid()
  )
  select jsonb_build_object(
    'trainees', (select coalesce(jsonb_agg(private.person(m.who) || jsonb_build_object('since', m.accepted_at)
                   || private.trainee_week(m.who, week_from)), '[]') from mine m where m.accepted_at is not null),
    'sent',     (select coalesce(jsonb_agg(private.person(m.who, true)), '[]') from mine m where m.accepted_at is null),
    'coaches',  (select coalesce(jsonb_agg(private.person(t.who) || jsonb_build_object('since', t.accepted_at)), '[]')
                 from theirs t where t.accepted_at is not null),
    'received', (select coalesce(jsonb_agg(private.person(t.who)), '[]') from theirs t where t.accepted_at is null))
$$;

-- Everything a coach sees of one trainee; null = not (or no longer) their coach.
create function public.trainee_data(trainee_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.coachings c
      where c.coach = auth.uid() and c.trainee = trainee_id and c.accepted_at is not null) then
    jsonb_build_object(
      'runs',  (select coalesce(jsonb_agg(private.coached_run(r) order by r.date desc, r.started_at desc nulls last), '[]')
                from private.trainee_runs(trainee_id) r),
      'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'hue', t.hue)), '[]')
                from public.run_types t where t.user_id = trainee_id and not t.deleted),
      'shoes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'brand', s.brand, 'model', s.model, 'name', s.name, 'color', s.color)), '[]')
                from public.shoes s where s.user_id = trainee_id),
      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id))
  end
$$;

revoke execute on function
  public.send_coach_request(uuid), public.approve_coach(uuid), public.remove_coaching(uuid, uuid),
  public.coach_home(date), public.trainee_data(uuid)
  from public, anon, authenticated;
grant execute on function
  public.send_coach_request(uuid), public.approve_coach(uuid), public.remove_coaching(uuid, uuid),
  public.coach_home(date), public.trainee_data(uuid)
  to authenticated;

commit;
