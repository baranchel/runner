-- RA-66: merged runs. Run once, BEFORE the eas update.
-- All or nothing. Without the two columns the app's merge can't be saved.
begin;
alter table public.runs add column merge jsonb, add column merged_into uuid;

create or replace view private.friend_runs as
select r as run, case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end as shares
from public.friendships f
join public.runs r on r.user_id = case when f.requester = auth.uid() then f.addressee else f.requester end
join public.profiles p on p.user_id = r.user_id
where f.accepted_at is not null
  and auth.uid() in (f.requester, f.addressee)
  and case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end is not null
  and r.merged_into is null
  and r.date >= coalesce(p.runs_from, '-infinity'::date);

create or replace function private.trainee_runs(who uuid) returns setof public.runs
language sql stable set search_path = '' as $$
  select r.* from public.runs r join public.profiles p on p.user_id = r.user_id
  where r.user_id = who and r.merged_into is null and r.date >= coalesce(p.runs_from, '-infinity'::date)
$$;

create or replace function private.sees_run(owner_id uuid, run uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(owner_id = auth.uid() and exists (select 1 from public.runs r where r.user_id = owner_id and r.id = sees_run.run and r.merged_into is null), false)
    or exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = sees_run.run)
    or (private.coaches(auth.uid(), owner_id) and exists (select 1 from private.trainee_runs(owner_id) r where r.id = sees_run.run))
$$;

create or replace function public.friends_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  with links as (
    select case when f.requester = auth.uid() then f.addressee else f.requester end as who,
      f.accepted_at is not null as friends, f.requester = auth.uid() as asked, f.requester_shares, f.addressee_shares,
      case when f.requester = auth.uid() then f.requester_notify else f.addressee_notify end as notify
    from public.friendships f where auth.uid() in (f.requester, f.addressee)
  ), people as (
    select friends, asked, private.person(who, not friends and asked) ->> 'name' as name,
      jsonb_build_object('person', private.person(who, not friends and asked),
        'shares', case when friends and not asked then addressee_shares else requester_shares end,
        'coachesMe', private.coaches(who, auth.uid()), 'coachedByMe', private.coaches(auth.uid(), who), 'notify', notify,
        'lastDay', last.day, 'lastLabel', last.label) as link
    from links
    left join lateral (
      select (v.run).date as day,
        case when 'type' = any(v.shares) then (select t.name from public.run_types t where t.id = (v.run).type_id and t.user_id = who) end as label
      from private.friend_runs v where (v.run).user_id = who
      order by (v.run).date desc, (v.run).started_at desc nulls last limit 1
    ) last on true
  )
  select jsonb_build_object(
    'friends',  (select coalesce(jsonb_agg(link order by name), '[]') from people where friends),
    'received', (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and not asked),
    'sent',     (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and asked),
    'kudos',    (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(k.giver), 'runId', k.run_id, 'createdAt', k.created_at) order by k.created_at desc), '[]')
                 from public.kudos k where k.owner = auth.uid() and not k.seen
                   and not exists (select 1 from public.runs r where r.user_id = k.owner and r.id = k.run_id and r.merged_into is not null)),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(c.writer), 'runId', c.run_id, 'createdAt', c.created_at) order by c.created_at desc), '[]')
                 from public.comments c where c.owner = auth.uid() and not c.seen
                   and not exists (select 1 from public.runs r where r.user_id = c.owner and r.id = c.run_id and r.merged_into is not null)
                   and not exists (select 1 from public.comment_reports x where x.comment_id = c.id and x.reporter = auth.uid())),
    'askMaps',  exists (select 1 from public.coachings c where c.trainee = auth.uid() and c.accepted_at is not null and not c.maps)
                or (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.maps_ask)
                    and exists (select 1 from links l where (l.friends or l.asked) and case when l.asked then l.requester_shares else l.addressee_shares end is not null)))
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
    'shoe_id', r.shoe_id, 'sub_type', r.sub_type, 'weather', r.weather, 'photo', r.photo,
    'needs_type', false, 'bests', r.bests,
    -- RA-66: only how far and long each part was, and the rest before it: a best time must not cross a rest (timeForKm)
    'merge', case when r.merge is not null then jsonb_build_object('parts', (select jsonb_agg(jsonb_build_object('km', p -> 'km', 'sec', p -> 'sec', 'rest', p -> 'rest') order by n)
      from jsonb_array_elements(r.merge -> 'parts') with ordinality x(p, n))) end,
    -- only that these two were corrected (their values are above): the measured stretches don't count then (timeForKm)
    'edits', (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.edits) e where e.key in ('distanceKm', 'timeSec')))
$$;

-- RA-66: merging and undoing. The phone sends one update (runs.merge), and the parts follow here in the same transaction, so a run can't be lost or count twice.
-- Refused when another phone merged one of these runs meanwhile: that phone then takes the runs as they are here.
create function private.merge_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was uuid[] := array(select (x.p ->> 'id')::uuid from jsonb_array_elements(old.merge -> 'parts') with ordinality x(p, n) where x.n > 1);
  now uuid[] := array(select (x.p ->> 'id')::uuid from jsonb_array_elements(new.merge -> 'parts') with ordinality x(p, n) where x.n > 1);
begin
  if new.merge is not null then
    perform 1 from public.runs r where r.user_id = new.user_id and r.id = any(now) order by r.id for update;
    if old.merge is not null or new.merged_into is not null or cardinality(now) = 0 or new.id = any(now)
      or (select count(*) from public.runs r where r.user_id = new.user_id and r.id = any(now) and r.merge is null and r.merged_into is null) <> cardinality(now)
    then raise exception 'merge: one of these runs is merged already'; end if;
    update public.runs r set merged_into = new.id where r.user_id = new.user_id and r.id = any(now);
  else
    update public.runs r set merged_into = null where r.user_id = new.user_id and r.id = any(was) and r.merged_into = new.id;
  end if;
  return null;
end $$;
create trigger merge_changed after update of merge on public.runs for each row
  when (old.merge is distinct from new.merge) execute function private.merge_changed();

-- A label set on another phone after the merge was undone: the steps of the whole merged run don't belong to this one.
create function private.merged_steps() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.segments := old.segments;
  return new;
end $$;
create trigger merged_steps before update of segments on public.runs for each row
  when (new.merge is null and old.merge is null and jsonb_path_exists(new.segments, '$[*].part')) execute function private.merged_steps();

-- RA-66: a run that was merged or undone has another route, and a part of one needs none: the phone sends what is missing (routes_missing).
create function private.merged_route() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_routes(new.user_id);
  delete from public.routes x where x.user_id = new.user_id and x.run_id = new.id;
  return null;
end $$;
create trigger merged_route after update on public.runs for each row
  when (old.merge is distinct from new.merge or old.merged_into is distinct from new.merged_into)
  execute function private.merged_route();

commit;
