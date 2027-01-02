-- RA-34 cloud schema. Run once in Supabase → SQL Editor → New query → paste → Run.
-- Every table: rows belong to auth.users (deleted with the account), RLS = own rows only,
-- updated_at stamped by the server (sync pulls by it, so the phone clock never matters).

-- ─── Tables ──────────────────────────────────────────────────────────────────

create table public.profiles (
  user_id       uuid primary key default auth.uid() references auth.users on delete cascade,
  maps_ask      boolean not null default false,              -- friends' maps: asks once which friends see maps (only set by that migration)
  unit          text check (unit in ('km', 'mi')),           -- RA-6: null = phone region default
  temp_unit     text check (temp_unit in ('c', 'f')),
  weight_unit   text check (weight_unit in ('kg', 'lb')),
  height_unit   text check (height_unit in ('cm', 'ftin')),
  week_start    smallint check (week_start in (0, 1)),       -- 0 = Sunday, 1 = Monday
  first_name    text,                                   -- RA-11: required by the form, not the DB
  last_name     text,
  dob           date,
  sex           text check (sex in ('female', 'male', 'undisclosed')),  -- undisclosed = "Prefer not to say"
  height_cm     double precision,
  weight_kg     double precision,
  resting_hr    double precision,
  vo2max        double precision,
  hr_max        double precision,                       -- user's value, or highest HR from runs
  hr_max_manual boolean not null default false,         -- true = user typed it; auto-updates stop
  zone_method   text check (zone_method in ('hrmax', 'hrr', 'lthr', 'manual')),  -- RA-9; null = not chosen yet
  lthr          double precision,                       -- lactate threshold HR (LTHR method)
  zone_bounds   jsonb,                                  -- Manual: 4 bpm where Z2..Z5 start
  insights_layout jsonb,                                  -- RA-29: { hidden: [...], order: [...] }; null = defaults
  badges_seen   jsonb,                                  -- RA-37: { "d5": 1471, "w3": 1 } badge values already celebrated; null = never checked
  runs_from     date,                                   -- runs before this day aren't imported or shown; null = all
  username      text unique check (username ~ '^[a-z0-9_]{3,20}$'),    -- RA-48: required by the form, not the DB
  zone_starts   jsonb check (jsonb_array_length(zone_starts) = 4),     -- RA-48: bpm where Z2..Z5 start, worked out by the owner's phone
  notify        jsonb,                                  -- RA-59: which messages the user wants, only what differs from the default (src/notify/notify.ts)
  photo         text constraint profiles_photo_own check (photo ~ ('^' || user_id::text || '/[a-z0-9-]+\.jpg$')),  -- RA-71: file in the avatars bucket; null = initials
  updated_at    timestamptz not null default now()
);

create table public.shoes (
  id             uuid primary key,                 -- made on the phone (Crypto.randomUUID)
  user_id        uuid not null default auth.uid() references auth.users on delete cascade,
  brand          text not null,
  model          text not null,
  name           text,
  color          text,
  in_use_from    date not null,
  limit_km       double precision not null,
  extra_km       double precision not null default 0,
  retired        boolean not null default false,
  alert_level    int not null default 0,
  card_dismissed int not null default 0,
  updated_at     timestamptz not null default now()
);

create table public.run_types (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null,
  hue        int  not null,
  deleted    boolean not null default false,
  default_shoe_id uuid,                              -- RA-8: shoe new runs of this type get (FK below)
  updated_at timestamptz not null default now()
);

create table public.runs (
  id             uuid not null,                  -- = HealthKit workout UUID for Apple Health runs
  user_id        uuid not null default auth.uid() references auth.users on delete cascade,
  healthkit_uuid text,
  type_id        uuid references public.run_types on delete set null,  -- null = unclassified
  name           text not null,
  date           date not null,
  started_at     timestamptz,                    -- full start time (RA-3); null for older rows
  distance_km    double precision not null,
  time_sec       double precision not null,
  avg_hr         double precision,
  max_hr         double precision,
  min_hr         double precision,
  elev_gain      double precision,
  cadence        double precision,
  stride_m       double precision,
  calories       double precision,               -- active kcal from HealthKit (RA-3)
  source         text not null,
  notes          text,
  splits         jsonb not null,
  splits_mi      jsonb,                            -- RA-6: Apple's mile splits
  bests          jsonb,                            -- RA-37: fastest seconds per badge distance, { "5": 1471 }; null = not measured
  segments       jsonb,
  hr_hist        jsonb,                          -- seconds at each bpm; zones computed from it (RA-9)
  hr_curve       jsonb,                          -- HR chart: [min, max] bpm per 1/80 of active time
  needs_type     boolean not null default false, -- RA-39: new run waiting for the user's type answer
  shoe_id        uuid,             -- RA-8: shoe worn; null = none
  sub_type       jsonb,            -- RA-42: run structure (blocks of steps); null = not set (detected on screen). Effort 'work' = plain (2026-12-09)
  rpe            smallint check (rpe between 1 and 10),  -- RA-79: how hard it felt, set by the user; null = not rated
  indoor         boolean,          -- RA-77: Apple Health's indoor flag; null = unknown
  weather        jsonb,
  photo          text            -- RA-70: path in the private bucket run-photos; null = none
    constraint runs_photo_own check (photo ~ ('^' || user_id::text || '/' || id::text || '_[a-z0-9-]+\.jpg$')),
  merge          jsonb,            -- RA-66: made from several runs: the parts, and this run's own values from before; null = a normal run
  merged_into    uuid,             -- RA-66: part of that run: hidden everywhere, never deleted
  edits          jsonb not null default '{}',    -- manual edits on top of HealthKit values
  updated_at     timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, healthkit_uuid)
);
alter table public.run_types add foreign key (default_shoe_id) references public.shoes on delete set null;
alter table public.runs      add foreign key (shoe_id)         references public.shoes on delete set null;
create index runs_user_updated on public.runs (user_id, updated_at);
create index run_types_user_updated on public.run_types (user_id, updated_at);
create index shoes_user_updated on public.shoes (user_id, updated_at);

grant select, insert, update, delete on public.profiles, public.run_types, public.runs, public.shoes to authenticated;

-- ─── Row Level Security: each user sees and changes only their own rows ─────

alter table public.profiles  enable row level security;
alter table public.run_types enable row level security;
alter table public.runs      enable row level security;
alter table public.shoes     enable row level security;

create policy "own rows" on public.profiles  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.run_types for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.runs      for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.shoes     for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ─── updated_at: always the server clock ────────────────────────────────────

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger touch before insert or update on public.profiles  for each row execute function public.touch_updated_at();
create trigger touch before insert or update on public.run_types for each row execute function public.touch_updated_at();
create trigger touch before insert or update on public.runs      for each row execute function public.touch_updated_at();
create trigger touch before insert or update on public.shoes     for each row execute function public.touch_updated_at();

-- ─── New account: profile + 7 default run types ─────────────────────────────

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.run_types (user_id, name, hue) values
    (new.id, 'Race', 20), (new.id, 'Tempo', 70), (new.id, 'Hills', 120), (new.id, 'Easy', 170),
    (new.id, 'Long', 220), (new.id, 'Fartlek', 270), (new.id, 'Interval', 320);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Backfill accounts that existed before this script ──────────────────────

insert into public.profiles (user_id) select id from auth.users on conflict do nothing;

insert into public.run_types (user_id, name, hue)
select u.id, t.name, t.hue
from auth.users u
cross join (values ('Race', 20), ('Tempo', 70), ('Hills', 120), ('Easy', 170),
                   ('Long', 220), ('Fartlek', 270), ('Interval', 320)) as t(name, hue)
where not exists (select 1 from public.run_types r where r.user_id = u.id);
  
-- ─── Shoe catalogue (RA-8) ──────────────────────────────────────────────────
-- Rows: supabase/migrations/2026-11-24-shoe-catalogue.sql (generated by scripts/gen-shoe-catalogue.mjs).

-- Catalogue: shared, read-only for the app (written only here / in the SQL Editor).
create table public.shoe_brands (
  id   serial primary key,
  name text not null unique,
  sort int  not null
);
create table public.shoe_models (
  id             serial primary key,
  brand_id       int  not null references public.shoe_brands on delete cascade,
  name           text not null,
  recommended_km int  not null,
  unique (brand_id, name)
);
grant select on public.shoe_brands, public.shoe_models to authenticated;
alter table public.shoe_brands enable row level security;
alter table public.shoe_models enable row level security;
create policy "read" on public.shoe_brands for select to authenticated using (true);
create policy "read" on public.shoe_models for select to authenticated using (true);

-- Brand logos: public bucket, file = brand name lowercased, non-letters → '-' (nike.png, new-balance.png).
insert into storage.buckets (id, name, public) values ('brand-logos', 'brand-logos', true)
  on conflict (id) do nothing;

-- ─── Profile photos (RA-71) ─────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', true, 1048576, array['image/jpeg'])
  on conflict (id) do nothing;
-- Reading by address needs no rule (public bucket). Adding, listing and deleting: own folder only.
create policy "avatars own add" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name ~ ('^' || auth.uid()::text || '/[a-z0-9-]+\.jpg$'));
create policy "avatars own list" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─── Personal targets (RA-23) ───────────────────────────────────────────────
-- Progress and medals are computed in the app from the runs, never stored.

create table public.targets (
  id            uuid primary key,                 -- made on the phone (Crypto.randomUUID)
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  kind          text not null check (kind in ('km', 'runs', 'run')),   -- total km / number of runs per period; one run
  period        text check (period in ('week', 'month', 'year')),      -- null for 'run'
  repeats       boolean not null default false,
  goal_km       double precision,
  goal_runs     int,
  goal_sec      int,
  starts_on     date not null,                    -- day it was made
  due_on        date,                             -- 'run' only: last day that counts
  ended_on      date,                             -- day it was stopped
  position      double precision not null default 0,   -- lowest = main target
  celebrated_on date,                             -- date of the last reaching run already celebrated
  deleted       boolean not null default false,   -- a flag, so other phones learn about it
  set_by        uuid references auth.users on delete set null,   -- RA-54: the coach who set it; null = the user. Written only by the coach functions
  notice        text check (notice in ('new', 'changed')),       -- RA-54: a coach's change the user hasn't seen yet
  updated_at    timestamptz not null default now(),
  check ((kind = 'run') = (period is null))
);
create index targets_user_updated on public.targets (user_id, updated_at);
create index targets_set_by on public.targets (set_by) where set_by is not null;
grant select, insert, update, delete on public.targets to authenticated;
alter table public.targets enable row level security;
create policy "own rows" on public.targets for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger touch before insert or update on public.targets for each row execute function public.touch_updated_at();

-- ─── Races (RA-67, RA-68) ───────────────────────────────────────────────────
-- Rows of `races`: supabase/migrations/2026-12-25-races-data.sql (generated by scripts/gen-races.mjs from supabase/race-data/races.json).
-- Check after any change here: supabase/tests/races.sql

-- The shared list, read-only for the app. One row per edition. Never delete a row: set cancelled.
create table public.races (
  id           text primary key check (id ~ '^[a-z0-9-]{3,80}$'),   -- "tel-aviv-marathon-2027"
  name         text not null,
  date         date not null,
  confirmed    boolean not null default true,       -- false = "Date not confirmed yet"
  city         text,
  code         text not null check (code ~ '^[A-Z]{2,3}$'),
  country      text not null check (country ~ '^[A-Z]{2}$'),
  country_name text not null,
  tz           text not null,                       -- "Asia/Jerusalem"
  surface      text check (surface in ('road', 'trail')),
  distances    jsonb not null default '[]',         -- [{"km": 42.195, "start": "06:00" or null}], the race's own time; "date" when it isn't run on the race's day
  website      text,
  photo        text,                                -- file in the bucket race-cities
  photo_credit text,
  cancelled    boolean not null default false,
  updated_at   timestamptz not null default now()
);
create index races_updated on public.races (updated_at);
grant select on public.races to authenticated;
revoke insert, update, delete on public.races from anon, authenticated;
alter table public.races enable row level security;
create policy "read" on public.races for select to authenticated using (true);
create trigger touch before insert or update on public.races for each row execute function public.touch_updated_at();

-- What a user chose or added by hand. The same race twice (two phones offline) is allowed: the app shows the one added first.
create table public.my_races (
  id          uuid primary key,                     -- made on the phone (Crypto.randomUUID)
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  race_id     text references public.races,         -- null = added by hand
  status      text not null check (status in ('interested', 'signed')),
  distance_km double precision check (distance_km > 0),
  target_sec  int check (target_sec > 0),
  run_id      uuid,                                 -- the result. No foreign key: a run that is gone shows as no result
  no_run      boolean not null default false,       -- "Not this one"
  name        text check (length(name) <= 80),      -- name … website: by hand only
  date        date,
  city        text check (length(city) <= 80),
  start_time  text check (start_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  website     text check (website ~* '^https?://' and length(website) <= 300),
  added_at    timestamptz not null default now(),
  deleted     boolean not null default false,       -- a flag, so other phones learn about it
  updated_at  timestamptz not null default now(),
  check (race_id is not null or (name is not null and date is not null))
);
create index my_races_user_updated on public.my_races (user_id, updated_at);
grant select, insert, update, delete on public.my_races to authenticated;
alter table public.my_races enable row level security;
create policy "own rows" on public.my_races for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger touch before insert or update on public.my_races for each row execute function public.touch_updated_at();

-- City pictures: public bucket, file = races.photo.
insert into storage.buckets (id, name, public) values ('race-cities', 'race-cities', true)
  on conflict (id) do nothing;

-- ─── Friends (RA-48) ─────────────────────────────────────────────────────────
-- Check after any change here: supabase/tests/friends.sql

-- Helpers live in `private`: the app has no access to that schema, only the public functions below use it.
create schema private;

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

-- One row per pair, whoever asked first. accepted_at null = request waiting.
-- shares = what that side lets the other see (null = not chosen: nothing; always so for a trainee towards their coach); the allowed names are the ones private.shared_run() knows.
create table public.friendships (
  requester        uuid not null references auth.users on delete cascade,
  addressee        uuid not null references auth.users on delete cascade,
  requester_shares text[]
    check (requester_shares <@ array['route', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'effort', 'shoe', 'photo']),
  addressee_shares text[] default '{}'
    check (addressee_shares <@ array['route', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'effort', 'shoe', 'photo']),
  accepted_at      timestamptz,
  requester_notify boolean,                          -- RA-59: that side hears about the other's runs; null = as in their settings
  addressee_notify boolean,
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

-- RA-52. Everyone who sees a run reads its comments. id comes from the phone, so sending again after a timeout adds nothing.
create table public.comments (
  id         uuid primary key,
  owner      uuid not null,
  run_id     uuid not null,
  writer     uuid not null references auth.users on delete cascade,
  body       text not null check (char_length(body) between 1 and 500 and body ~ '\S'),
  seen       boolean not null default false,       -- the owner has opened it
  created_at timestamptz not null default clock_timestamp(),
  foreign key (owner, run_id) references public.runs (user_id, id) on delete cascade
);
create index comments_run on public.comments (owner, run_id, created_at);
create index comments_writer on public.comments (writer, created_at);

-- A report keeps its own copy, so it survives the comment. Read by hand in the dashboard for now.
create table public.comment_reports (
  comment_id uuid not null,
  reporter   uuid not null references auth.users on delete cascade,
  writer     uuid not null references auth.users on delete cascade,
  owner      uuid not null,
  run_id     uuid not null,
  body       text not null,
  created_at timestamptz not null default now(),
  primary key (comment_id, reporter)
);

-- No policies and no grants: the app reaches both tables only through the functions below.
alter table public.friendships enable row level security;
alter table public.kudos       enable row level security;
revoke all on public.friendships, public.kudos from anon, authenticated;
alter table public.comments        enable row level security;
alter table public.comment_reports enable row level security;
revoke all on public.comments, public.comment_reports from anon, authenticated;

-- How many the caller sees: not those they reported.
create function private.comment_count(owner_id uuid, run uuid) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.comments c where c.owner = owner_id and c.run_id = comment_count.run
    and not exists (select 1 from public.comment_reports x where x.comment_id = c.id and x.reporter = auth.uid())
$$;

-- One row per coach and trainee. accepted_at null = the request waits for the trainee.
-- The coach shares nothing; the trainee shares every run (private.coached_run).
create table public.coachings (
  coach       uuid not null references auth.users on delete cascade,
  trainee     uuid not null references auth.users on delete cascade,
  accepted_at timestamptz,
  maps        boolean not null default false,   -- the trainee was told that this coach sees maps
  notify      boolean,                          -- RA-59: the coach hears about each run; null = as in their settings
  created_at  timestamptz not null default now(),
  primary key (coach, trainee),
  check (coach <> trainee)
);
create index coachings_trainee on public.coachings (trainee);

-- No policies and no grants: the app reaches it only through the functions below.
alter table public.coachings enable row level security;
revoke all on public.coachings from anon, authenticated;

-- c coaches t (accepted)
create function private.coaches(c uuid, t uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.coachings x where x.coach = c and x.trainee = t and x.accepted_at is not null)
$$;

-- Kudos and comments between two people go when their last accepted link does.
create function private.forget_kudos(a uuid, b uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if private.coaches(a, b) or private.coaches(b, a)
    or exists (select 1 from public.friendships f where f.accepted_at is not null
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))) then return; end if;
  delete from public.kudos where (owner = a and giver = b) or (owner = b and giver = a);
  delete from public.comments where (owner = a and writer = b) or (owner = b and writer = a);
end $$;

-- Every run the caller may see as a friend, with what its owner shares (null = not chosen yet: nothing). The one place that decides "may see".
-- It also keeps a trainee out of their coach's feed, as a trainee's side is always null.
-- ponytail: the feed sorts all friends' runs per request; add an index on (user_id, started_at) if it gets slow.
create view private.friend_runs as
select r as run, case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end as shares
from public.friendships f
join public.runs r on r.user_id = case when f.requester = auth.uid() then f.addressee else f.requester end
join public.profiles p on p.user_id = r.user_id
where f.accepted_at is not null
  and auth.uid() in (f.requester, f.addressee)
  and case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end is not null
  and r.merged_into is null
  and r.date >= coalesce(p.runs_from, '-infinity'::date);

-- Routes of runs, only while someone may see them (private.route_need). The phone keeps its own copy.
create table public.routes (
  user_id   uuid not null,
  run_id    uuid not null,
  line      jsonb check (jsonb_typeof(line) = 'array' and octet_length(line::text) <= 100000),     -- [[x, y], …]; null = the run has no route
  track     jsonb check (jsonb_typeof(track) = 'object' and octet_length(track::text) <= 300000),  -- with times, for coaches only
  full_sent boolean not null default false,   -- nothing left to send: the track is here, or the run has no route
  primary key (user_id, run_id),
  foreign key (user_id, run_id) references public.runs (user_id, id) on delete cascade
);
-- No policies and no grants: the app reaches it only through the functions below.
alter table public.routes enable row level security;
revoke all on public.routes from anon, authenticated;

-- What others may see of this person's routes: 'track' (line and times, a coach), 'line' (a friend) or 'none'.
create function private.route_need(who uuid) returns text
language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.coachings c where c.trainee = who and c.accepted_at is not null and c.maps) then 'track'
    when exists (select 1 from public.friendships f where f.accepted_at is not null
      and ((f.requester = who and 'route' = any(f.requester_shares)) or (f.addressee = who and 'route' = any(f.addressee_shares)))) then 'line'
    else 'none' end
$$;

-- c coaches t, and t was told that a coach sees maps
create function private.sees_routes(c uuid, t uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.coachings x where x.coach = c and x.trainee = t and x.accepted_at is not null and x.maps)
$$;

-- One change at a time per person's routes: an upload and the end of a link must not pass each other.
create function private.lock_routes(who uuid) returns void
language sql set search_path = '' as $$ select pg_advisory_xact_lock(hashtextextended('routes' || who::text, 0)) $$;

-- Removes what nobody may see any more. What is needed is read after the lock, or it could be out of date.
create function private.tidy_routes(who uuid) returns void
language plpgsql set search_path = '' as $$
declare need text;
begin
  perform private.lock_routes(who);
  need := private.route_need(who);
  if need = 'none' then delete from public.routes where user_id = who;
  elsif need = 'line' then update public.routes set track = null, full_sent = false where user_id = who and full_sent and line is not null;
  end if;
end $$;

-- After a link ends or someone shares less, whichever function (or account deletion) did it. Always in the same order, so two can't wait for each other.
create function private.link_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was jsonb := to_jsonb(old);
  now jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) end;
  who uuid;
begin
  for who in
    select (was ->> side)::uuid from unnest(array['trainee', 'requester', 'addressee']) side
    where was ? side and (now is null or was -> (side || '_shares') is distinct from now -> (side || '_shares'))
    order by 1
  loop perform private.tidy_routes(who); end loop;
  return null;
end $$;
create trigger tidy after update or delete on public.friendships for each row execute function private.link_changed();
create trigger tidy after delete on public.coachings for each row execute function private.link_changed();

create function private.route_line(owner_id uuid, run uuid) returns jsonb
language sql stable set search_path = '' as $$
  select x.line from public.routes x where x.user_id = owner_id and x.run_id = route_line.run
$$;

create function private.person(who uuid, short boolean default false) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.user_id, 'username', p.username, 'photo', p.photo,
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
    || case when 'photo' = any(shares) then jsonb_build_object('photo', r.photo) else '{}' end
    || case when 'shoe' = any(shares) then jsonb_build_object('shoe', (
         select jsonb_build_object('brand', s.brand, 'model', s.model, 'name', s.name)
         from public.shoes s where s.id = r.shoe_id and s.user_id = r.user_id)) else '{}' end
$$;

create function private.kudos_of(owner_id uuid, run uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('person', private.person(owner_id), 'kudos', count(*),
    'mine', coalesce(bool_or(k.giver = auth.uid()), false), 'comments', private.comment_count(owner_id, kudos_of.run))
  from public.kudos k where k.owner = owner_id and k.run_id = run
$$;

-- What the app calls. Each one checks auth.uid() itself.

-- Exact username. Strangers get "Dana K"; friends, a coach or trainee, and someone who asked you, their full name.
-- coaching = whether I coach them: 'none' / 'sent' (waiting) / 'coach'. coachesMe = they coach me.
create function public.find_user(uname text) returns jsonb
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
    || jsonb_build_object('relation', rel, 'coaching', coalesce(coaching, 'none'), 'coachesMe', private.coaches(who, me));
end $$;

-- RA-76: people whose username has these letters, those that start with them first, 20 at most. Each one exactly as find_user() shows them:
-- a stranger is photo, username and "Dana K", never anything about runs. Two letters or more; not myself.
create function public.search_users(part text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  q  text := lower(trim(part));
begin
  if me is null or q is null or q !~ '^[a-z0-9_]{2,20}$' then return '[]'; end if;
  return coalesce((
    select jsonb_agg(public.find_user(x.username) order by x.starts desc, x.username)
    from (
      select p.username, position(q in p.username) = 1 as starts
      from public.profiles p
      where position(q in p.username) > 0 and p.user_id <> me   -- position, not like: _ is a letter here
      order by starts desc, p.username
      limit 20
    ) x), '[]');
end $$;

-- 'sent', or how the two are already connected ('friend' / 'sent' / 'received').
-- Asking again while it waits replaces what I share: the app may retry after a timeout the server didn't notice.
-- A trainee never chooses for their coach: null, whatever the phone sent.
create function public.send_request(other uuid, shares text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  rel text;
begin
  shares := array_remove(shares, 'map');  -- an app from before friends' maps
  if private.coaches(other, me) then shares := null; end if;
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
  shares := array_remove(shares, 'map');
  if private.coaches(other, auth.uid()) then shares := null; end if;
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
  perform private.forget_kudos(me, other);
end $$;

-- Only the caller's own side. false = not linked, or nothing chosen.
create function public.set_shares(other uuid, shares text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  shares := array_remove(shares, 'map');
  if private.coaches(other, me) then shares := null;
  elsif shares is null then return false; end if;
  update public.friendships set
    requester_shares = case when requester = me then shares else requester_shares end,
    addressee_shares = case when addressee = me then shares else addressee_shares end
  where (requester = me and addressee = other) or (requester = other and addressee = me);
  return found;
end $$;

-- Friends and sent requests come with what I share; received ones with what they will share. null = not chosen.
-- lastDay / lastLabel: a friend's latest run I may see, and its type when they share it.
create function public.friends_home() returns jsonb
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

-- Friends' runs, newest first; who = only that friend's. Next page: startedAt + id of the last row.
-- The basics, plus the run type when its owner shares it.
create function public.friend_feed(before_at timestamptz default null, before_id uuid default null, max_rows int default 30, who uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.shared_run(x.run, '{}')
    || case when 'type' = any(x.shares) then jsonb_build_object(
         'typeName', (select t.name from public.run_types t where t.id = (x.run).type_id and t.user_id = (x.run).user_id),
         'typeHue', (select t.hue from public.run_types t where t.id = (x.run).type_id and t.user_id = (x.run).user_id)) else '{}' end
    || case when 'route' = any(x.shares) then jsonb_build_object('route', private.route_line((x.run).user_id, x.id), 'indoor', (x.run).indoor) else '{}' end
    || case when 'photo' = any(x.shares) then jsonb_build_object('photo', (x.run).photo) else '{}' end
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

-- One run with everything its owner shares; null = not (or no longer) visible.
create function public.friend_run(owner_id uuid, run uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.shared_run(v.run, v.shares) || private.kudos_of(owner_id, friend_run.run)
  from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = friend_run.run
$$;

-- For a run seen as a friend or as a coach. false = the run isn't visible to the caller.
create function public.set_kudos(owner_id uuid, run uuid, given boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if owner_id = auth.uid() or not private.sees_run(owner_id, set_kudos.run) then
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
  public.find_user(text), public.search_users(text), public.send_request(uuid, text[]), public.approve_request(uuid, text[]), public.remove_friend(uuid),
  public.set_shares(uuid, text[]), public.friends_home(), public.friend_feed(timestamptz, uuid, int, uuid), public.friend_run(uuid, uuid),
  public.set_kudos(uuid, uuid, boolean), public.run_kudos(uuid), public.kudos_seen(timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.find_user(text), public.search_users(text), public.send_request(uuid, text[]), public.approve_request(uuid, text[]), public.remove_friend(uuid),
  public.set_shares(uuid, text[]), public.friends_home(), public.friend_feed(timestamptz, uuid, int, uuid), public.friend_run(uuid, uuid),
  public.set_kudos(uuid, uuid, boolean), public.run_kudos(uuid), public.kudos_seen(timestamptz)
  to authenticated;

-- ─── Coach (RA-49) ───────────────────────────────────────────────────────────
-- Check after any change here: supabase/tests/coach.sql (and supabase/tests/friends.sql)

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

-- The trainee's runs a coach may see: from their start date on.
create function private.trainee_runs(who uuid) returns setof public.runs
language sql stable set search_path = '' as $$
  select r.* from public.runs r join public.profiles p on p.user_id = r.user_id
  where r.user_id = who and r.merged_into is null and r.date >= coalesce(p.runs_from, '-infinity'::date)
$$;

-- ─── Comments (RA-52) ────────────────────────────────────────────────────────

-- The one rule for kudos and comments: my own run, a friend's I may see, or a trainee's.
create function private.sees_run(owner_id uuid, run uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(owner_id = auth.uid() and exists (select 1 from public.runs r where r.user_id = owner_id and r.id = sees_run.run and r.merged_into is null), false)
    or exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = sees_run.run)
    or (private.coaches(auth.uid(), owner_id) and exists (select 1 from private.trainee_runs(owner_id) r where r.id = sees_run.run))
$$;

-- owner_id null = the caller, here and below. The newest 200, oldest first. null = not (or no longer) visible.
-- A writer is shown as in the people search: short name, username, photo.
create function public.run_comments(owner_id uuid, run uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', private.person(r.user_id) ->> 'name', 'own', r.user_id = auth.uid(), 'coach', private.coaches(auth.uid(), r.user_id),
    'date', r.date, 'distanceKm', private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km)),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', x.body, 'createdAt', x.created_at, 'mine', x.writer = auth.uid(),
                   'person', private.person(x.writer, true)) order by x.created_at, x.id), '[]')
      from (select c.* from public.comments c where c.owner = r.user_id and c.run_id = r.id
              and not exists (select 1 from public.comment_reports y where y.comment_id = c.id and y.reporter = auth.uid())
            order by c.created_at desc, c.id desc limit 200) x))
  from public.runs r
  where r.user_id = coalesce(owner_id, auth.uid()) and r.id = run_comments.run and private.sees_run(r.user_id, r.id)
$$;

-- 'ok', 'gone' (not visible) or 'limit' (20 in 10 minutes).
-- ponytail: two at the very same moment can pass the limit by one, and deleting frees places; RA-86 brings real limits.
create function public.add_comment(comment uuid, owner_id uuid, run uuid, words text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  whose uuid := coalesce(owner_id, me);
begin
  if me is null or not private.sees_run(whose, add_comment.run) then return 'gone'; end if;
  if exists (select 1 from public.comments c where c.id = comment and c.writer = me) then return 'ok'; end if;
  if (select count(*) from public.comments c where c.writer = me and c.created_at > clock_timestamp() - interval '10 minutes') >= 20 then return 'limit'; end if;
  insert into public.comments (id, owner, run_id, writer, body, seen)
    values (comment, whose, add_comment.run, me, btrim(words, E' \n\r\t'), whose = me) on conflict do nothing;
  return 'ok';
end $$;

-- The writer, or the owner of the run. true = it is gone.
create function public.delete_comment(comment uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.comments c where c.id = comment and auth.uid() in (c.writer, c.owner);
  return not exists (select 1 from public.comments c where c.id = comment);
end $$;

-- From then on the caller doesn't see it. true = reported, now or before.
create function public.report_comment(comment uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_reports (comment_id, reporter, writer, owner, run_id, body)
    select c.id, auth.uid(), c.writer, c.owner, c.run_id, c.body from public.comments c
    where c.id = comment and c.writer <> auth.uid() and private.sees_run(c.owner, c.run_id)
    on conflict do nothing;
  return exists (select 1 from public.comment_reports x where x.comment_id = comment and x.reporter = auth.uid());
end $$;

-- until = createdAt of the newest one shown; only_run null = on all my runs.
create function public.comments_seen(until timestamptz, only_run uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.comments set seen = true where owner = auth.uid() and not seen and created_at <= until and (only_run is null or run_id = only_run)
$$;

-- RA-52: how many kudos and comments each of the caller's own runs has, for the numbers in the list of runs. Runs without any are left out.
create function public.my_reactions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'kudos', (select coalesce(jsonb_object_agg(x.run_id, x.n), '{}') from (
      select k.run_id, count(*) as n from public.kudos k where k.owner = auth.uid() group by k.run_id) x),
    'comments', (select coalesce(jsonb_object_agg(x.run_id, x.n), '{}') from (
      select c.run_id, count(*) as n from public.comments c where c.owner = auth.uid()
        and not exists (select 1 from public.comment_reports y where y.comment_id = c.id and y.reporter = auth.uid())
      group by c.run_id) x))
$$;

revoke execute on function public.run_comments(uuid, uuid), public.add_comment(uuid, uuid, uuid, text), public.delete_comment(uuid),
  public.report_comment(uuid), public.comments_seen(timestamptz, uuid), public.my_reactions() from public, anon, authenticated;
grant execute on function public.run_comments(uuid, uuid), public.add_comment(uuid, uuid, uuid, text), public.delete_comment(uuid),
  public.report_comment(uuid), public.comments_seen(timestamptz, uuid), public.my_reactions() to authenticated;

-- ─── Run photos (RA-70) ──────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('run-photos', 'run-photos', false, 2097152, array['image/jpeg'])
  on conflict (id) do nothing;

-- Someone else's photo: a friend whose shares include it, or the coach. The same rules that decide who sees the run.
create function public.can_see_run_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}_[a-z0-9-]+\.jpg$' then
    exists (select 1 from private.friend_runs v
            where (v.run).user_id = split_part(path, '/', 1)::uuid and (v.run).id = split_part(split_part(path, '/', 2), '_', 1)::uuid
              and (v.run).photo = path and 'photo' = any(v.shares))
    or (private.coaches(auth.uid(), split_part(path, '/', 1)::uuid)
        and exists (select 1 from private.trainee_runs(split_part(path, '/', 1)::uuid) r
                    where r.id = split_part(split_part(path, '/', 2), '_', 1)::uuid and r.photo = path))
  else false end
$$;
revoke execute on function public.can_see_run_photo(text) from public, anon;
grant execute on function public.can_see_run_photo(text) to authenticated;

create policy "run photos own add" on storage.objects for insert to authenticated
  with check (bucket_id = 'run-photos' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}_[a-z0-9-]+\.jpg$'));
create policy "run photos read" on storage.objects for select to authenticated
  using (bucket_id = 'run-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_see_run_photo(name)));
create policy "run photos own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'run-photos' and (storage.foldername(name))[1] = auth.uid()::text);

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
-- What they shared with this person as a friend is cleared: the coach sees everything now, and nothing after it ends until they choose again.
create function public.approve_coach(coach_id uuid, maps boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  update public.coachings c set accepted_at = coalesce(c.accepted_at, now()), maps = c.maps or approve_coach.maps where c.coach = coach_id and c.trainee = me;
  if not found then return false; end if;
  update public.friendships set
    requester_shares = case when requester = me then null else requester_shares end,
    addressee_shares = case when addressee = me then null else addressee_shares end
  where (requester = me and addressee = coach_id) or (requester = coach_id and addressee = me);
  return true;
end $$;

-- Decline, cancel and remove, by either of the two.
create function public.remove_coaching(coach_id uuid, trainee_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.coachings where coach = coach_id and trainee = trainee_id and auth.uid() in (coach, trainee);
  if found then perform private.forget_kudos(coach_id, trainee_id); end if;
end $$;

-- My trainees (with this week and the latest run), coach requests I sent, my coaches, coach requests waiting for me.
create function public.coach_home(week_from date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select c.trainee as who, c.accepted_at, c.notify from public.coachings c where c.coach = auth.uid()
  ), theirs as (
    select c.coach as who, c.accepted_at from public.coachings c where c.trainee = auth.uid()
  )
  select jsonb_build_object(
    'trainees', (select coalesce(jsonb_agg(private.person(m.who) || jsonb_build_object('since', m.accepted_at, 'notify', m.notify)
                   || private.trainee_week(m.who, week_from)), '[]') from mine m where m.accepted_at is not null),
    'sent',     (select coalesce(jsonb_agg(private.person(m.who, true)), '[]') from mine m where m.accepted_at is null),
    'coaches',  (select coalesce(jsonb_agg(private.person(t.who) || jsonb_build_object('since', t.accepted_at)), '[]')
                 from theirs t where t.accepted_at is not null),
    'received', (select coalesce(jsonb_agg(private.person(t.who)), '[]') from theirs t where t.accepted_at is null))
$$;

-- Everything a coach sees of one trainee; null = not (or no longer) their coach. kudos: only runs that have some.
create function public.trainee_data(trainee_id uuid) returns jsonb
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
      'comments', (select coalesce(jsonb_object_agg(x.run_id, x.n), '{}')
                   from (select c.run_id, count(*) as n from public.comments c
                         where c.owner = trainee_id and c.run_id in (select r.id from private.trainee_runs(trainee_id) r)
                           and not exists (select 1 from public.comment_reports y where y.comment_id = c.id and y.reporter = auth.uid())
                         group by c.run_id) x),
      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id),
      'weekStart', (select p.week_start from public.profiles p where p.user_id = trainee_id),
      -- only what this coach set; deleted / ended_on = the trainee removed it
      'targets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'period', t.period, 'repeats', t.repeats,
                    'goal_km', t.goal_km, 'goal_runs', t.goal_runs, 'goal_sec', t.goal_sec, 'starts_on', t.starts_on, 'due_on', t.due_on,
                    'ended_on', t.ended_on, 'position', t.position, 'celebrated_on', t.celebrated_on, 'deleted', t.deleted) order by t.position), '[]')
                  from public.targets t where t.user_id = trainee_id and t.set_by = auth.uid()))
  end
$$;

revoke execute on function
  public.send_coach_request(uuid), public.approve_coach(uuid, boolean), public.remove_coaching(uuid, uuid),
  public.coach_home(date), public.trainee_data(uuid)
  from public, anon, authenticated;
grant execute on function
  public.send_coach_request(uuid), public.approve_coach(uuid, boolean), public.remove_coaching(uuid, uuid),
  public.coach_home(date), public.trainee_data(uuid)
  to authenticated;

-- ─── Routes for friends and coaches ─────────────────────────────────────────
-- Check after any change here: supabase/tests/routes.sql

-- For the owner's phone: what to upload ('none' / 'line' / 'track') and for which runs, newest first. Also cleans up.
create function public.routes_missing() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); need text;
begin
  perform private.tidy_routes(me);
  need := private.route_need(me);
  delete from public.routes x where x.user_id = me and not exists (select 1 from private.trainee_runs(me) r where r.id = x.run_id);
  return jsonb_build_object('need', need, 'runs', (
    select coalesce(jsonb_agg(r.id order by r.date desc, r.started_at desc nulls last), '[]') from private.trainee_runs(me) r
    where need <> 'none' and not exists (
      select 1 from public.routes x where x.user_id = me and x.run_id = r.id and (need = 'line' or x.full_sent))));
end $$;

-- rows = [{ run, line, track, full }], at most 20. Only the caller's own runs, and only what someone may see now.
-- Returns what is needed now, so the phone stops when nobody may see routes any more.
create function public.save_routes(rows jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); need text;
begin
  perform private.lock_routes(me);
  need := private.route_need(me);
  if need = 'none' then return need; end if;
  insert into public.routes (user_id, run_id, line, track, full_sent)
  select me, r.id, x.line, case when need = 'track' then x.track end, x.line is null or (need = 'track' and coalesce(x."full", false))
  from (select * from jsonb_to_recordset(rows) as y(run uuid, line jsonb, track jsonb, "full" boolean) limit 20) x
  join private.trainee_runs(me) r on r.id = x.run
  on conflict (user_id, run_id) do update set line = excluded.line, track = excluded.track, full_sent = excluded.full_sent
    where excluded.line is not null or routes.line is null;  -- another phone that doesn't have the route must not remove it
  return need;
end $$;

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

-- The page "Maps of your runs": the Map switch on for these friends and off for the others; these coaches' trainee was told.
create function public.answer_maps(friends uuid[], coaches uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  update public.friendships f set
    requester_shares = case when f.requester = me then array_remove(f.requester_shares, 'route') || case when f.addressee = any(friends) then array['route'] else '{}' end else f.requester_shares end,
    addressee_shares = case when f.addressee = me then array_remove(f.addressee_shares, 'route') || case when f.requester = any(friends) then array['route'] else '{}' end else f.addressee_shares end
  where (f.requester = me and f.requester_shares is not null)
     or (f.addressee = me and f.accepted_at is not null and f.addressee_shares is not null);
  update public.coachings c set maps = true where c.trainee = me and c.coach = any(coaches) and c.accepted_at is not null;
  update public.profiles p set maps_ask = false where p.user_id = me and p.maps_ask;
end $$;

-- { run: line } for up to 30 runs of a trainee who was told. Runs without a route are left out.
create function public.trainee_routes(trainee_id uuid, runs uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(r.id, x.line), '{}')
  from private.trainee_runs(trainee_id) r join public.routes x on x.user_id = r.user_id and x.run_id = r.id
  where r.id = any(runs[1:30]) and x.line is not null and private.sees_routes(auth.uid(), trainee_id)
$$;

create function public.trainee_track(trainee_id uuid, run uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select x.track from private.trainee_runs(trainee_id) r join public.routes x on x.user_id = r.user_id and x.run_id = r.id
  where r.id = trainee_track.run and private.sees_routes(auth.uid(), trainee_id)
$$;

revoke execute on function
  public.routes_missing(), public.save_routes(jsonb), public.answer_maps(uuid[], uuid[]),
  public.trainee_routes(uuid, uuid[]), public.trainee_track(uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.routes_missing(), public.save_routes(jsonb), public.answer_maps(uuid[], uuid[]),
  public.trainee_routes(uuid, uuid[]), public.trainee_track(uuid, uuid)
  to authenticated;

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

-- ─── Notifications (RA-59) ───────────────────────────────────────────────────
-- Messages about people: trigger → private.tell() → Expo → Apple. Messages about own runs come from the phone.
-- Defaults and rules are the same as in src/notify/notify.ts. Check after any change here: supabase/tests/notifications.sql
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- No policies and no grants: the app reaches it only through the functions below.
create table public.devices (
  token   text primary key check (token ~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$'),
  user_id uuid not null references auth.users on delete cascade,
  tz      text not null,                          -- for the night and the daily review
  unit    text not null check (unit in ('km', 'mi')),
  seen_at timestamptz not null default now()
);
create index devices_user on public.devices (user_id);
alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;

-- What was sent lately, so asking and cancelling again and again makes one sound an hour, not one each time.
create table private.told (
  user_id uuid not null references auth.users on delete cascade,
  key     text not null,
  at      timestamptz not null default now(),
  primary key (user_id, key)
);

-- Runs waiting for a coach's daily review.
create table private.review_runs (
  coach   uuid not null,
  trainee uuid not null,
  run_id  uuid not null,
  at      timestamptz not null default now(),
  primary key (coach, run_id),
  foreign key (coach, trainee) references public.coachings (coach, trainee) on delete cascade,
  foreign key (trainee, run_id) references public.runs (user_id, id) on delete cascade
);

-- The settings are compared as text, never cast: they come from the user's phone, and one bad value must not stop everyone else's message.
create function private.wants(who uuid, key text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select p.notify ->> wants.key from public.profiles p where p.user_id = who), 'true') <> 'false'
$$;

create function private.dist_text(km float8, unit text) returns text
language sql immutable set search_path = '' as $$
  select case when unit = 'mi' then to_char(km * 0.621371, 'FM999990.00') || ' mi'
    when km < 1 then round(km * 1000) || ' m'
    when round(km::numeric, 2) = round(km::numeric) then round(km::numeric) || ' km'
    else to_char(km, 'FM999990.00') || ' km' end
$$;
create function private.pace_text(km float8, sec float8, unit text) returns text
language sql immutable set search_path = '' as $$
  select case when km > 0 then (x.s / 60) || ':' || lpad((x.s % 60)::text, 2, '0') || '/' || unit else '' end
  from (select round(sec / nullif(km, 0) * case when unit = 'mi' then 1.60934 else 1 end)::int as s) x
$$;

-- "Dana" or "Dana Levi", cut: names are free text and a message has a size limit.
create function private.name_of(who uuid, whole boolean default false) returns text
language sql stable set search_path = '' as $$
  select left(coalesce(nullif(trim(case when whole then concat_ws(' ', p.first_name, p.last_name) else p.first_name end), ''), p.username, 'Someone'), 40)
  from public.profiles p where p.user_id = who
$$;
-- "Dana", "Dana and Tom", "Dana, Tom and Noa", "Dana, Tom and 3 others"
create function private.names_text(names text[], most int default 3) returns text
language sql immutable set search_path = '' as $$
  select case when n = 1 then names[1]
    when n <= most then array_to_string(names[1:n - 1], ', ') || ' and ' || names[n]
    else array_to_string(names[1:most - 1], ', ') || ' and ' || (n - most + 1) || ' others' end
  from (select cardinality(names) as n) x
$$;

-- The only place that sends. pg_net sends after the transaction commits; there is no second try.
create function private.send(message jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := message);
end $$;

-- One message to every phone of one person. key: a newer message with the same key takes the older one's place.
-- {dist} and {pace} become the run's, in the phone's own unit. No sound at night (22–7), when quiet, or for the same `once` within an hour; loud = always.
create function private.tell(who uuid, title text, body text, data jsonb, key text,
  km float8 default null, sec float8 default null, quiet boolean default false, loud boolean default false, once text default null) returns void
language plpgsql set search_path = '' as $$
declare
  d      public.devices;
  before timestamptz;
  still  boolean;
begin
  if not exists (select 1 from public.devices x where x.user_id = who) then return; end if;
  once := coalesce(once, tell.key);
  select t.at into before from private.told t where t.user_id = who and t.key = once;
  insert into private.told as t (user_id, key) values (who, once)
    on conflict on constraint told_pkey do update set at = case when t.at < now() - interval '1 hour' then now() else t.at end;
  for d in select * from public.devices x where x.user_id = who and x.seen_at > now() - interval '60 days' loop
    still := not loud and (quiet or coalesce(before > now() - interval '1 hour', false)
      or extract(hour from now() at time zone d.tz) >= 22 or extract(hour from now() at time zone d.tz) < 7);
    perform private.send(jsonb_build_object('to', d.token, 'data', data, 'collapseId', left(tell.key, 64),
        'title', replace(title, '{dist}', coalesce(private.dist_text(km, d.unit), '')),
        'body', replace(replace(body, '{dist}', coalesce(private.dist_text(km, d.unit), '')), '{pace}', coalesce(private.pace_text(km, sec, d.unit), '')))
      -- the buttons under a held message; the phone knows them by this name (BUTTONS in src/notify/notify.ts)
      || case when data ->> 'kind' in ('request', 'race', 'friendRun', 'traineeRun') then jsonb_build_object('categoryId', data ->> 'kind') else '{}' end
      || case when still then '{"interruptionLevel": "passive"}' else '{"sound": "default"}' end::jsonb);
  end loop;
end $$;

-- In every trigger below a failed message is only a warning: the request, kudos, target or run is saved all the same.
create function private.tell_friendship() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.accepted_at is null and private.wants(new.addressee, 'request') then
    perform private.tell(new.addressee, 'Friend request', private.name_of(new.requester, true) || ' wants to be your friend',
      jsonb_build_object('kind', 'request', 'person', new.requester), 'fr-' || new.requester);
  elsif tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null and private.wants(new.requester, 'accepted') then
    perform private.tell(new.requester, 'You have a new friend', private.name_of(new.addressee, true) || ' accepted your friend request',
      jsonb_build_object('kind', 'person') || private.who_data(new.addressee), 'fa-' || new.addressee);
  end if;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create function private.who_data(who uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('person', who, 'name', private.name_of(who, true), 'username', p.username) from public.profiles p where p.user_id = who
$$;

create function private.tell_coaching() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.accepted_at is null and private.wants(new.trainee, 'coachRequest') then
    perform private.tell(new.trainee, 'Coach request', private.name_of(new.coach, true) || ' wants to coach you',
      jsonb_build_object('kind', 'request', 'person', new.coach, 'coach', true), 'cr-' || new.coach);
  elsif tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null and private.wants(new.coach, 'coachAccepted') then
    perform private.tell(new.coach, 'You have a new trainee', private.name_of(new.trainee, true) || ' accepted you as coach',
      jsonb_build_object('kind', 'trainee') || private.who_data(new.trainee), 'ca-' || new.trainee);
  end if;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

-- One message per run that grows with each kudos; only the first one makes a sound.
create function private.tell_kudos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r     public.runs;
  names text[];
begin
  if new.owner = new.giver or not private.wants(new.owner, 'kudos') then return null; end if;
  select * into r from public.runs x where x.user_id = new.owner and x.id = new.run_id;
  select array_agg(private.name_of(k.giver) order by k.created_at desc, k.giver) into names
  from public.kudos k where k.owner = new.owner and k.run_id = new.run_id and not k.seen;
  perform private.tell(new.owner, private.names_text(names, 2) || ' gave you kudos', '{dist} · ' || to_char(r.date, 'Mon FMDD'),
    jsonb_build_object('kind', 'kudos', 'run', new.run_id), 'k-' || new.run_id, private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km))::float8,
    quiet := exists (select 1 from public.kudos k where k.owner = new.owner and k.run_id = new.run_id and k.giver <> new.giver));
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

-- RA-52: to the owner of the run only, and never what was written: it may be about health, and it would show on the lock screen.
create function private.tell_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r     public.runs;
  names text[];
begin
  if new.owner = new.writer or not private.wants(new.owner, 'comments') then return null; end if;
  select * into r from public.runs x where x.user_id = new.owner and x.id = new.run_id;
  select array_agg(private.name_of(x.writer) order by x.at desc, x.writer) into names
  from (select c.writer, max(c.created_at) as at from public.comments c
        where c.owner = new.owner and c.run_id = new.run_id and not c.seen and c.writer <> c.owner
          and not exists (select 1 from public.comment_reports y where y.comment_id = c.id and y.reporter = new.owner) group by c.writer) x;
  perform private.tell(new.owner, private.names_text(names, 2) || ' commented on your run', '{dist} · ' || to_char(r.date, 'Mon FMDD'),
    jsonb_build_object('kind', 'comment', 'run', new.run_id), 'c-' || new.run_id, private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km))::float8);
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create function private.tell_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.set_by is null or new.notice is null or new.deleted or (tg_op = 'UPDATE' and old.notice is not distinct from new.notice)
    or not private.wants(new.user_id, 'coachTarget') then return null; end if;
  perform private.tell(new.user_id, case when new.notice = 'new' then 'New target' else 'Target changed' end,
    private.name_of(new.set_by) || case when new.notice = 'new' then ' set you a target' else ' changed your target' end, '{"kind": "target"}', 't-' || new.id, once => 't-' || new.set_by);  -- one sound an hour per coach
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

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
    jsonb_build_object('kind', 'race', 'day', day, 'entry', new.entry), 'ri-' || new.entry, once => 'ri-' || new.inviter);
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

-- A new run, for those who may see it: the same rules as private.trainee_runs and private.friend_runs, seen from the runner's side.
-- Someone who coaches the runner is only asked as a coach. A first import brings old runs: nobody hears about those.
create function private.tell_run() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  if new.started_at is null or new.started_at not between now() - interval '24 hours' and now() + interval '1 hour'
    or new.date < (select p.runs_from from public.profiles p where p.user_id = new.user_id) then return null; end if;

  insert into private.review_runs (coach, trainee, run_id)
  select c.coach, new.user_id, new.id from public.coachings c join public.profiles p on p.user_id = c.coach
  where c.trainee = new.user_id and c.accepted_at is not null and p.notify ->> 'trainees' = 'daily'
  on conflict do nothing;

  for x in
    select c.coach as who, 'traineeRun' as kind
    from public.coachings c join public.profiles p on p.user_id = c.coach
    where c.trainee = new.user_id and c.accepted_at is not null
      and coalesce(c.notify, coalesce(p.notify ->> 'trainees', 'each') = 'each')
    union all
    select p.user_id, 'friendRun'
    from public.friendships f join public.profiles p on p.user_id = case when f.requester = new.user_id then f.addressee else f.requester end
    where new.user_id in (f.requester, f.addressee) and f.accepted_at is not null
      and case when f.requester = new.user_id then f.requester_shares else f.addressee_shares end is not null
      and coalesce(case when f.requester = new.user_id then f.addressee_notify else f.requester_notify end, coalesce(p.notify ->> 'friendRuns', 'false') = 'true')
      and not private.coaches(p.user_id, new.user_id)
  loop
    begin  -- each on their own: one that fails must not stop the others, nor empty the daily review
      perform private.tell(x.who, private.name_of(new.user_id) || ' ran {dist}', '{pace}',
        jsonb_build_object('kind', x.kind, 'person', new.user_id, 'run', new.id), 'r-' || new.id,
        private.edited(new.edits, 'distanceKm', to_jsonb(new.distance_km))::float8, private.edited(new.edits, 'timeSec', to_jsonb(new.time_sec))::float8,
        once => 'r-' || new.user_id);  -- one sound an hour per runner
    exception when others then raise warning 'notify: %', sqlerrm;
    end;
  end loop;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create trigger tell after insert or update on public.friendships for each row execute function private.tell_friendship();
create trigger tell after insert or update on public.coachings   for each row execute function private.tell_coaching();
create trigger tell after insert on public.kudos                 for each row execute function private.tell_kudos();
create trigger tell after insert on public.comments              for each row execute function private.tell_comment();
create trigger tell after insert or update on public.targets     for each row execute function private.tell_target();
create trigger tell after insert on public.runs                  for each row execute function private.tell_run();
create trigger tell after insert or update on public.race_invites for each row execute function private.tell_race();

-- Every 15 minutes: the daily review of coaches whose chosen time it is where they are, and tidying up.
-- The quarter hour is rounded down, as the job can start a little late.
create function private.send_reviews(at timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in
    select p.user_id as coach, q.names, q.ids
    from public.profiles p
    cross join lateral (select d.tz from public.devices d where d.user_id = p.user_id order by d.seen_at desc limit 1) z
    cross join lateral (select array_agg(private.name_of(t.trainee) order by t.last desc, t.trainee) as names,
                               (select array_agg(r.run_id) from private.review_runs r where r.coach = p.user_id) as ids
                        from (select r.trainee, max(r.at) as last from private.review_runs r where r.coach = p.user_id group by r.trainee) t) q
    where p.notify ->> 'trainees' = 'daily' and q.names is not null
      and to_char(date_bin('15 minutes', send_reviews.at, 'epoch') at time zone z.tz, 'HH24:MI') = coalesce(p.notify ->> 'dailyAt', '20:00')
  loop
    begin
      perform private.tell(x.coach, cardinality(x.names) || case when cardinality(x.names) = 1 then ' trainee ran' else ' trainees ran' end,
        private.names_text(x.names, 6), '{"kind": "review"}', 'review', loud := true);
    exception when others then raise warning 'notify: %', sqlerrm;
    end;
    delete from private.review_runs r where r.coach = x.coach and r.run_id = any (x.ids);  -- a run that came meanwhile waits for tomorrow
  end loop;
  delete from private.review_runs r where r.at < now() - interval '3 days'
    or not exists (select 1 from public.profiles p where p.user_id = r.coach and p.notify ->> 'trainees' = 'daily');
  delete from private.told t where t.at < now() - interval '1 day';
  delete from public.devices d where d.seen_at < now() - interval '60 days';
end $$;
select cron.schedule('daily-review', '*/15 * * * *', 'select private.send_reviews()');

-- This phone now belongs to the caller. At most 10 phones each.
create function public.register_device(token text, tz text, unit text) returns void
language plpgsql security definer set search_path = '' as $$
declare zone text := case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = register_device.tz) then register_device.tz else 'UTC' end;
begin
  insert into public.devices as d (token, user_id, tz, unit) values (register_device.token, auth.uid(), zone, register_device.unit)
  on conflict on constraint devices_pkey do update set user_id = excluded.user_id, tz = excluded.tz, unit = excluded.unit, seen_at = now();
  delete from public.devices d where d.user_id = auth.uid()
    and d.token not in (select e.token from public.devices e where e.user_id = auth.uid() order by e.seen_at desc, e.token = register_device.token desc limit 10);
end $$;

create function public.forget_device(token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.devices d where d.token = forget_device.token and d.user_id = auth.uid()
$$;

-- Whether I hear about each run of this friend or trainee; null = as in my settings. false = not linked.
create function public.set_person_notify(other uuid, as_trainee boolean, value boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if as_trainee then
    update public.coachings c set notify = value where c.coach = me and c.trainee = other and c.accepted_at is not null;
  else
    update public.friendships f set
      requester_notify = case when f.requester = me then value else f.requester_notify end,
      addressee_notify = case when f.addressee = me then value else f.addressee_notify end
    where ((f.requester = me and f.addressee = other) or (f.requester = other and f.addressee = me)) and f.accepted_at is not null;
  end if;
  return found;
end $$;

revoke execute on function public.register_device(text, text, text), public.forget_device(text), public.set_person_notify(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.register_device(text, text, text), public.forget_device(text), public.set_person_notify(uuid, boolean, boolean) to authenticated;
