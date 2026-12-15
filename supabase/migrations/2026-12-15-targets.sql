-- RA-23 Personal targets. Run ONCE in the Supabase SQL Editor BEFORE opening the new app code
-- (a push rejected for an unknown table is marked failed for good).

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
