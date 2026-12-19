-- People tab redesign: one friend's runs, the run type in the feed, and each friend's latest run. No new table or column,
-- and no change in who may see what. Run once in the Supabase SQL Editor, then publish the app update.
begin;

create or replace function public.friends_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  with links as (
    select case when f.requester = auth.uid() then f.addressee else f.requester end as who,
      f.accepted_at is not null as friends, f.requester = auth.uid() as asked, f.requester_shares, f.addressee_shares
    from public.friendships f where auth.uid() in (f.requester, f.addressee)
  ), people as (
    select friends, asked, private.person(who, not friends and asked) ->> 'name' as name,
      jsonb_build_object('person', private.person(who, not friends and asked),
        'shares', case when friends and not asked then addressee_shares else requester_shares end,
        'coachesMe', private.coaches(who, auth.uid()), 'coachedByMe', private.coaches(auth.uid(), who),
        'lastDay', last.day, 'lastLabel', last.label) as link
    from links
    left join lateral (
      select (v.run).date as day,
        case when 'type' = any(v.shares) then (select t.name from public.run_types t where t.id = (v.run).type_id and t.user_id = who) end as label
      from private.friend_runs v where (v.run).user_id = who
      order by (v.run).date desc, (v.run).started_at desc nulls last limit 1
    ) last on true
  )
  select jsonb_build_object(
    'friends',  (select coalesce(jsonb_agg(link order by name), '[]') from people where friends),
    'received', (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and not asked),
    'sent',     (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and asked),
    'kudos',    (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(k.giver), 'runId', k.run_id, 'createdAt', k.created_at) order by k.created_at desc), '[]')
                 from public.kudos k where k.owner = auth.uid() and not k.seen))
$$;

-- A new parameter means a new function; the old one has to go, or a call with three arguments would fit both.
drop function public.friend_feed(timestamptz, uuid, int);
create function public.friend_feed(before_at timestamptz default null, before_id uuid default null, max_rows int default 30, who uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.shared_run(x.run, '{}')
    || case when 'type' = any(x.shares) then jsonb_build_object(
         'typeName', (select t.name from public.run_types t where t.id = (x.run).type_id and t.user_id = (x.run).user_id),
         'typeHue', (select t.hue from public.run_types t where t.id = (x.run).type_id and t.user_id = (x.run).user_id)) else '{}' end
    || private.kudos_of((x.run).user_id, x.id) order by x.at desc, x.id desc), '[]')
  from (
    select v.run, v.shares, (v.run).started_at as at, (v.run).id as id
    from private.friend_runs v
    where (v.run).started_at is not null
      and (who is null or (v.run).user_id = who)
      and (before_at is null or ((v.run).started_at, (v.run).id) < (before_at, before_id))
    order by (v.run).started_at desc, (v.run).id desc
    limit least(greatest(max_rows, 1), 50)
  ) x
$$;

revoke execute on function public.friend_feed(timestamptz, uuid, int, uuid) from public, anon, authenticated;
grant execute on function public.friend_feed(timestamptz, uuid, int, uuid) to authenticated;

commit;
