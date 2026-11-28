-- RA-42: run sub-type (blocks of steps, JSON). null = not set; the app shows a detected one.
-- Run once in the Supabase SQL Editor BEFORE opening the new app code
-- (a push rejected for the unknown column is marked failed for good).
alter table public.runs add column sub_type jsonb;
