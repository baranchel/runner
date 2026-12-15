-- First day to use runs from. Run once in Supabase → SQL Editor, BEFORE the new app code first syncs.
alter table public.profiles add column if not exists runs_from date;  -- null = all runs
