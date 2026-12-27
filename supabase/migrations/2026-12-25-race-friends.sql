-- RA-68 Friends in races. Run ONCE in the Supabase SQL Editor BEFORE the new app code.
-- The same text as in supabase/schema.sql. Then run supabase/tests/races.sql and the six other tests.

begin;

-- ─── Friends in races (RA-68) ────────────────────────────────────────────────
-- Check after any change here: supabase/tests/races.sql

-- A friend someone added to a race of theirs. Only these two people know of it.
create table public.race_invites (
  entry      uuid not null references public.my_races on delete cascade,   -- the inviter's own race
  inviter    uuid not null references auth.users on delete cascade,
  friend     uuid not null references auth.users on delete cascade,
  state      text not null default 'open' check (state in ('open', 'in', 'out')),
  joined     uuid references public.my_races on delete set null,           -- the friend's own race, while 'in'
  created_at timestamptz not null default now(),
  primary key (entry, friend),
  check (inviter <> friend)
);
create index race_invites_friend  on public.race_invites (friend);
create index race_invites_inviter on public.race_invites (inviter);
create index race_invites_joined  on public.race_invites (joined);
-- No policies and no grants: the app reaches it only through the functions below.
alter table public.race_invites enable row level security;
revoke all on public.race_invites from anon, authenticated;

-- Adds friends to a race of mine; whoever said no is asked again. People who aren't my friends are left out.
-- 'ok', 'gone' (not my race, removed, or not here yet), 'over' (its day has passed or it is cancelled) or 'full' (more than 20: nobody is added).
create function public.invite_to_race(entry uuid, friends uuid[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me   uuid := auth.uid();
  mine public.my_races;
  who  uuid;
  has  uuid;
begin
  select * into mine from public.my_races m where m.id = invite_to_race.entry and m.user_id = me and not m.deleted for no key update;   -- plain `for update` could make two friends who add each other wait for one another
  if not found then return 'gone'; end if;
  if exists (select 1 from public.races r where r.id = mine.race_id and (r.cancelled or r.date < current_date - 1)) or mine.date < current_date - 1 then return 'over'; end if;
  if (select count(*) from (select i.friend from public.race_invites i where i.entry = mine.id union select unnest(invite_to_race.friends)) x) > 20 then return 'full'; end if;
  for who in select distinct f from unnest(invite_to_race.friends) f order by f loop
    -- locked, so the friendship can't end between this check and the insert
    perform 1 from public.friendships f where f.accepted_at is not null
      and ((f.requester = me and f.addressee = who) or (f.requester = who and f.addressee = me)) for key share;
    continue when not found;
    -- I have this race from them: we already run it together
    continue when exists (select 1 from public.race_invites i where i.joined = mine.id and i.inviter = who);
    has := null;
    if mine.race_id is not null then
      select m.id into has from public.my_races m where m.user_id = who and m.race_id = mine.race_id and not m.deleted order by m.added_at limit 1;
    end if;
    insert into public.race_invites as i (entry, inviter, friend, state, joined)
      values (mine.id, me, who, case when has is null then 'open' else 'in' end, has)
    on conflict on constraint race_invites_pkey do update set state = excluded.state, joined = excluded.joined, created_at = now() where i.state = 'out';
  end loop;
  return 'ok';
end $$;

-- yes: the race becomes the caller's own, signed up for. no: also for others who added them to the same race.
-- Returns what holds now ('in' / 'out'), so a second call changes nothing; 'gone' = no such invitation any more.
create function public.answer_race(entry uuid, yes boolean, distance float8 default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me    uuid := auth.uid();
  theirs public.my_races;
  now_is text;
  own   uuid;
begin
  -- the race first, as in invite_to_race and when it is changed: a change made right now is waited for, and copied
  select m.* into theirs from public.my_races m
  where m.id = answer_race.entry and exists (select 1 from public.race_invites i where i.entry = m.id and i.friend = me) for share;
  if not found then return 'gone'; end if;
  select i.state into now_is from public.race_invites i where i.entry = theirs.id and i.friend = me for update;
  if not found then return 'gone'; end if;
  if now_is <> 'open' then return now_is; end if;

  if not coalesce(yes, false) then
    update public.race_invites i set state = 'out' from public.my_races m
    where i.friend = me and i.state = 'open' and m.id = i.entry and (i.entry = theirs.id or m.race_id = theirs.race_id);
    return 'out';
  end if;

  if theirs.race_id is not null then
    select m.id into own from public.my_races m where m.user_id = me and m.race_id = theirs.race_id and not m.deleted order by m.added_at limit 1;
  end if;
  if own is not null then
    update public.my_races m set status = 'signed', distance_km = coalesce(distance, m.distance_km) where m.id = own;
  else
    own := gen_random_uuid();
    insert into public.my_races (id, user_id, race_id, status, distance_km, name, date, city, start_time, website)
      values (own, me, theirs.race_id, 'signed', distance, theirs.name, theirs.date, theirs.city, theirs.start_time, theirs.website);
  end if;
  update public.race_invites i set state = 'in', joined = own where i.entry = theirs.id and i.friend = me;
  return 'in';
end $$;

-- invites: races friends added me to, not answered yet. people: who runs my races with me, whoever added whom. Never a target time.
create function public.races_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  with people as (
    select i.entry as mine, e.race_id, i.friend as who, case when i.state = 'in' and j.id is null then 'out' else i.state end as state, j.status, j.distance_km
    from public.race_invites i
    join public.my_races e on e.id = i.entry
    left join public.my_races j on j.id = i.joined and i.state = 'in'
    where i.inviter = auth.uid()
    union all
    select i.joined, e.race_id, i.inviter, 'in', e.status, e.distance_km
    from public.race_invites i join public.my_races e on e.id = i.entry
    where i.friend = auth.uid() and i.state = 'in' and i.joined is not null
  )
  select jsonb_build_object(
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('entry', e.id, 'person', private.person(i.inviter), 'raceId', e.race_id,
                  'name', e.name, 'date', e.date, 'city', e.city, 'start', e.start_time, 'km', e.distance_km) order by i.created_at, e.id), '[]')
                from public.race_invites i join public.my_races e on e.id = i.entry where i.friend = auth.uid() and i.state = 'open'),
    'people',  (select coalesce(jsonb_agg(jsonb_build_object('mine', p.mine, 'raceId', p.race_id, 'person', private.person(p.who),
                  'state', p.state, 'status', p.status, 'km', p.distance_km) order by private.person(p.who) ->> 'name', p.who), '[]') from people p))
$$;

-- Keeps invitations and copies right, whichever way a race was changed: by the sync or by the functions above.
create function private.race_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted then
    if tg_op = 'UPDATE' and not old.deleted then
      delete from public.race_invites i where i.entry = new.id;   -- whoever said yes keeps their own race
      update public.race_invites i set state = 'out', joined = null where i.joined = new.id;
    end if;
  elsif tg_op = 'INSERT' then
    if new.race_id is not null then   -- I added the race myself: that answers every invitation to it
      update public.race_invites i set state = 'in', joined = new.id from public.my_races e
      where i.friend = new.user_id and i.state <> 'in' and e.id = i.entry and e.race_id = new.race_id;
    end if;
  elsif pg_trigger_depth() = 1 and new.race_id is null and (new.name, new.date, new.city, new.start_time, new.website) is distinct from (old.name, old.date, old.city, old.start_time, old.website) then
    -- a race by hand: only what its owner changed, so what a friend changed in their copy stays. Depth 1: a copy doesn't pass it on, as the friend's friends may be strangers to the owner. Another day: the run of the old one is not its result.
    update public.my_races m set
      name       = case when new.name is distinct from old.name then new.name else m.name end,
      date       = case when new.date is distinct from old.date then new.date else m.date end,
      city       = case when new.city is distinct from old.city then new.city else m.city end,
      start_time = case when new.start_time is distinct from old.start_time then new.start_time else m.start_time end,
      website    = case when new.website is distinct from old.website then new.website else m.website end,
      run_id     = case when new.date is distinct from old.date then null else m.run_id end,
      no_run     = case when new.date is distinct from old.date then false else m.no_run end
    from public.race_invites i where i.entry = new.id and i.state = 'in' and m.id = i.joined and m.race_id is null and not m.deleted;
  end if;
  return null;
end $$;
create trigger friends after insert or update on public.my_races for each row execute function private.race_changed();

-- A friendship that ends takes its invitations along; each keeps their own race.
create function private.forget_races() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.race_invites i
  where (i.inviter = old.requester and i.friend = old.addressee) or (i.inviter = old.addressee and i.friend = old.requester);
  return null;
end $$;
create trigger races after delete on public.friendships for each row execute function private.forget_races();

revoke execute on function public.invite_to_race(uuid, uuid[]), public.answer_race(uuid, boolean, float8), public.races_home() from public, anon, authenticated;
grant execute on function public.invite_to_race(uuid, uuid[]), public.answer_race(uuid, boolean, float8), public.races_home() to authenticated;

-- A friend added me to a race, or asks again after a no. One sound an hour per friend.
create function private.tell_race() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  what text;
  day  date;
begin
  if new.state = 'out' or (tg_op = 'UPDATE' and not (old.state = 'out' and new.state = 'open')) or not private.wants(new.friend, 'raceInvite') then return null; end if;
  select left(coalesce(r.name, m.name), 80), coalesce(r.date, m.date) into what, day
  from public.my_races m left join public.races r on r.id = m.race_id where m.id = new.entry;
  perform private.tell(new.friend, 'Race with ' || private.name_of(new.inviter), private.name_of(new.inviter) || ' added you to ' || what || ' · ' || to_char(day, 'Mon FMDD'),
    jsonb_build_object('kind', 'race', 'day', day), 'ri-' || new.entry, once => 'ri-' || new.inviter);
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create trigger tell after insert or update on public.race_invites for each row execute function private.tell_race();

commit;
