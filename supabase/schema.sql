-- RA-34 cloud schema. Run once in Supabase → SQL Editor → New query → paste → Run.
-- Every table: rows belong to auth.users (deleted with the account), RLS = own rows only,
-- updated_at stamped by the server (sync pulls by it, so the phone clock never matters).

-- ─── Tables ──────────────────────────────────────────────────────────────────

create table public.profiles (
  user_id       uuid primary key default auth.uid() references auth.users on delete cascade,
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
  weather        jsonb,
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
  updated_at    timestamptz not null default now(),
  check ((kind = 'run') = (period is null))
);
create index targets_user_updated on public.targets (user_id, updated_at);
grant select, insert, update, delete on public.targets to authenticated;
alter table public.targets enable row level security;
create policy "own rows" on public.targets for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger touch before insert or update on public.targets for each row execute function public.touch_updated_at();
