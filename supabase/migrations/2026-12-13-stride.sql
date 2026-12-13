-- RA-43: the run's stride length (m) from Apple's RunningStrideLength samples. Run once in the SQL Editor
-- BEFORE opening the app version that sends stride_m.
alter table public.runs add column if not exists stride_m double precision;
