-- RA-6 units + week start. Run once in Supabase → SQL Editor, BEFORE the new app code first syncs.
-- null = follow the phone's region (the app resolves it); the DB keeps km, °C, kg, cm.
alter table public.profiles alter column unit drop not null;
alter table public.profiles alter column unit drop default;
alter table public.profiles
  add column if not exists temp_unit   text check (temp_unit in ('c', 'f')),
  add column if not exists weight_unit text check (weight_unit in ('kg', 'lb')),
  add column if not exists height_unit text check (height_unit in ('cm', 'ftin')),
  add column if not exists week_start  smallint check (week_start in (0, 1));
alter table public.runs add column if not exists splits_mi jsonb;  -- Apple's mile splits (same shape as splits)
