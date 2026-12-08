-- 2026-12-09: plain Work effort. Saved sub-types of non-Fartlek runs lose their Fast / Steady / Easy
-- (the app's guess, saved through Confirm); Rest stays. Fartlek runs (type named "Fartlek") are untouched.
-- Run ONCE in the Supabase SQL Editor, AFTER the new app code is running on the phone
-- (older code has no label for "work"). The touch trigger bumps updated_at, so the phone pulls the change.
update public.runs r
set sub_type = jsonb_set(r.sub_type, '{blocks}', (
  select coalesce(jsonb_agg(
    jsonb_set(b, '{steps}', (
      select coalesce(jsonb_agg(
        case when s->>'effort' in ('fast', 'steady', 'easy') then jsonb_set(s, '{effort}', '"work"') else s end
        order by si), '[]'::jsonb)
      from jsonb_array_elements(b->'steps') with ordinality as st(s, si)
    )) order by bi), '[]'::jsonb)
  from jsonb_array_elements(r.sub_type->'blocks') with ordinality as bl(b, bi)
))
where r.sub_type is not null
  and exists (
    select 1 from jsonb_array_elements(r.sub_type->'blocks') b, jsonb_array_elements(b->'steps') s
    where s->>'effort' in ('fast', 'steady', 'easy'))
  and not exists (
    select 1 from public.run_types t
    where t.user_id = r.user_id and t.id = r.type_id and lower(trim(t.name)) = 'fartlek');

-- check: should return 0 rows
-- select id from public.runs r where sub_type::text ~ '"effort": ?"(fast|steady|easy)"'
--   and not exists (select 1 from public.run_types t where t.user_id = r.user_id and t.id = r.type_id and lower(trim(t.name)) = 'fartlek');
