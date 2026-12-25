-- Notifications (RA-59): phones, settings, the switch per person, and the messages about people.
-- Run once in the Supabase SQL Editor BEFORE build 1.6.0 is used, then the six files in supabase/tests.
-- Turns on two extensions: pg_net (web requests, here to Expo's push service) and pg_cron (the daily review).
begin;

alter table public.profiles add column notify jsonb;
alter table public.friendships add column requester_notify boolean, add column addressee_notify boolean;
alter table public.coachings add column notify boolean;

create or replace function public.friends_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  with links as (
    select case when f.requester = auth.uid() then f.addressee else f.requester end as who,
      f.accepted_at is not null as friends, f.requester = auth.uid() as asked, f.requester_shares, f.addressee_shares,
      case when f.requester = auth.uid() then f.requester_notify else f.addressee_notify end as notify
    from public.friendships f where auth.uid() in (f.requester, f.addressee)
  ), people as (
    select friends, asked, private.person(who, not friends and asked) ->> 'name' as name,
      jsonb_build_object('person', private.person(who, not friends and asked),
        'shares', case when friends and not asked then addressee_shares else requester_shares end,
        'coachesMe', private.coaches(who, auth.uid()), 'coachedByMe', private.coaches(auth.uid(), who), 'notify', notify,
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
                 from public.kudos k where k.owner = auth.uid() and not k.seen),
    'askMaps',  exists (select 1 from public.coachings c where c.trainee = auth.uid() and c.accepted_at is not null and not c.maps)
                or (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.maps_ask)
                    and exists (select 1 from links l where (l.friends or l.asked) and case when l.asked then l.requester_shares else l.addressee_shares end is not null)))
$$;

create or replace function public.coach_home(week_from date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select c.trainee as who, c.accepted_at, c.notify from public.coachings c where c.coach = auth.uid()
  ), theirs as (
    select c.coach as who, c.accepted_at from public.coachings c where c.trainee = auth.uid()
  )
  select jsonb_build_object(
    'trainees', (select coalesce(jsonb_agg(private.person(m.who) || jsonb_build_object('since', m.accepted_at, 'notify', m.notify)
                   || private.trainee_week(m.who, week_from)), '[]') from mine m where m.accepted_at is not null),
    'sent',     (select coalesce(jsonb_agg(private.person(m.who, true)), '[]') from mine m where m.accepted_at is null),
    'coaches',  (select coalesce(jsonb_agg(private.person(t.who) || jsonb_build_object('since', t.accepted_at)), '[]')
                 from theirs t where t.accepted_at is not null),
    'received', (select coalesce(jsonb_agg(private.person(t.who)), '[]') from theirs t where t.accepted_at is null))
$$;

-- ─── Notifications (RA-59) ───────────────────────────────────────────────────
-- Messages about people: trigger → private.tell() → Expo → Apple. Messages about own runs come from the phone.
-- Defaults and rules are the same as in src/notify/notify.ts. Check after any change here: supabase/tests/notifications.sql
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- No policies and no grants: the app reaches it only through the functions below.
create table public.devices (
  token   text primary key check (token ~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$'),
  user_id uuid not null references auth.users on delete cascade,
  tz      text not null,                          -- for the night and the daily review
  unit    text not null check (unit in ('km', 'mi')),
  seen_at timestamptz not null default now()
);
create index devices_user on public.devices (user_id);
alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;

-- What was sent lately, so asking and cancelling again and again makes one sound an hour, not one each time.
create table private.told (
  user_id uuid not null references auth.users on delete cascade,
  key     text not null,
  at      timestamptz not null default now(),
  primary key (user_id, key)
);

-- Runs waiting for a coach's daily review.
create table private.review_runs (
  coach   uuid not null,
  trainee uuid not null,
  run_id  uuid not null,
  at      timestamptz not null default now(),
  primary key (coach, run_id),
  foreign key (coach, trainee) references public.coachings (coach, trainee) on delete cascade,
  foreign key (trainee, run_id) references public.runs (user_id, id) on delete cascade
);

-- The settings are compared as text, never cast: they come from the user's phone, and one bad value must not stop everyone else's message.
create function private.wants(who uuid, key text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select p.notify ->> wants.key from public.profiles p where p.user_id = who), 'true') <> 'false'
$$;

create function private.dist_text(km float8, unit text) returns text
language sql immutable set search_path = '' as $$
  select case when unit = 'mi' then to_char(km * 0.621371, 'FM999990.00') || ' mi'
    when km < 1 then round(km * 1000) || ' m'
    when round(km::numeric, 2) = round(km::numeric) then round(km::numeric) || ' km'
    else to_char(km, 'FM999990.00') || ' km' end
$$;
create function private.pace_text(km float8, sec float8, unit text) returns text
language sql immutable set search_path = '' as $$
  select case when km > 0 then (x.s / 60) || ':' || lpad((x.s % 60)::text, 2, '0') || '/' || unit else '' end
  from (select round(sec / nullif(km, 0) * case when unit = 'mi' then 1.60934 else 1 end)::int as s) x
$$;

-- "Dana" or "Dana Levi", cut: names are free text and a message has a size limit.
create function private.name_of(who uuid, whole boolean default false) returns text
language sql stable set search_path = '' as $$
  select left(coalesce(nullif(trim(case when whole then concat_ws(' ', p.first_name, p.last_name) else p.first_name end), ''), p.username, 'Someone'), 40)
  from public.profiles p where p.user_id = who
$$;
-- "Dana", "Dana and Tom", "Dana, Tom and Noa", "Dana, Tom and 3 others"
create function private.names_text(names text[], most int default 3) returns text
language sql immutable set search_path = '' as $$
  select case when n = 1 then names[1]
    when n <= most then array_to_string(names[1:n - 1], ', ') || ' and ' || names[n]
    else array_to_string(names[1:most - 1], ', ') || ' and ' || (n - most + 1) || ' others' end
  from (select cardinality(names) as n) x
$$;

-- The only place that sends. pg_net sends after the transaction commits; there is no second try.
create function private.send(message jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := message);
end $$;

-- One message to every phone of one person. key: a newer message with the same key takes the older one's place.
-- {dist} and {pace} become the run's, in the phone's own unit. No sound at night (22–7), when quiet, or for the same `once` within an hour; loud = always.
create function private.tell(who uuid, title text, body text, data jsonb, key text,
  km float8 default null, sec float8 default null, quiet boolean default false, loud boolean default false, once text default null) returns void
language plpgsql set search_path = '' as $$
declare
  d      public.devices;
  before timestamptz;
  still  boolean;
begin
  if not exists (select 1 from public.devices x where x.user_id = who) then return; end if;
  once := coalesce(once, tell.key);
  select t.at into before from private.told t where t.user_id = who and t.key = once;
  insert into private.told as t (user_id, key) values (who, once)
    on conflict on constraint told_pkey do update set at = case when t.at < now() - interval '1 hour' then now() else t.at end;
  for d in select * from public.devices x where x.user_id = who and x.seen_at > now() - interval '60 days' loop
    still := not loud and (quiet or coalesce(before > now() - interval '1 hour', false)
      or extract(hour from now() at time zone d.tz) >= 22 or extract(hour from now() at time zone d.tz) < 7);
    perform private.send(jsonb_build_object('to', d.token, 'data', data, 'collapseId', left(tell.key, 64),
        'title', replace(title, '{dist}', coalesce(private.dist_text(km, d.unit), '')),
        'body', replace(replace(body, '{dist}', coalesce(private.dist_text(km, d.unit), '')), '{pace}', coalesce(private.pace_text(km, sec, d.unit), '')))
      || case when still then '{"interruptionLevel": "passive"}' else '{"sound": "default"}' end::jsonb);
  end loop;
end $$;

-- In every trigger below a failed message is only a warning: the request, kudos, target or run is saved all the same.
create function private.tell_friendship() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.accepted_at is null and private.wants(new.addressee, 'request') then
    perform private.tell(new.addressee, 'Friend request', private.name_of(new.requester, true) || ' wants to be your friend', '{"kind": "request"}', 'fr-' || new.requester);
  elsif tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null and private.wants(new.requester, 'accepted') then
    perform private.tell(new.requester, 'You have a new friend', private.name_of(new.addressee, true) || ' accepted your friend request',
      jsonb_build_object('kind', 'person') || private.who_data(new.addressee), 'fa-' || new.addressee);
  end if;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create function private.who_data(who uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('person', who, 'name', private.name_of(who, true), 'username', p.username) from public.profiles p where p.user_id = who
$$;

create function private.tell_coaching() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.accepted_at is null and private.wants(new.trainee, 'coachRequest') then
    perform private.tell(new.trainee, 'Coach request', private.name_of(new.coach, true) || ' wants to coach you', '{"kind": "request"}', 'cr-' || new.coach);
  elsif tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null and private.wants(new.coach, 'coachAccepted') then
    perform private.tell(new.coach, 'You have a new trainee', private.name_of(new.trainee, true) || ' accepted you as coach',
      jsonb_build_object('kind', 'trainee') || private.who_data(new.trainee), 'ca-' || new.trainee);
  end if;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

-- One message per run that grows with each kudos; only the first one makes a sound.
create function private.tell_kudos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r     public.runs;
  names text[];
begin
  if new.owner = new.giver or not private.wants(new.owner, 'kudos') then return null; end if;
  select * into r from public.runs x where x.user_id = new.owner and x.id = new.run_id;
  select array_agg(private.name_of(k.giver) order by k.created_at desc, k.giver) into names
  from public.kudos k where k.owner = new.owner and k.run_id = new.run_id and not k.seen;
  perform private.tell(new.owner, private.names_text(names, 2) || ' gave you kudos', '{dist} · ' || to_char(r.date, 'Mon FMDD'),
    jsonb_build_object('kind', 'kudos', 'run', new.run_id), 'k-' || new.run_id, private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km))::float8,
    quiet := exists (select 1 from public.kudos k where k.owner = new.owner and k.run_id = new.run_id and k.giver <> new.giver));
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create function private.tell_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.set_by is null or new.notice is null or new.deleted or (tg_op = 'UPDATE' and old.notice is not distinct from new.notice)
    or not private.wants(new.user_id, 'coachTarget') then return null; end if;
  perform private.tell(new.user_id, case when new.notice = 'new' then 'New target' else 'Target changed' end,
    private.name_of(new.set_by) || case when new.notice = 'new' then ' set you a target' else ' changed your target' end, '{"kind": "target"}', 't-' || new.id, once => 't-' || new.set_by);  -- one sound an hour per coach
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

-- A new run, for those who may see it: the same rules as private.trainee_runs and private.friend_runs, seen from the runner's side.
-- Someone who coaches the runner is only asked as a coach. A first import brings old runs: nobody hears about those.
create function private.tell_run() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  if new.started_at is null or new.started_at not between now() - interval '24 hours' and now() + interval '1 hour'
    or new.date < (select p.runs_from from public.profiles p where p.user_id = new.user_id) then return null; end if;

  insert into private.review_runs (coach, trainee, run_id)
  select c.coach, new.user_id, new.id from public.coachings c join public.profiles p on p.user_id = c.coach
  where c.trainee = new.user_id and c.accepted_at is not null and p.notify ->> 'trainees' = 'daily'
  on conflict do nothing;

  for x in
    select c.coach as who, 'traineeRun' as kind
    from public.coachings c join public.profiles p on p.user_id = c.coach
    where c.trainee = new.user_id and c.accepted_at is not null
      and coalesce(c.notify, coalesce(p.notify ->> 'trainees', 'each') = 'each')
    union all
    select p.user_id, 'friendRun'
    from public.friendships f join public.profiles p on p.user_id = case when f.requester = new.user_id then f.addressee else f.requester end
    where new.user_id in (f.requester, f.addressee) and f.accepted_at is not null
      and case when f.requester = new.user_id then f.requester_shares else f.addressee_shares end is not null
      and coalesce(case when f.requester = new.user_id then f.addressee_notify else f.requester_notify end, coalesce(p.notify ->> 'friendRuns', 'false') = 'true')
      and not private.coaches(p.user_id, new.user_id)
  loop
    begin  -- each on their own: one that fails must not stop the others, nor empty the daily review
      perform private.tell(x.who, private.name_of(new.user_id) || ' ran {dist}', '{pace}',
        jsonb_build_object('kind', x.kind, 'person', new.user_id, 'run', new.id), 'r-' || new.id,
        private.edited(new.edits, 'distanceKm', to_jsonb(new.distance_km))::float8, private.edited(new.edits, 'timeSec', to_jsonb(new.time_sec))::float8,
        once => 'r-' || new.user_id);  -- one sound an hour per runner
    exception when others then raise warning 'notify: %', sqlerrm;
    end;
  end loop;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create trigger tell after insert or update on public.friendships for each row execute function private.tell_friendship();
create trigger tell after insert or update on public.coachings   for each row execute function private.tell_coaching();
create trigger tell after insert on public.kudos                 for each row execute function private.tell_kudos();
create trigger tell after insert or update on public.targets     for each row execute function private.tell_target();
create trigger tell after insert on public.runs                  for each row execute function private.tell_run();

-- Every 15 minutes: the daily review of coaches whose chosen time it is where they are, and tidying up.
-- The quarter hour is rounded down, as the job can start a little late.
create function private.send_reviews(at timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in
    select p.user_id as coach, q.names, q.ids
    from public.profiles p
    cross join lateral (select d.tz from public.devices d where d.user_id = p.user_id order by d.seen_at desc limit 1) z
    cross join lateral (select array_agg(private.name_of(t.trainee) order by t.last desc, t.trainee) as names,
                               (select array_agg(r.run_id) from private.review_runs r where r.coach = p.user_id) as ids
                        from (select r.trainee, max(r.at) as last from private.review_runs r where r.coach = p.user_id group by r.trainee) t) q
    where p.notify ->> 'trainees' = 'daily' and q.names is not null
      and to_char(date_bin('15 minutes', send_reviews.at, 'epoch') at time zone z.tz, 'HH24:MI') = coalesce(p.notify ->> 'dailyAt', '20:00')
  loop
    begin
      perform private.tell(x.coach, cardinality(x.names) || case when cardinality(x.names) = 1 then ' trainee ran' else ' trainees ran' end,
        private.names_text(x.names, 6), '{"kind": "review"}', 'review', loud := true);
    exception when others then raise warning 'notify: %', sqlerrm;
    end;
    delete from private.review_runs r where r.coach = x.coach and r.run_id = any (x.ids);  -- a run that came meanwhile waits for tomorrow
  end loop;
  delete from private.review_runs r where r.at < now() - interval '3 days'
    or not exists (select 1 from public.profiles p where p.user_id = r.coach and p.notify ->> 'trainees' = 'daily');
  delete from private.told t where t.at < now() - interval '1 day';
  delete from public.devices d where d.seen_at < now() - interval '60 days';
end $$;
select cron.schedule('daily-review', '*/15 * * * *', 'select private.send_reviews()');

-- This phone now belongs to the caller. At most 10 phones each.
create function public.register_device(token text, tz text, unit text) returns void
language plpgsql security definer set search_path = '' as $$
declare zone text := case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = register_device.tz) then register_device.tz else 'UTC' end;
begin
  insert into public.devices as d (token, user_id, tz, unit) values (register_device.token, auth.uid(), zone, register_device.unit)
  on conflict on constraint devices_pkey do update set user_id = excluded.user_id, tz = excluded.tz, unit = excluded.unit, seen_at = now();
  delete from public.devices d where d.user_id = auth.uid()
    and d.token not in (select e.token from public.devices e where e.user_id = auth.uid() order by e.seen_at desc, e.token = register_device.token desc limit 10);
end $$;

create function public.forget_device(token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.devices d where d.token = forget_device.token and d.user_id = auth.uid()
$$;

-- Whether I hear about each run of this friend or trainee; null = as in my settings. false = not linked.
create function public.set_person_notify(other uuid, as_trainee boolean, value boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if as_trainee then
    update public.coachings c set notify = value where c.coach = me and c.trainee = other and c.accepted_at is not null;
  else
    update public.friendships f set
      requester_notify = case when f.requester = me then value else f.requester_notify end,
      addressee_notify = case when f.addressee = me then value else f.addressee_notify end
    where ((f.requester = me and f.addressee = other) or (f.requester = other and f.addressee = me)) and f.accepted_at is not null;
  end if;
  return found;
end $$;

revoke execute on function public.register_device(text, text, text), public.forget_device(text), public.set_person_notify(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.register_device(text, text, text), public.forget_device(text), public.set_person_notify(uuid, boolean, boolean) to authenticated;

commit;
