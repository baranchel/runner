-- RA-59: buttons on notifications (Accept, I'm in / No thanks, Give kudos). Run ONCE in the Supabase SQL Editor; before or after the app update, both work.
-- The same text as in supabase/schema.sql. Then run supabase/tests/notifications.sql, races.sql and the five other tests.

begin;

create or replace function private.tell(who uuid, title text, body text, data jsonb, key text,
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
      -- the buttons under a held message; the phone knows them by this name (BUTTONS in src/notify/notify.ts)
      || case when data ->> 'kind' in ('request', 'race', 'friendRun', 'traineeRun') then jsonb_build_object('categoryId', data ->> 'kind') else '{}' end
      || case when still then '{"interruptionLevel": "passive"}' else '{"sound": "default"}' end::jsonb);
  end loop;
end $$;

create or replace function private.tell_friendship() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.accepted_at is null and private.wants(new.addressee, 'request') then
    perform private.tell(new.addressee, 'Friend request', private.name_of(new.requester, true) || ' wants to be your friend',
      jsonb_build_object('kind', 'request', 'person', new.requester), 'fr-' || new.requester);
  elsif tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null and private.wants(new.requester, 'accepted') then
    perform private.tell(new.requester, 'You have a new friend', private.name_of(new.addressee, true) || ' accepted your friend request',
      jsonb_build_object('kind', 'person') || private.who_data(new.addressee), 'fa-' || new.addressee);
  end if;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create or replace function private.tell_coaching() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.accepted_at is null and private.wants(new.trainee, 'coachRequest') then
    perform private.tell(new.trainee, 'Coach request', private.name_of(new.coach, true) || ' wants to coach you',
      jsonb_build_object('kind', 'request', 'person', new.coach, 'coach', true), 'cr-' || new.coach);
  elsif tg_op = 'UPDATE' and old.accepted_at is null and new.accepted_at is not null and private.wants(new.coach, 'coachAccepted') then
    perform private.tell(new.coach, 'You have a new trainee', private.name_of(new.trainee, true) || ' accepted you as coach',
      jsonb_build_object('kind', 'trainee') || private.who_data(new.trainee), 'ca-' || new.trainee);
  end if;
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create or replace function private.tell_race() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  what text;
  day  date;
begin
  if new.state = 'out' or (tg_op = 'UPDATE' and not (old.state = 'out' and new.state = 'open')) or not private.wants(new.friend, 'raceInvite') then return null; end if;
  select left(coalesce(r.name, m.name), 80), coalesce(r.date, m.date) into what, day
  from public.my_races m left join public.races r on r.id = m.race_id where m.id = new.entry;
  perform private.tell(new.friend, 'Race with ' || private.name_of(new.inviter), private.name_of(new.inviter) || ' added you to ' || what || ' · ' || to_char(day, 'Mon FMDD'),
    jsonb_build_object('kind', 'race', 'day', day, 'entry', new.entry), 'ri-' || new.entry, once => 'ri-' || new.inviter);
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

commit;
