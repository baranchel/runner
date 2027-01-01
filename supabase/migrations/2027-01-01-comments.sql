-- RA-52 / RA-75: comments on runs. Run ONCE, before the app update. Changes no data.
-- The same text as in supabase/schema.sql. Then run all files in supabase/tests.

begin;

-- RA-52. Everyone who sees a run reads its comments. id comes from the phone, so sending again after a timeout adds nothing.
create table public.comments (
  id         uuid primary key,
  owner      uuid not null,
  run_id     uuid not null,
  writer     uuid not null references auth.users on delete cascade,
  body       text not null check (char_length(body) between 1 and 500 and body ~ '\S'),
  seen       boolean not null default false,       -- the owner has opened it
  created_at timestamptz not null default clock_timestamp(),
  foreign key (owner, run_id) references public.runs (user_id, id) on delete cascade
);
create index comments_run on public.comments (owner, run_id, created_at);
create index comments_writer on public.comments (writer, created_at);

-- A report keeps its own copy, so it survives the comment. Read by hand in the dashboard for now.
create table public.comment_reports (
  comment_id uuid not null,
  reporter   uuid not null references auth.users on delete cascade,
  writer     uuid not null references auth.users on delete cascade,
  owner      uuid not null,
  run_id     uuid not null,
  body       text not null,
  created_at timestamptz not null default now(),
  primary key (comment_id, reporter)
);

alter table public.comments        enable row level security;
alter table public.comment_reports enable row level security;
revoke all on public.comments, public.comment_reports from anon, authenticated;

-- How many the caller sees: not those they reported.
create function private.comment_count(owner_id uuid, run uuid) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.comments c where c.owner = owner_id and c.run_id = comment_count.run
    and not exists (select 1 from public.comment_reports x where x.comment_id = c.id and x.reporter = auth.uid())
$$;

-- ─── Comments (RA-52) ────────────────────────────────────────────────────────

-- The one rule for kudos and comments: my own run, a friend's I may see, or a trainee's.
create function private.sees_run(owner_id uuid, run uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(owner_id = auth.uid() and exists (select 1 from public.runs r where r.user_id = owner_id and r.id = sees_run.run), false)
    or exists (select 1 from private.friend_runs v where (v.run).user_id = owner_id and (v.run).id = sees_run.run)
    or (private.coaches(auth.uid(), owner_id) and exists (select 1 from private.trainee_runs(owner_id) r where r.id = sees_run.run))
$$;

-- owner_id null = the caller, here and below. The newest 200, oldest first. null = not (or no longer) visible.
-- A writer is shown as in the people search: short name, username, photo.
create function public.run_comments(owner_id uuid, run uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', private.person(r.user_id) ->> 'name', 'own', r.user_id = auth.uid(), 'coach', private.coaches(auth.uid(), r.user_id),
    'date', r.date, 'distanceKm', private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km)),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', x.body, 'createdAt', x.created_at, 'mine', x.writer = auth.uid(),
                   'person', private.person(x.writer, true)) order by x.created_at, x.id), '[]')
      from (select c.* from public.comments c where c.owner = r.user_id and c.run_id = r.id
              and not exists (select 1 from public.comment_reports y where y.comment_id = c.id and y.reporter = auth.uid())
            order by c.created_at desc, c.id desc limit 200) x))
  from public.runs r
  where r.user_id = coalesce(owner_id, auth.uid()) and r.id = run_comments.run and private.sees_run(r.user_id, r.id)
$$;

-- 'ok', 'gone' (not visible) or 'limit' (20 in 10 minutes).
-- ponytail: two at the very same moment can pass the limit by one, and deleting frees places; RA-86 brings real limits.
create function public.add_comment(comment uuid, owner_id uuid, run uuid, words text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  whose uuid := coalesce(owner_id, me);
begin
  if me is null or not private.sees_run(whose, add_comment.run) then return 'gone'; end if;
  if exists (select 1 from public.comments c where c.id = comment and c.writer = me) then return 'ok'; end if;
  if (select count(*) from public.comments c where c.writer = me and c.created_at > clock_timestamp() - interval '10 minutes') >= 20 then return 'limit'; end if;
  insert into public.comments (id, owner, run_id, writer, body, seen)
    values (comment, whose, add_comment.run, me, btrim(words, E' \n\r\t'), whose = me) on conflict do nothing;
  return 'ok';
end $$;

-- The writer, or the owner of the run. true = it is gone.
create function public.delete_comment(comment uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.comments c where c.id = comment and auth.uid() in (c.writer, c.owner);
  return not exists (select 1 from public.comments c where c.id = comment);
end $$;

-- From then on the caller doesn't see it. true = reported, now or before.
create function public.report_comment(comment uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_reports (comment_id, reporter, writer, owner, run_id, body)
    select c.id, auth.uid(), c.writer, c.owner, c.run_id, c.body from public.comments c
    where c.id = comment and c.writer <> auth.uid() and private.sees_run(c.owner, c.run_id)
    on conflict do nothing;
  return exists (select 1 from public.comment_reports x where x.comment_id = comment and x.reporter = auth.uid());
end $$;

-- until = createdAt of the newest one shown; only_run null = on all my runs.
create function public.comments_seen(until timestamptz, only_run uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.comments set seen = true where owner = auth.uid() and not seen and created_at <= until and (only_run is null or run_id = only_run)
$$;

revoke execute on function public.run_comments(uuid, uuid), public.add_comment(uuid, uuid, uuid, text), public.delete_comment(uuid),
  public.report_comment(uuid), public.comments_seen(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.run_comments(uuid, uuid), public.add_comment(uuid, uuid, uuid, text), public.delete_comment(uuid),
  public.report_comment(uuid), public.comments_seen(timestamptz, uuid) to authenticated;

-- ─── Changed functions ───────────────────────────────────────────────────────

-- Kudos and comments between two people go when their last accepted link does.
create or replace function private.forget_kudos(a uuid, b uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if private.coaches(a, b) or private.coaches(b, a)
    or exists (select 1 from public.friendships f where f.accepted_at is not null
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))) then return; end if;
  delete from public.kudos where (owner = a and giver = b) or (owner = b and giver = a);
  delete from public.comments where (owner = a and writer = b) or (owner = b and writer = a);
end $$;

create or replace function private.kudos_of(owner_id uuid, run uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('person', private.person(owner_id), 'kudos', count(*),
    'mine', coalesce(bool_or(k.giver = auth.uid()), false), 'comments', private.comment_count(owner_id, kudos_of.run))
  from public.kudos k where k.owner = owner_id and k.run_id = run
$$;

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
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('person', private.person(c.writer), 'runId', c.run_id, 'createdAt', c.created_at) order by c.created_at desc), '[]')
                 from public.comments c where c.owner = auth.uid() and not c.seen
                   and not exists (select 1 from public.comment_reports x where x.comment_id = c.id and x.reporter = auth.uid())),
    'askMaps',  exists (select 1 from public.coachings c where c.trainee = auth.uid() and c.accepted_at is not null and not c.maps)
                or (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.maps_ask)
                    and exists (select 1 from links l where (l.friends or l.asked) and case when l.asked then l.requester_shares else l.addressee_shares end is not null)))
$$;

create or replace function public.trainee_data(trainee_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.coaches(auth.uid(), trainee_id) then
    jsonb_build_object(
      'maps', private.sees_routes(auth.uid(), trainee_id),
      'runs',  (select coalesce(jsonb_agg(
                  -- the treadmill takes the map's place, so it follows the same permission
                  private.coached_run(r) - case when (select private.sees_routes(auth.uid(), trainee_id)) then '{}'::text[] else array['indoor'] end
                  order by r.date desc, r.started_at desc nulls last), '[]')
                from private.trainee_runs(trainee_id) r),
      'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'hue', t.hue)), '[]')
                from public.run_types t where t.user_id = trainee_id and not t.deleted),
      'shoes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'brand', s.brand, 'model', s.model, 'name', s.name, 'color', s.color)), '[]')
                from public.shoes s where s.user_id = trainee_id),
      'kudos', (select coalesce(jsonb_object_agg(x.run_id, jsonb_build_object('kudos', x.n, 'mine', x.mine)), '{}')
                from (select k.run_id, count(*) as n, bool_or(k.giver = auth.uid()) as mine from public.kudos k
                      where k.owner = trainee_id and k.run_id in (select r.id from private.trainee_runs(trainee_id) r)
                      group by k.run_id) x),
      'comments', (select coalesce(jsonb_object_agg(x.run_id, x.n), '{}')
                   from (select c.run_id, count(*) as n from public.comments c
                         where c.owner = trainee_id and c.run_id in (select r.id from private.trainee_runs(trainee_id) r)
                           and not exists (select 1 from public.comment_reports y where y.comment_id = c.id and y.reporter = auth.uid())
                         group by c.run_id) x),
      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id),
      'weekStart', (select p.week_start from public.profiles p where p.user_id = trainee_id),
      -- only what this coach set; deleted / ended_on = the trainee removed it
      'targets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'period', t.period, 'repeats', t.repeats,
                    'goal_km', t.goal_km, 'goal_runs', t.goal_runs, 'goal_sec', t.goal_sec, 'starts_on', t.starts_on, 'due_on', t.due_on,
                    'ended_on', t.ended_on, 'position', t.position, 'celebrated_on', t.celebrated_on, 'deleted', t.deleted) order by t.position), '[]')
                  from public.targets t where t.user_id = trainee_id and t.set_by = auth.uid()))
  end
$$;

create or replace function public.set_kudos(owner_id uuid, run uuid, given boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if owner_id = auth.uid() or not private.sees_run(owner_id, set_kudos.run) then
    return false;
  end if;
  if given then
    insert into public.kudos (owner, run_id, giver) values (owner_id, set_kudos.run, auth.uid()) on conflict do nothing;
  else
    delete from public.kudos k where k.owner = owner_id and k.run_id = set_kudos.run and k.giver = auth.uid();
  end if;
  return true;
end $$;

-- ─── Notification ────────────────────────────────────────────────────────────

-- RA-52: to the owner of the run only, and never what was written: it may be about health, and it would show on the lock screen.
create function private.tell_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r     public.runs;
  names text[];
begin
  if new.owner = new.writer or not private.wants(new.owner, 'comments') then return null; end if;
  select * into r from public.runs x where x.user_id = new.owner and x.id = new.run_id;
  select array_agg(private.name_of(x.writer) order by x.at desc, x.writer) into names
  from (select c.writer, max(c.created_at) as at from public.comments c
        where c.owner = new.owner and c.run_id = new.run_id and not c.seen and c.writer <> c.owner
          and not exists (select 1 from public.comment_reports y where y.comment_id = c.id and y.reporter = new.owner) group by c.writer) x;
  perform private.tell(new.owner, private.names_text(names, 2) || ' commented on your run', '{dist} · ' || to_char(r.date, 'Mon FMDD'),
    jsonb_build_object('kind', 'comment', 'run', new.run_id), 'c-' || new.run_id, private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km))::float8);
  return null;
exception when others then raise warning 'notify: %', sqlerrm; return null;
end $$;

create trigger tell after insert on public.comments              for each row execute function private.tell_comment();

commit;
