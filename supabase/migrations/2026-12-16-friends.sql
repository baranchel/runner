-- RA-48 Friends. Run ONCE in the Supabase SQL Editor BEFORE opening the new app code
-- (a profile push with unknown columns is marked failed for good).
-- Then run supabase/tests/friends.sql: it checks the privacy rules and keeps nothing.

begin;

alter table public.profiles
  add column username text unique check (username ~ '^[a-z0-9_]{3,20}$'),    -- null until the user fills in the form
  add column zone_starts jsonb check (jsonb_array_length(zone_starts) = 4);  -- bpm where Z2..Z5 start, worked out by the owner's phone

-- Helpers live in `private`: the app has no access to that schema, only the public functions below use it.
create schema private;

-- One row per pair, whoever asked first. accepted_at null = request waiting.
-- shares = what that side lets the other see; the allowed names are the ones private.shared_run() knows.
create table public.friendships (
  requester        uuid not null references auth.users on delete cascade,
  addressee        uuid not null references auth.users on delete cascade,
  requester_shares text[] not null
    check (requester_shares <@ array['map', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'shoe']),
  addressee_shares text[] not null default '{}'
    check (addressee_shares <@ array['map', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'shoe']),
  accepted_at      timestamptz,
  created_at       timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create unique index friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_addressee on public.friendships (addressee);

create table public.kudos (
  owner      uuid not null,
  run_id     uuid not null,
  giver      uuid not null references auth.users on delete cascade,
  seen       boolean not null default false,       -- the owner has opened it
  created_at timestamptz not null default now(),
  primary key (owner, run_id, giver),
  foreign key (owner, run_id) references public.runs (user_id, id) on delete cascade
);
create index kudos_giver on public.kudos (giver);

-- No policies and no grants: the app reaches both tables only through the functions below.
alter table public.friendships enable row level security;
alter table public.kudos       enable row level security;
revoke all on public.friendships, public.kudos from anon, authenticated;

-- Every run the caller may see, with what its owner shares. The one place that decides "may see".
-- ponytail: the feed sorts all friends' runs per request; add an index on (user_id, started_at) if it gets slow.
create view private.friend_runs as
select r as run, case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end as shares
from public.friendships f
join public.runs r on r.user_id = case when f.requester = auth.uid() then f.addressee else f.requester end
join public.profiles p on p.user_id = r.user_id
where f.accepted_at is not null
  and auth.uid() in (f.requester, f.addressee)
  and r.date >= coalesce(p.runs_from, '-infinity'::date);

create function private.person(who uuid, short boolean default false) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.user_id, 'username', p.username,
    'name', concat_ws(' ', p.first_name, case when short then left(p.last_name, 1) else p.last_name end))
  from public.profiles p where p.user_id = who
$$;

-- The user's corrected value when there is one (a cleared field is an edit to null), else the stored one.
create function private.edited(edits jsonb, field text, stored jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when edits ? field then edits -> field else stored end
$$;

create function private.shared_splits(splits jsonb, hr boolean, cadence boolean) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_agg(
    jsonb_build_object('km', s -> 'km', 'timeSec', s -> 'timeSec', 'avgHr', case when hr then s -> 'avgHr' end)
    || case when cadence then jsonb_build_object('cadence', s -> 'cadence', 'strideM', s -> 'strideM') else '{}' end
    order by n)
  from jsonb_array_elements(case when jsonb_typeof(splits) = 'array' then splits else '[]' end) with ordinality as x(s, n)
$$;

create function private.shared_steps(segments jsonb, hr boolean) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_agg(
    jsonb_build_object('type', s -> 'type', 'label', s -> 'label', 'distanceKm', s -> 'distanceKm', 'timeSec', s -> 'timeSec',
      'avgHr', case when hr then s -> 'avgHr' end)
    || case when s ? 'goal' then jsonb_build_object('goal', s -> 'goal') else '{}' end
    order by n)
  from jsonb_array_elements(case when jsonb_typeof(segments) = 'array' then segments else '[]' end) with ordinality as x(s, n)
$$;

-- Seconds in zones 1..5. Same rule as zoneTimes() in src/utils/zones.ts: a bpm exactly on a start belongs to the upper zone.
create function private.zone_seconds(hist jsonb, starts jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when hist is null or starts is null then null else (
    select jsonb_agg(coalesce((
      select sum(h.value::float8) from jsonb_each_text(hist) h
      where (z = 1 or h.key::float8 >= (starts ->> (z - 2))::float8)
        and (z = 5 or h.key::float8 < (starts ->> (z - 1))::float8)), 0) order by z)
    from generate_series(1, 5) z) end
$$;

-- What a friend gets. Starts from the basics and adds only what is shared, so a new column in `runs` stays private
-- until someone adds it here.
create function private.shared_run(r public.runs, shares text[]) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'owner', r.user_id, 'date', r.date, 'startedAt', r.started_at,
      'distanceKm', private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km)),
      'timeSec', private.edited(r.edits, 'timeSec', to_jsonb(r.time_sec)))
    || case when 'map' = any(shares) then jsonb_build_object('map', true) else '{}' end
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
    || case when 'shoe' = any(shares) then jsonb_build_object('shoe', (
         select jsonb_build_object('brand', s.brand, 'model', s.model, 'name', s.name)
         from public.shoes s where s.id = r.shoe_id and s.user_id = r.user_id)) else '{}' end
$$;

create function private.kudos_of(owner_id uuid, run uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('person', private.person(owner_id), 'kudos', count(*),
    'mine', coalesce(bool_or(k.giver = auth.uid()), false))
  from public.kudos k where k.owner = owner_id and k.run_id = run
$$;

-- What the app calls. Each one checks auth.uid() itself.

-- Exact username. Strangers get "Dana K"; friends, and someone who asked you, their full name.
create function public.find_user(uname text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  who uuid;
  rel text;
begin
  select user_id into who from public.profiles where username = lower(trim(uname));
  if who is null then return null; end if;
  if who = me then rel := 'self';
  else
    select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
    from public.friendships where (requester = me and addressee = who) or (requester = who and addressee = me);
  end if;
  rel := coalesce(rel, 'none');
  return private.person(who, rel in ('none', 'sent')) || jsonb_build_object('relation', rel);
end $$;

-- 'sent', or how the two are already connected ('friend' / 'sent' / 'received').
-- Asking again while it waits replaces what I share: the app may retry after a timeout the server didn't notice.
create function public.send_request(other uuid, shares text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  rel text;
begin
  insert into public.friendships (requester, addressee, requester_shares) values (me, other, shares) on conflict do nothing;
  update public.friendships set requester_shares = shares where requester = me and addressee = other and accepted_at is null;
  select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
  from public.friendships where (requester = me and addressee = other) or (requester = other and addressee = me);
  return rel;
end $$;

-- Only the one who was asked. Approving twice (a retry) keeps the latest shares. false = the request is gone.
create function public.approve_request(other uuid, shares text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.friendships set accepted_at = coalesce(accepted_at, now()), addressee_shares = shares
  where requester = other and addressee = auth.uid();
  return found;
end $$;

-- Decline, cancel and remove.
create function public.remove_friend(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  delete from public.friendships where (requester = me and addressee = other) or (requester = other and addressee = me);
  delete from public.kudos where (owner = me and giver = other) or (owner = other and giver = me);
end $$;

-- Only the caller's own side.
create function public.set_shares(other uuid, shares text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  update public.friendships set
    requester_shares = case when requester = me then shares else requester_shares end,
    addressee_shares = case when addressee = me then shares else addressee_shares end
  where (requester = me and addressee = other) or (requester = other and addressee = me);
  return found;
end $$;

-- Friends and sent requests come with what I share; received ones with what they will share.
create function public.friends_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  with links as (
    select case when f.requester = auth.uid() then f.addressee else f.requester end as who,
      f.accepted_at is not null as friends, f.requester = auth.uid() as asked, f.requester_shares, f.addressee_shares
    from public.friendships f where auth.uid() in (f.requester, f.addressee)
  ), people as (
    select friends, asked, private.person(who, not friends and asked) as person,
      case when friends and not asked then addressee_shares else requester_shares end as shares
    from links
  )
  select jsonb_build_object(
    'friends',  (select coalesce(jsonb_agg(jsonb_build_object('person', person, 'shares', shares) order by person ->> 'name'), '[]') from people where friends),
    'received', (select coalesce(jsonb_agg(jsonb_build_object('person', person, 'shares', shares) order by person ->> 'name'), '[]') from people where not friends and not asked),
    'sent',     (select coalesce(jsonb_agg(jsonb_build_object('person', person, 'shares', shares) order by person ->> 'name'), '[]') from people where not friends and asked),
    'kudos',    (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(k.giver), 'runId', k.run_id, 'createdAt', k.created_at) order by k.created_at desc), '[]')
                 from public.kudos k where k.owner = auth.uid() and not k.seen))
$$;

-- Friends' runs, newest first. Next page: startedAt + id of the last row.
create function public.friend_feed(before_at timestamptz default null, before_id uuid default null, max_rows int default 30) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.shared_run(x.run, '{}') || private.kudos_of((x.run).user_id, x.id) order by x.at desc, x.id desc), '[]')
  from (
    select v.run, (v.run).started_at as at, (v.run).id as id
    from private.friend_runs v
    where (v.run).started_at is not null
      and (before_at is null or ((v.run).started_at, (v.run).id) < (before_at, before_id))
    order by 2 desc, 3 desc
    limit least(greatest(max_rows, 1), 50)
  ) x
$$;

-- One run with everything its owner shares; null = not (or no longer) visible.
create function public.friend_run(owner_id uuid, run uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.shared_run(v.run, v.shares) || private.kudos_of(owner_id, friend_run.run)
  from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = friend_run.run
$$;

-- false = the run isn't visible to the caller.
create function public.set_kudos(owner_id uuid, run uuid, given boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = set_kudos.run) then
    return false;
  end if;
  if given then
    insert into public.kudos (owner, run_id, giver) values (owner_id, set_kudos.run, auth.uid()) on conflict do nothing;
  else
    delete from public.kudos k where k.owner = owner_id and k.run_id = set_kudos.run and k.giver = auth.uid();
  end if;
  return true;
end $$;

-- Who gave kudos on one of the caller's own runs.
create function public.run_kudos(run uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.person(k.giver) order by k.created_at), '[]')
  from public.kudos k where k.owner = auth.uid() and k.run_id = run_kudos.run
$$;

-- until = createdAt of the newest one shown, so kudos that came in since stay new.
create function public.kudos_seen(until timestamptz) returns void
language sql security definer set search_path = '' as $$
  update public.kudos set seen = true where owner = auth.uid() and not seen and created_at <= until
$$;

revoke execute on function
  public.find_user(text), public.send_request(uuid, text[]), public.approve_request(uuid, text[]), public.remove_friend(uuid),
  public.set_shares(uuid, text[]), public.friends_home(), public.friend_feed(timestamptz, uuid, int), public.friend_run(uuid, uuid),
  public.set_kudos(uuid, uuid, boolean), public.run_kudos(uuid), public.kudos_seen(timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.find_user(text), public.send_request(uuid, text[]), public.approve_request(uuid, text[]), public.remove_friend(uuid),
  public.set_shares(uuid, text[]), public.friends_home(), public.friend_feed(timestamptz, uuid, int), public.friend_run(uuid, uuid),
  public.set_kudos(uuid, uuid, boolean), public.run_kudos(uuid), public.kudos_seen(timestamptz)
  to authenticated;

commit;
