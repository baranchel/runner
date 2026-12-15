-- RA-37 achievements. Run once in Supabase → SQL Editor, BEFORE the new app code first syncs.
alter table public.runs     add column if not exists bests jsonb;        -- fastest seconds per badge distance, { "5": 1471, "10": 3068 }
alter table public.profiles add column if not exists badges_seen jsonb;  -- badge values already celebrated, { "d5": 1471, "w3": 1 }
