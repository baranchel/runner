-- RA-52: kudos and comment numbers in the list of my own runs. Run ONCE, before the app update. Changes no data.
-- The same text as in supabase/schema.sql. Then run supabase/tests/comments.sql.

begin;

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

revoke execute on function public.my_reactions() from public, anon, authenticated;
grant execute on function public.my_reactions() to authenticated;

commit;
