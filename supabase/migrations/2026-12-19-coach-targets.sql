-- RA-54: a coach sets targets for a trainee. Run once in the Supabase SQL Editor, then publish the app update.
begin;

-- RA-54: who set it (null = the user) and whether the trainee has seen it. Coaches write only through set_coach_target / remove_coach_target.
alter table public.targets
  add column set_by uuid references auth.users on delete set null,
  add column notice text check (notice in ('new', 'changed'));
create index targets_set_by on public.targets (set_by) where set_by is not null;

-- What the app itself may change on a coach's target: position, celebrated_on, ended_on, deleted, and marking the notice as seen.
-- The functions below run as their owner, so this leaves them alone.
create function private.guard_target() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    if new.set_by is null then new.notice := null; end if;  -- also when the coach's account is deleted
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.set_by := null; new.notice := null;
    return new;
  end if;
  new.set_by := old.set_by;
  if new.notice is not null then new.notice := old.notice; end if;
  if old.set_by is not null then
    new.kind := old.kind; new.period := old.period; new.repeats := old.repeats; new.goal_km := old.goal_km;
    new.goal_runs := old.goal_runs; new.goal_sec := old.goal_sec; new.starts_on := old.starts_on; new.due_on := old.due_on;
  end if;
  return new;
end $$;
create trigger guard before insert or update on public.targets for each row execute function private.guard_target();

-- Coaches also get the measured fastest stretches, so a timed target shows the same on both phones.
create or replace function private.coached_run(r public.runs) returns jsonb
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
    'needs_type', false, 'bests', r.bests,
    -- only that these two were corrected (their values are above): the measured stretches don't count then (timeForKm)
    'edits', (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.edits) e where e.key in ('distanceKm', 'timeSec')))
$$;

-- + the trainee's week start and the targets this coach set
create or replace function public.trainee_data(trainee_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.coaches(auth.uid(), trainee_id) then
    jsonb_build_object(
      'maps', private.sees_routes(auth.uid(), trainee_id),
      'runs',  (select coalesce(jsonb_agg(private.coached_run(r) order by r.date desc, r.started_at desc nulls last), '[]')
                from private.trainee_runs(trainee_id) r),
      'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'hue', t.hue)), '[]')
                from public.run_types t where t.user_id = trainee_id and not t.deleted),
      'shoes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'brand', s.brand, 'model', s.model, 'name', s.name, 'color', s.color)), '[]')
                from public.shoes s where s.user_id = trainee_id),
      'kudos', (select coalesce(jsonb_object_agg(x.run_id, jsonb_build_object('kudos', x.n, 'mine', x.mine)), '{}')
                from (select k.run_id, count(*) as n, bool_or(k.giver = auth.uid()) as mine from public.kudos k
                      where k.owner = trainee_id and k.run_id in (select r.id from private.trainee_runs(trainee_id) r)
                      group by k.run_id) x),
      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id),
      'weekStart', (select p.week_start from public.profiles p where p.user_id = trainee_id),
      -- only what this coach set; deleted / ended_on = the trainee removed it
      'targets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'period', t.period, 'repeats', t.repeats,
                    'goal_km', t.goal_km, 'goal_runs', t.goal_runs, 'goal_sec', t.goal_sec, 'starts_on', t.starts_on, 'due_on', t.due_on,
                    'ended_on', t.ended_on, 'position', t.position, 'celebrated_on', t.celebrated_on, 'deleted', t.deleted) order by t.position), '[]')
                  from public.targets t where t.user_id = trainee_id and t.set_by = auth.uid()))
  end
$$;

-- ─── Coach targets (RA-54) ───────────────────────────────────────────────────
-- Check after any change here: supabase/tests/coach-targets.sql

-- Coaching ended, whichever way: the trainee keeps the targets as their own.
create function private.keep_targets() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.targets t set set_by = null, notice = null where t.user_id = old.trainee and t.set_by = old.coach;
  return null;
end $$;
create trigger keep_targets after delete on public.coachings for each row execute function private.keep_targets();

-- The day a target stops: never before the trainee's latest run, or its medal would be lost (time zones).
create function private.stop_day(who uuid) returns date
language sql stable set search_path = '' as $$
  select greatest(current_date, (select max(r.date) from public.runs r where r.user_id = who))
$$;

-- Creates a target, or changes the coach's own one with the same id (also a retry). replaces = the reached one it takes over from.
-- 'ok' · 'full' (20 already) · 'gone' (not my trainee, or not my target any more). Same rules as problem() in src/targets/targets.ts.
create function public.set_coach_target(trainee_id uuid, target jsonb, replaces uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  g   public.targets := jsonb_populate_record(null::public.targets, target);
  old public.targets;
  pos double precision;
begin
  -- locked: coaching can't end in between, and two saves can't pass the limit together
  perform 1 from public.coachings c where c.coach = me and c.trainee = trainee_id and c.accepted_at is not null for update;
  if not found then return 'gone'; end if;

  if (g.id is not null and case g.kind
        when 'run' then g.period is null and not coalesce(g.repeats, false) and g.goal_runs is null
          and (g.goal_km is not null or g.goal_sec is not null) and (g.goal_km is null or g.goal_sec is null or g.goal_km >= 1)
        when 'km' then g.period is not null and g.goal_km is not null and g.goal_runs is null and g.goal_sec is null and g.due_on is null
        when 'runs' then g.period is not null and g.goal_runs is not null and g.goal_km is null and g.goal_sec is null and g.due_on is null
      end
      and coalesce(g.goal_km > 0 and g.goal_km <= 10000, true) and coalesce(g.goal_runs between 1 and 366, true)
      and coalesce(g.goal_sec between 1 and 86400, true) and coalesce(g.due_on >= current_date - 1, true)) is not true then
    raise exception 'bad target' using errcode = 'check_violation';
  end if;

  select * into old from public.targets t where t.id = g.id for update;
  if found then
    if old.user_id <> trainee_id or old.set_by is distinct from me or old.deleted or old.ended_on is not null then return 'gone'; end if;
    if (g.starts_on = old.starts_on or g.starts_on between current_date - 1 and current_date + 1) is not true then
      raise exception 'bad start' using errcode = 'check_violation';
    end if;
    update public.targets t set kind = g.kind, period = g.period, repeats = coalesce(g.repeats, false), goal_km = g.goal_km, goal_runs = g.goal_runs,
      goal_sec = g.goal_sec, due_on = g.due_on, starts_on = g.starts_on, celebrated_on = g.celebrated_on,
      notice = case when old.notice = 'new' then 'new'
        when (old.kind, old.period, old.repeats, old.goal_km, old.goal_runs, old.goal_sec, old.due_on, old.starts_on) is not distinct from
          (g.kind, g.period, coalesce(g.repeats, false), g.goal_km, g.goal_runs, g.goal_sec, g.due_on, g.starts_on) then old.notice
        else 'changed' end
    where t.id = g.id;
    return 'ok';
  end if;

  if (g.starts_on between current_date - 1 and current_date + 1) is not true then
    raise exception 'bad start' using errcode = 'check_violation';
  end if;
  if replaces is not null then
    update public.targets t set ended_on = private.stop_day(trainee_id), set_by = null, notice = null
    where t.id = replaces and t.user_id = trainee_id and t.set_by = me and not t.deleted and t.ended_on is null returning t.position into pos;
    if not found then return 'gone'; end if;
  else
    if (select count(*) from public.targets t where t.user_id = trainee_id and t.set_by = me) >= 20 then return 'full'; end if;
    select coalesce(max(t.position), 0) + 1 into pos from public.targets t where t.user_id = trainee_id and not t.deleted;
  end if;
  insert into public.targets (id, user_id, kind, period, repeats, goal_km, goal_runs, goal_sec, starts_on, due_on, position, celebrated_on, set_by, notice)
  values (g.id, trainee_id, g.kind, g.period, coalesce(g.repeats, false), g.goal_km, g.goal_runs, g.goal_sec, g.starts_on, g.due_on, pos, g.celebrated_on, me,
    case when replaces is null then 'new' else 'changed' end);
  return 'ok';
end $$;

-- Off the coach's page. keep = it was reached: it only stops, and the trainee keeps the medals.
-- One the trainee removed already stays as they left it. false = nothing of mine there.
create function public.remove_coach_target(trainee_id uuid, target_id uuid, keep boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.targets t set set_by = null, notice = null,
    ended_on = case when keep and not t.deleted then coalesce(t.ended_on, private.stop_day(trainee_id)) else t.ended_on end,
    deleted = t.deleted or (not keep and t.ended_on is null)
  where t.id = target_id and t.user_id = trainee_id and t.set_by = auth.uid() and private.coaches(auth.uid(), trainee_id);
  return found;
end $$;

revoke execute on function public.set_coach_target(uuid, jsonb, uuid), public.remove_coach_target(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_coach_target(uuid, jsonb, uuid), public.remove_coach_target(uuid, uuid, boolean) to authenticated;

commit;
