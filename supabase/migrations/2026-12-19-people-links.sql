-- Friends and coaches: one place per person. Run once in the Supabase SQL Editor, then publish the app update.
-- Rule: a trainee's side of a friendship with their coach is always null ("not chosen"), so when coaching ends
-- the coach sees nothing until the trainee chooses.
begin;

alter table public.friendships
  alter column requester_shares drop not null,
  alter column addressee_shares drop not null;

-- c coaches t (accepted)
create or replace function private.coaches(c uuid, t uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.coachings x where x.coach = c and x.trainee = t and x.accepted_at is not null)
$$;

update public.friendships f set
  requester_shares = case when private.coaches(f.addressee, f.requester) then null else f.requester_shares end,
  addressee_shares = case when private.coaches(f.requester, f.addressee) then null else f.addressee_shares end
where private.coaches(f.addressee, f.requester) or private.coaches(f.requester, f.addressee);

-- Kudos between two people go when their last accepted link does.
create or replace function private.forget_kudos(a uuid, b uuid) returns void
language sql set search_path = '' as $$
  delete from public.kudos
  where ((owner = a and giver = b) or (owner = b and giver = a))
    and not private.coaches(a, b) and not private.coaches(b, a)
    and not exists (select 1 from public.friendships f where f.accepted_at is not null
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)))
$$;

-- Every run the caller may see as a friend, with what its owner shares (null = not chosen yet: nothing). The one place that decides "may see".
-- It also keeps a trainee out of their coach's feed, as a trainee's side is always null.
-- ponytail: the feed sorts all friends' runs per request; add an index on (user_id, started_at) if it gets slow.
create or replace view private.friend_runs as
select r as run, case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end as shares
from public.friendships f
join public.runs r on r.user_id = case when f.requester = auth.uid() then f.addressee else f.requester end
join public.profiles p on p.user_id = r.user_id
where f.accepted_at is not null
  and auth.uid() in (f.requester, f.addressee)
  and case when f.requester = r.user_id then f.requester_shares else f.addressee_shares end is not null
  and r.date >= coalesce(p.runs_from, '-infinity'::date);

-- Exact username. Strangers get "Dana K"; friends, a coach or trainee, and someone who asked you, their full name.
-- coaching = whether I coach them: 'none' / 'sent' (waiting) / 'coach'. coachesMe = they coach me.
create or replace function public.find_user(uname text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  who uuid;
  rel text;
  coaching text;
  linked boolean;
begin
  select user_id into who from public.profiles where username = lower(trim(uname));
  if who is null then return null; end if;
  if who = me then rel := 'self';
  else
    select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
    from public.friendships where (requester = me and addressee = who) or (requester = who and addressee = me);
  end if;
  rel := coalesce(rel, 'none');
  select case when accepted_at is not null then 'coach' else 'sent' end into coaching
  from public.coachings where coach = me and trainee = who;
  linked := exists (select 1 from public.coachings c
    where (c.coach = who and c.trainee = me) or (c.coach = me and c.trainee = who and c.accepted_at is not null));
  return private.person(who, rel in ('none', 'sent') and not linked)
    || jsonb_build_object('relation', rel, 'coaching', coalesce(coaching, 'none'), 'coachesMe', private.coaches(who, me));
end $$;

-- 'sent', or how the two are already connected ('friend' / 'sent' / 'received').
-- Asking again while it waits replaces what I share: the app may retry after a timeout the server didn't notice.
-- A trainee never chooses for their coach: null, whatever the phone sent.
create or replace function public.send_request(other uuid, shares text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  rel text;
begin
  if private.coaches(other, me) then shares := null; end if;
  insert into public.friendships (requester, addressee, requester_shares) values (me, other, shares) on conflict do nothing;
  update public.friendships set requester_shares = shares where requester = me and addressee = other and accepted_at is null;
  select case when accepted_at is not null then 'friend' when requester = me then 'sent' else 'received' end into rel
  from public.friendships where (requester = me and addressee = other) or (requester = other and addressee = me);
  return rel;
end $$;

-- Only the one who was asked. Approving twice (a retry) keeps the latest shares. false = the request is gone.
create or replace function public.approve_request(other uuid, shares text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if private.coaches(other, auth.uid()) then shares := null; end if;
  update public.friendships set accepted_at = coalesce(accepted_at, now()), addressee_shares = shares
  where requester = other and addressee = auth.uid();
  return found;
end $$;

-- Decline, cancel and remove.
create or replace function public.remove_friend(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  delete from public.friendships where (requester = me and addressee = other) or (requester = other and addressee = me);
  perform private.forget_kudos(me, other);
end $$;

-- Only the caller's own side. false = not linked, or nothing chosen.
create or replace function public.set_shares(other uuid, shares text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if private.coaches(other, me) then shares := null;
  elsif shares is null then return false; end if;
  update public.friendships set
    requester_shares = case when requester = me then shares else requester_shares end,
    addressee_shares = case when addressee = me then shares else addressee_shares end
  where (requester = me and addressee = other) or (requester = other and addressee = me);
  return found;
end $$;

-- Friends and sent requests come with what I share; received ones with what they will share. null = not chosen.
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
        'coachesMe', private.coaches(who, auth.uid()), 'coachedByMe', private.coaches(auth.uid(), who)) as link
    from links
  )
  select jsonb_build_object(
    'friends',  (select coalesce(jsonb_agg(link order by name), '[]') from people where friends),
    'received', (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and not asked),
    'sent',     (select coalesce(jsonb_agg(link order by name), '[]') from people where not friends and asked),
    'kudos',    (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(k.giver), 'runId', k.run_id, 'createdAt', k.created_at) order by k.created_at desc), '[]')
                 from public.kudos k where k.owner = auth.uid() and not k.seen))
$$;

-- For a run seen as a friend or as a coach. false = the run isn't visible to the caller.
create or replace function public.set_kudos(owner_id uuid, run uuid, given boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = set_kudos.run)
    and not (private.coaches(auth.uid(), owner_id) and exists (select 1 from private.trainee_runs(owner_id) r where r.id = set_kudos.run)) then
    return false;
  end if;
  if given then
    insert into public.kudos (owner, run_id, giver) values (owner_id, set_kudos.run, auth.uid()) on conflict do nothing;
  else
    delete from public.kudos k where k.owner = owner_id and k.run_id = set_kudos.run and k.giver = auth.uid();
  end if;
  return true;
end $$;

-- Only the trainee. Approving twice (a retry) is fine. false = the request is gone.
-- What they shared with this person as a friend is cleared: the coach sees everything now, and nothing after it ends until they choose again.
create or replace function public.approve_coach(coach_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  update public.coachings set accepted_at = coalesce(accepted_at, now()) where coach = coach_id and trainee = me;
  if not found then return false; end if;
  update public.friendships set
    requester_shares = case when requester = me then null else requester_shares end,
    addressee_shares = case when addressee = me then null else addressee_shares end
  where (requester = me and addressee = coach_id) or (requester = coach_id and addressee = me);
  return true;
end $$;

-- Decline, cancel and remove, by either of the two.
create or replace function public.remove_coaching(coach_id uuid, trainee_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.coachings where coach = coach_id and trainee = trainee_id and auth.uid() in (coach, trainee);
  if found then perform private.forget_kudos(coach_id, trainee_id); end if;
end $$;

-- Everything a coach sees of one trainee; null = not (or no longer) their coach. kudos: only runs that have some.
create or replace function public.trainee_data(trainee_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.coaches(auth.uid(), trainee_id) then
    jsonb_build_object(
      'runs',  (select coalesce(jsonb_agg(private.coached_run(r) order by r.date desc, r.started_at desc nulls last), '[]')
                from private.trainee_runs(trainee_id) r),
      'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'hue', t.hue)), '[]')
                from public.run_types t where t.user_id = trainee_id and not t.deleted),
      'shoes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'brand', s.brand, 'model', s.model, 'name', s.name, 'color', s.color)), '[]')
                from public.shoes s where s.user_id = trainee_id),
      'kudos', (select coalesce(jsonb_object_agg(x.run_id, jsonb_build_object('kudos', x.n, 'mine', x.mine)), '{}')
                from (select k.run_id, count(*) as n, bool_or(k.giver = auth.uid()) as mine from public.kudos k
                      where k.owner = trainee_id and k.run_id in (select r.id from private.trainee_runs(trainee_id) r)
                      group by k.run_id) x),
      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id))
  end
$$;

commit;
