-- Run screen: how hard a run felt (rpe), indoor runs, and the sharing name 'effort'.
-- Run once in the Supabase SQL Editor BEFORE the app update, then the five files in supabase/tests.
begin;

alter table public.runs
  add column rpe smallint check (rpe between 1 and 10),
  add column indoor boolean;

alter table public.friendships
  drop constraint friendships_requester_shares_check,
  drop constraint friendships_addressee_shares_check,
  add constraint friendships_requester_shares_check check (requester_shares <@ array['route', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'effort', 'shoe']),
  add constraint friendships_addressee_shares_check check (addressee_shares <@ array['route', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'effort', 'shoe']);

create or replace function private.shared_run(r public.runs, shares text[]) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'owner', r.user_id, 'date', r.date, 'startedAt', r.started_at,
      'distanceKm', private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km)),
      'timeSec', private.edited(r.edits, 'timeSec', to_jsonb(r.time_sec)))
    || case when 'route' = any(shares) then jsonb_build_object('route', private.route_line(r.user_id, r.id), 'indoor', r.indoor) else '{}' end
    || case when 'type' = any(shares) then jsonb_build_object(
         'name', private.edited(r.edits, 'name', to_jsonb(r.name)),
         'typeName', (select t.name from public.run_types t where t.id = r.type_id and t.user_id = r.user_id),
         'typeHue', (select t.hue from public.run_types t where t.id = r.type_id and t.user_id = r.user_id),
         'subType', r.sub_type,
         'segments', private.shared_steps(r.segments, 'hr' = any(shares))) else '{}' end
    || case when 'splits' = any(shares) then jsonb_build_object(
         'splits', private.shared_splits(r.splits, 'hr' = any(shares), 'cadence' = any(shares)),
         'splitsMi', private.shared_splits(r.splits_mi, 'hr' = any(shares), 'cadence' = any(shares))) else '{}' end
    || case when 'hr' = any(shares) then jsonb_build_object(
         'avgHr', private.edited(r.edits, 'avgHr', to_jsonb(r.avg_hr)),
         'minHr', private.edited(r.edits, 'minHr', to_jsonb(r.min_hr)),
         'maxHr', private.edited(r.edits, 'maxHr', to_jsonb(r.max_hr)),
         'hrCurve', r.hr_curve,
         'zones', private.zone_seconds(r.hr_hist, (select p.zone_starts from public.profiles p where p.user_id = r.user_id)))
       else '{}' end
    || case when 'elevation' = any(shares) then jsonb_build_object(
         'elevGain', private.edited(r.edits, 'elevGain', to_jsonb(r.elev_gain))) else '{}' end
    || case when 'cadence' = any(shares) then jsonb_build_object('cadence', r.cadence, 'strideM', r.stride_m) else '{}' end
    || case when 'notes' = any(shares) then jsonb_build_object('notes', r.notes) else '{}' end
    || case when 'effort' = any(shares) then jsonb_build_object('rpe', r.rpe) else '{}' end
    || case when 'shoe' = any(shares) then jsonb_build_object('shoe', (
         select jsonb_build_object('brand', s.brand, 'model', s.model, 'name', s.name)
         from public.shoes s where s.id = r.shoe_id and s.user_id = r.user_id)) else '{}' end
$$;

create or replace function public.friend_feed(before_at timestamptz default null, before_id uuid default null, max_rows int default 30, who uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.shared_run(x.run, '{}')
    || case when 'type' = any(x.shares) then jsonb_build_object(
         'typeName', (select t.name from public.run_types t where t.id = (x.run).type_id and t.user_id = (x.run).user_id),
         'typeHue', (select t.hue from public.run_types t where t.id = (x.run).type_id and t.user_id = (x.run).user_id)) else '{}' end
    || case when 'route' = any(x.shares) then jsonb_build_object('route', private.route_line((x.run).user_id, x.id), 'indoor', (x.run).indoor) else '{}' end
    || private.kudos_of((x.run).user_id, x.id) order by x.at desc, x.id desc), '[]')
  from (
    select v.run, v.shares, (v.run).started_at as at, (v.run).id as id
    from private.friend_runs v
    where (v.run).started_at is not null
      and (who is null or (v.run).user_id = who)
      and (before_at is null or ((v.run).started_at, (v.run).id) < (before_at, before_id))
    order by (v.run).started_at desc, (v.run).id desc
    limit least(greatest(max_rows, 1), 50)
  ) x
$$;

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
    'cadence', r.cadence, 'stride_m', r.stride_m, 'calories', r.calories, 'source', r.source, 'notes', r.notes, 'rpe', r.rpe, 'indoor', r.indoor,
    'splits', r.splits, 'splits_mi', r.splits_mi, 'segments', r.segments, 'hr_hist', r.hr_hist, 'hr_curve', r.hr_curve,
    'shoe_id', r.shoe_id, 'sub_type', r.sub_type, 'weather', r.weather,
    'needs_type', false, 'bests', r.bests,
    -- only that these two were corrected (their values are above): the measured stretches don't count then (timeForKm)
    'edits', (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.edits) e where e.key in ('distanceKm', 'timeSec')))
$$;

create or replace function public.trainee_data(trainee_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.coaches(auth.uid(), trainee_id) then
    jsonb_build_object(
      'maps', private.sees_routes(auth.uid(), trainee_id),
      'runs',  (select coalesce(jsonb_agg(
                  -- the treadmill takes the map's place, so it follows the same permission
                  private.coached_run(r) - case when (select private.sees_routes(auth.uid(), trainee_id)) then '{}'::text[] else array['indoor'] end
                  order by r.date desc, r.started_at desc nulls last), '[]')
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

commit;
