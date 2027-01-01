-- RA-76: search people by a part of their username. Run ONCE, before the app update. Changes no data.
-- The same text as in supabase/schema.sql. Then run supabase/tests/friends.sql.

begin;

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

revoke execute on function public.search_users(text) from public, anon, authenticated;
grant execute on function public.search_users(text) to authenticated;

commit;
