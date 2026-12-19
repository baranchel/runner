# Coach Targets (RA-54) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Subagents: Sonnet or better, never Haiku.

**Goal:** A coach sets, changes and removes targets for a trainee, who gets them as normal targets.

**Architecture:** A coach's target is a row in the trainee's own `targets` table with `set_by` = the coach, so sync, progress, medals and offline use stay as they are. Coaches write only through two `security definer` functions; a trigger keeps the app from changing the coach's part. Progress is computed on both phones by the same `standing()`, from the same runs and the trainee's week start.

**Tech Stack:** Supabase (SQL functions, triggers), expo-sqlite + outbox, Zustand, Expo / React Native. No new package, no new build.

**Spec:** `docs/superpowers/specs/2026-12-19-coach-targets-design.md`

**Tested while planning (scratch folder, 2026-12-19):** `coach-targets.sql` (new), `coach.sql`, `friends.sql`, `people-links.sql` and `routes.sql` pass on a local Postgres (pglite), both on the new `schema.sql` and on today's schema + migration. Nine faults planted on purpose were all caught. With every app change below, `npx tsc --noEmit` is clean, all 33 self-checks pass and the iOS bundle builds. **Not tested:** the real Supabase project, upgrading a phone's existing SQLite file, two saves at the very same moment, and any screen on a phone.

**Rules for this branch**
- Branch `feature/coach-targets`. Nothing is committed until Bar has seen each commit's files and message and said OK (Task 5). No AI attribution in commit messages. No push without Bar.
- The tested drafts were in a folder next to this plan, deleted after they were applied. **The code in the repo is the truth:** after the review it got `wasReached()`, a form that only closes itself, a sync when a link ends, and notices marked as seen only after a sync, which the blocks below don't show.

## Files

| File | What it is for |
|---|---|
| `supabase/schema.sql`, `supabase/migrations/2026-12-19-coach-targets.sql` | two columns, the guard, the two functions, what a coach reads |
| `supabase/tests/coach-targets.sql` (new), `supabase/tests/coach.sql` | who may do what; the new fields |
| `src/targets/targets.ts`, `words.ts`, `suggest.ts` | card states, what Save sends, texts, suggestions for a trainee |
| `src/coach/coach.ts`, `src/api/coach.ts`, `src/store/useCoachStore.ts` | targets and week start of a trainee; save and remove |
| `src/store/useTargetStore.ts`, `src/db/queries.ts`, `src/db/schema.ts` | the trainee's side: synced columns, no edits, notice seen |
| `src/friends/friends.ts` | the bell counts new targets |
| `src/components/TraineeTargets.tsx` (new), `app/trainee/[tid].tsx` | section Targets on the trainee's page |
| `app/targets/edit.tsx` | the same form for a trainee's target |
| `src/components/TargetCard.tsx`, `TargetsList.tsx`, `app/friends/waiting.tsx`, `Person.tsx` | "From Dana", Remove only, New targets under the bell, the request text |
| `app/(tabs)/_layout.tsx`, `app/(tabs)/people/index.tsx` | the dot; the week start saved once |

---

### Task 1: Database

- [ ] **Step 1: Copy the files**

```bash
D=docs/superpowers/plans/2026-12-19-coach-targets-drafts
cp $D/migration.sql supabase/migrations/2026-12-19-coach-targets.sql
cp $D/coach-targets.sql supabase/tests/coach-targets.sql
git apply $D/database.patch     # supabase/schema.sql, supabase/tests/coach.sql
```

- [ ] **Step 2: Read the migration against the spec** (section Data). In full:

```sql
-- RA-54: a coach sets targets for a trainee. Run once in the Supabase SQL Editor, then publish the app update.
begin;

-- RA-54: who set it (null = the user) and whether the trainee has seen it. Coaches write only through set_coach_target / remove_coach_target.
alter table public.targets
  add column set_by uuid references auth.users on delete set null,
  add column notice text check (notice in ('new', 'changed'));
create index targets_set_by on public.targets (set_by) where set_by is not null;

-- What the app itself may change on a coach's target: position, celebrated_on, ended_on, deleted, and marking the notice as seen.
-- The functions below run as their owner, so this leaves them alone.
create function private.guard_target() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    if new.set_by is null then new.notice := null; end if;  -- also when the coach's account is deleted
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.set_by := null; new.notice := null;
    return new;
  end if;
  new.set_by := old.set_by;
  if new.notice is not null then new.notice := old.notice; end if;
  if old.set_by is not null then
    new.kind := old.kind; new.period := old.period; new.repeats := old.repeats; new.goal_km := old.goal_km;
    new.goal_runs := old.goal_runs; new.goal_sec := old.goal_sec; new.starts_on := old.starts_on; new.due_on := old.due_on;
  end if;
  return new;
end $$;
create trigger guard before insert or update on public.targets for each row execute function private.guard_target();

-- Coaches also get the measured fastest stretches, so a timed target shows the same on both phones.
create or replace function private.coached_run(r public.runs) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'healthkit_uuid', null::text, 'type_id', r.type_id,
    'name', private.edited(r.edits, 'name', to_jsonb(r.name)),
    'date', r.date, 'started_at', r.started_at,
    'distance_km', private.edited(r.edits, 'distanceKm', to_jsonb(r.distance_km)),
    'time_sec', private.edited(r.edits, 'timeSec', to_jsonb(r.time_sec)),
    'avg_hr', private.edited(r.edits, 'avgHr', to_jsonb(r.avg_hr)),
    'max_hr', private.edited(r.edits, 'maxHr', to_jsonb(r.max_hr)),
    'min_hr', private.edited(r.edits, 'minHr', to_jsonb(r.min_hr)),
    'elev_gain', private.edited(r.edits, 'elevGain', to_jsonb(r.elev_gain)),
    'cadence', r.cadence, 'stride_m', r.stride_m, 'calories', r.calories, 'source', r.source, 'notes', r.notes,
    'splits', r.splits, 'splits_mi', r.splits_mi, 'segments', r.segments, 'hr_hist', r.hr_hist, 'hr_curve', r.hr_curve,
    'shoe_id', r.shoe_id, 'sub_type', r.sub_type, 'weather', r.weather,
    'needs_type', false, 'bests', r.bests,
    -- only that these two were corrected (their values are above): the measured stretches don't count then (timeForKm)
    'edits', (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.edits) e where e.key in ('distanceKm', 'timeSec')))
$$;

-- + the trainee's week start and the targets this coach set
create or replace function public.trainee_data(trainee_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.coaches(auth.uid(), trainee_id) then
    jsonb_build_object(
      'maps', private.sees_routes(auth.uid(), trainee_id),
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
      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id),
      'weekStart', (select p.week_start from public.profiles p where p.user_id = trainee_id),
      -- only what this coach set; deleted / ended_on = the trainee removed it
      'targets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'period', t.period, 'repeats', t.repeats,
                    'goal_km', t.goal_km, 'goal_runs', t.goal_runs, 'goal_sec', t.goal_sec, 'starts_on', t.starts_on, 'due_on', t.due_on,
                    'ended_on', t.ended_on, 'position', t.position, 'celebrated_on', t.celebrated_on, 'deleted', t.deleted) order by t.position), '[]')
                  from public.targets t where t.user_id = trainee_id and t.set_by = auth.uid()))
  end
$$;

-- ─── Coach targets (RA-54) ───────────────────────────────────────────────────
-- Check after any change here: supabase/tests/coach-targets.sql

-- Coaching ended, whichever way: the trainee keeps the targets as their own.
create function private.keep_targets() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.targets t set set_by = null, notice = null where t.user_id = old.trainee and t.set_by = old.coach;
  return null;
end $$;
create trigger keep_targets after delete on public.coachings for each row execute function private.keep_targets();

-- The day a target stops: never before the trainee's latest run, or its medal would be lost (time zones).
create function private.stop_day(who uuid) returns date
language sql stable set search_path = '' as $$
  select greatest(current_date, (select max(r.date) from public.runs r where r.user_id = who))
$$;

-- Creates a target, or changes the coach's own one with the same id (also a retry). replaces = the reached one it takes over from.
-- 'ok' · 'full' (20 already) · 'gone' (not my trainee, or not my target any more). Same rules as problem() in src/targets/targets.ts.
create function public.set_coach_target(trainee_id uuid, target jsonb, replaces uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := auth.uid();
  g   public.targets := jsonb_populate_record(null::public.targets, target);
  old public.targets;
  pos double precision;
begin
  -- locked: coaching can't end in between, and two saves can't pass the limit together
  perform 1 from public.coachings c where c.coach = me and c.trainee = trainee_id and c.accepted_at is not null for update;
  if not found then return 'gone'; end if;

  if (g.id is not null and case g.kind
        when 'run' then g.period is null and not coalesce(g.repeats, false) and g.goal_runs is null
          and (g.goal_km is not null or g.goal_sec is not null) and (g.goal_km is null or g.goal_sec is null or g.goal_km >= 1)
        when 'km' then g.period is not null and g.goal_km is not null and g.goal_runs is null and g.goal_sec is null and g.due_on is null
        when 'runs' then g.period is not null and g.goal_runs is not null and g.goal_km is null and g.goal_sec is null and g.due_on is null
      end
      and coalesce(g.goal_km > 0 and g.goal_km <= 10000, true) and coalesce(g.goal_runs between 1 and 366, true)
      and coalesce(g.goal_sec between 1 and 86400, true) and coalesce(g.due_on >= current_date - 1, true)) is not true then
    raise exception 'bad target' using errcode = 'check_violation';
  end if;

  select * into old from public.targets t where t.id = g.id for update;
  if found then
    if old.user_id <> trainee_id or old.set_by is distinct from me or old.deleted or old.ended_on is not null then return 'gone'; end if;
    if (g.starts_on = old.starts_on or g.starts_on between current_date - 1 and current_date + 1) is not true then
      raise exception 'bad start' using errcode = 'check_violation';
    end if;
    update public.targets t set kind = g.kind, period = g.period, repeats = coalesce(g.repeats, false), goal_km = g.goal_km, goal_runs = g.goal_runs,
      goal_sec = g.goal_sec, due_on = g.due_on, starts_on = g.starts_on, celebrated_on = g.celebrated_on,
      notice = case when old.notice = 'new' then 'new'
        when (old.kind, old.period, old.repeats, old.goal_km, old.goal_runs, old.goal_sec, old.due_on, old.starts_on) is not distinct from
          (g.kind, g.period, coalesce(g.repeats, false), g.goal_km, g.goal_runs, g.goal_sec, g.due_on, g.starts_on) then old.notice
        else 'changed' end
    where t.id = g.id;
    return 'ok';
  end if;

  if (g.starts_on between current_date - 1 and current_date + 1) is not true then
    raise exception 'bad start' using errcode = 'check_violation';
  end if;
  if replaces is not null then
    update public.targets t set ended_on = private.stop_day(trainee_id), set_by = null, notice = null
    where t.id = replaces and t.user_id = trainee_id and t.set_by = me and not t.deleted and t.ended_on is null returning t.position into pos;
    if not found then return 'gone'; end if;
  else
    if (select count(*) from public.targets t where t.user_id = trainee_id and t.set_by = me) >= 20 then return 'full'; end if;
    select coalesce(max(t.position), 0) + 1 into pos from public.targets t where t.user_id = trainee_id and not t.deleted;
  end if;
  insert into public.targets (id, user_id, kind, period, repeats, goal_km, goal_runs, goal_sec, starts_on, due_on, position, celebrated_on, set_by, notice)
  values (g.id, trainee_id, g.kind, g.period, coalesce(g.repeats, false), g.goal_km, g.goal_runs, g.goal_sec, g.starts_on, g.due_on, pos, g.celebrated_on, me,
    case when replaces is null then 'new' else 'changed' end);
  return 'ok';
end $$;

-- Off the coach's page. keep = it was reached: it only stops, and the trainee keeps the medals.
-- One the trainee removed already stays as they left it. false = nothing of mine there.
create function public.remove_coach_target(trainee_id uuid, target_id uuid, keep boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.targets t set set_by = null, notice = null,
    ended_on = case when keep and not t.deleted then coalesce(t.ended_on, private.stop_day(trainee_id)) else t.ended_on end,
    deleted = t.deleted or (not keep and t.ended_on is null)
  where t.id = target_id and t.user_id = trainee_id and t.set_by = auth.uid() and private.coaches(auth.uid(), trainee_id);
  return found;
end $$;

revoke execute on function public.set_coach_target(uuid, jsonb, uuid), public.remove_coach_target(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_coach_target(uuid, jsonb, uuid), public.remove_coach_target(uuid, uuid, boolean) to authenticated;

commit;
```

What to know:
- The guard looks at `current_user`: the app writes as `authenticated`, the two functions as their owner.
- `stop_day()`: a trainee can be a day ahead of the server, and a target stopped before its last run would lose that medal.
- `remove_coach_target()` on a target the trainee already removed only takes it off the coach's page.

- [ ] **Step 3: See that `schema.sql` and the migration say the same.** The changes in `schema.sql` and `coach.sql`:

```diff
diff --git a/supabase/schema.sql b/supabase/schema.sql
index 9eb833e..af24b50 100644
--- a/supabase/schema.sql
+++ b/supabase/schema.sql
@@ -201,10 +201,13 @@ create table public.targets (
   position      double precision not null default 0,   -- lowest = main target
   celebrated_on date,                             -- date of the last reaching run already celebrated
   deleted       boolean not null default false,   -- a flag, so other phones learn about it
+  set_by        uuid references auth.users on delete set null,   -- RA-54: the coach who set it; null = the user. Written only by the coach functions
+  notice        text check (notice in ('new', 'changed')),       -- RA-54: a coach's change the user hasn't seen yet
   updated_at    timestamptz not null default now(),
   check ((kind = 'run') = (period is null))
 );
 create index targets_user_updated on public.targets (user_id, updated_at);
+create index targets_set_by on public.targets (set_by) where set_by is not null;
 grant select, insert, update, delete on public.targets to authenticated;
 alter table public.targets enable row level security;
 create policy "own rows" on public.targets for all to authenticated
@@ -217,6 +220,29 @@ create trigger touch before insert or update on public.targets for each row exec
 -- Helpers live in `private`: the app has no access to that schema, only the public functions below use it.
 create schema private;
 
+-- What the app itself may change on a coach's target: position, celebrated_on, ended_on, deleted, and marking the notice as seen.
+-- The functions below run as their owner, so this leaves them alone.
+create function private.guard_target() returns trigger
+language plpgsql set search_path = '' as $$
+begin
+  if current_user <> 'authenticated' then
+    if new.set_by is null then new.notice := null; end if;  -- also when the coach's account is deleted
+    return new;
+  end if;
+  if tg_op = 'INSERT' then
+    new.set_by := null; new.notice := null;
+    return new;
+  end if;
+  new.set_by := old.set_by;
+  if new.notice is not null then new.notice := old.notice; end if;
+  if old.set_by is not null then
+    new.kind := old.kind; new.period := old.period; new.repeats := old.repeats; new.goal_km := old.goal_km;
+    new.goal_runs := old.goal_runs; new.goal_sec := old.goal_sec; new.starts_on := old.starts_on; new.due_on := old.due_on;
+  end if;
+  return new;
+end $$;
+create trigger guard before insert or update on public.targets for each row execute function private.guard_target();
+
 -- One row per pair, whoever asked first. accepted_at null = request waiting.
 -- shares = what that side lets the other see (null = not chosen: nothing; always so for a trainee towards their coach); the allowed names are the ones private.shared_run() knows.
 create table public.friendships (
@@ -655,7 +681,9 @@ language sql immutable set search_path = '' as $$
     'cadence', r.cadence, 'stride_m', r.stride_m, 'calories', r.calories, 'source', r.source, 'notes', r.notes,
     'splits', r.splits, 'splits_mi', r.splits_mi, 'segments', r.segments, 'hr_hist', r.hr_hist, 'hr_curve', r.hr_curve,
     'shoe_id', r.shoe_id, 'sub_type', r.sub_type, 'weather', r.weather,
-    'needs_type', false, 'edits', '{}'::jsonb)
+    'needs_type', false, 'bests', r.bests,
+    -- only that these two were corrected (their values are above): the measured stretches don't count then (timeForKm)
+    'edits', (select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(r.edits) e where e.key in ('distanceKm', 'timeSec')))
 $$;
 
 -- The trainee's runs a coach may see: from their start date on.
@@ -750,7 +778,13 @@ language sql stable security definer set search_path = '' as $$
                 from (select k.run_id, count(*) as n, bool_or(k.giver = auth.uid()) as mine from public.kudos k
                       where k.owner = trainee_id and k.run_id in (select r.id from private.trainee_runs(trainee_id) r)
                       group by k.run_id) x),
-      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id))
+      'zoneStarts', (select p.zone_starts from public.profiles p where p.user_id = trainee_id),
+      'weekStart', (select p.week_start from public.profiles p where p.user_id = trainee_id),
+      -- only what this coach set; deleted / ended_on = the trainee removed it
+      'targets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'period', t.period, 'repeats', t.repeats,
+                    'goal_km', t.goal_km, 'goal_runs', t.goal_runs, 'goal_sec', t.goal_sec, 'starts_on', t.starts_on, 'due_on', t.due_on,
+                    'ended_on', t.ended_on, 'position', t.position, 'celebrated_on', t.celebrated_on, 'deleted', t.deleted) order by t.position), '[]')
+                  from public.targets t where t.user_id = trainee_id and t.set_by = auth.uid()))
   end
 $$;
 
@@ -834,3 +868,94 @@ grant execute on function
   public.routes_missing(), public.save_routes(jsonb), public.answer_maps(uuid[], uuid[]),
   public.trainee_routes(uuid, uuid[]), public.trainee_track(uuid, uuid)
   to authenticated;
+
+-- ─── Coach targets (RA-54) ───────────────────────────────────────────────────
+-- Check after any change here: supabase/tests/coach-targets.sql
+
+-- Coaching ended, whichever way: the trainee keeps the targets as their own.
+create function private.keep_targets() returns trigger
+language plpgsql security definer set search_path = '' as $$
+begin
+  update public.targets t set set_by = null, notice = null where t.user_id = old.trainee and t.set_by = old.coach;
+  return null;
+end $$;
+create trigger keep_targets after delete on public.coachings for each row execute function private.keep_targets();
+
+-- The day a target stops: never before the trainee's latest run, or its medal would be lost (time zones).
+create function private.stop_day(who uuid) returns date
+language sql stable set search_path = '' as $$
+  select greatest(current_date, (select max(r.date) from public.runs r where r.user_id = who))
+$$;
+
+-- Creates a target, or changes the coach's own one with the same id (also a retry). replaces = the reached one it takes over from.
+-- 'ok' · 'full' (20 already) · 'gone' (not my trainee, or not my target any more). Same rules as problem() in src/targets/targets.ts.
+create function public.set_coach_target(trainee_id uuid, target jsonb, replaces uuid default null) returns text
+language plpgsql security definer set search_path = '' as $$
+declare
+  me  uuid := auth.uid();
+  g   public.targets := jsonb_populate_record(null::public.targets, target);
+  old public.targets;
+  pos double precision;
+begin
+  -- locked: coaching can't end in between, and two saves can't pass the limit together
+  perform 1 from public.coachings c where c.coach = me and c.trainee = trainee_id and c.accepted_at is not null for update;
+  if not found then return 'gone'; end if;
+
+  if (g.id is not null and case g.kind
+        when 'run' then g.period is null and not coalesce(g.repeats, false) and g.goal_runs is null
+          and (g.goal_km is not null or g.goal_sec is not null) and (g.goal_km is null or g.goal_sec is null or g.goal_km >= 1)
+        when 'km' then g.period is not null and g.goal_km is not null and g.goal_runs is null and g.goal_sec is null and g.due_on is null
+        when 'runs' then g.period is not null and g.goal_runs is not null and g.goal_km is null and g.goal_sec is null and g.due_on is null
+      end
+      and coalesce(g.goal_km > 0 and g.goal_km <= 10000, true) and coalesce(g.goal_runs between 1 and 366, true)
+      and coalesce(g.goal_sec between 1 and 86400, true) and coalesce(g.due_on >= current_date - 1, true)) is not true then
+    raise exception 'bad target' using errcode = 'check_violation';
+  end if;
+
+  select * into old from public.targets t where t.id = g.id for update;
+  if found then
+    if old.user_id <> trainee_id or old.set_by is distinct from me or old.deleted or old.ended_on is not null then return 'gone'; end if;
+    if (g.starts_on = old.starts_on or g.starts_on between current_date - 1 and current_date + 1) is not true then
+      raise exception 'bad start' using errcode = 'check_violation';
+    end if;
+    update public.targets t set kind = g.kind, period = g.period, repeats = coalesce(g.repeats, false), goal_km = g.goal_km, goal_runs = g.goal_runs,
+      goal_sec = g.goal_sec, due_on = g.due_on, starts_on = g.starts_on, celebrated_on = g.celebrated_on,
+      notice = case when old.notice = 'new' then 'new'
+        when (old.kind, old.period, old.repeats, old.goal_km, old.goal_runs, old.goal_sec, old.due_on, old.starts_on) is not distinct from
+          (g.kind, g.period, coalesce(g.repeats, false), g.goal_km, g.goal_runs, g.goal_sec, g.due_on, g.starts_on) then old.notice
+        else 'changed' end
+    where t.id = g.id;
+    return 'ok';
+  end if;
+
+  if (g.starts_on between current_date - 1 and current_date + 1) is not true then
+    raise exception 'bad start' using errcode = 'check_violation';
+  end if;
+  if replaces is not null then
+    update public.targets t set ended_on = private.stop_day(trainee_id), set_by = null, notice = null
+    where t.id = replaces and t.user_id = trainee_id and t.set_by = me and not t.deleted and t.ended_on is null returning t.position into pos;
+    if not found then return 'gone'; end if;
+  else
+    if (select count(*) from public.targets t where t.user_id = trainee_id and t.set_by = me) >= 20 then return 'full'; end if;
+    select coalesce(max(t.position), 0) + 1 into pos from public.targets t where t.user_id = trainee_id and not t.deleted;
+  end if;
+  insert into public.targets (id, user_id, kind, period, repeats, goal_km, goal_runs, goal_sec, starts_on, due_on, position, celebrated_on, set_by, notice)
+  values (g.id, trainee_id, g.kind, g.period, coalesce(g.repeats, false), g.goal_km, g.goal_runs, g.goal_sec, g.starts_on, g.due_on, pos, g.celebrated_on, me,
+    case when replaces is null then 'new' else 'changed' end);
+  return 'ok';
+end $$;
+
+-- Off the coach's page. keep = it was reached: it only stops, and the trainee keeps the medals.
+-- One the trainee removed already stays as they left it. false = nothing of mine there.
+create function public.remove_coach_target(trainee_id uuid, target_id uuid, keep boolean) returns boolean
+language plpgsql security definer set search_path = '' as $$
+begin
+  update public.targets t set set_by = null, notice = null,
+    ended_on = case when keep and not t.deleted then coalesce(t.ended_on, private.stop_day(trainee_id)) else t.ended_on end,
+    deleted = t.deleted or (not keep and t.ended_on is null)
+  where t.id = target_id and t.user_id = trainee_id and t.set_by = auth.uid() and private.coaches(auth.uid(), trainee_id);
+  return found;
+end $$;
+
+revoke execute on function public.set_coach_target(uuid, jsonb, uuid), public.remove_coach_target(uuid, uuid, boolean) from public, anon, authenticated;
+grant execute on function public.set_coach_target(uuid, jsonb, uuid), public.remove_coach_target(uuid, uuid, boolean) to authenticated;
diff --git a/supabase/tests/coach.sql b/supabase/tests/coach.sql
index 8522c5f..23fd9dc 100644
--- a/supabase/tests/coach.sql
+++ b/supabase/tests/coach.sql
@@ -64,17 +64,17 @@ begin
   assert jsonb_array_length(j -> 'runs') = 2, 'the run before the start date is hidden';
   run := j -> 'runs' -> 1;
   assert run ->> 'id' = r1::text and j -> 'runs' -> 0 ->> 'id' = r2::text, 'newest first';
-  assert (run ->> 'distance_km')::float8 = 10.5 and run -> 'max_hr' = 'null' and run ->> 'name' = 'Easy one' and run -> 'edits' = '{}',
-    'edits applied, never sent';
+  assert (run ->> 'distance_km')::float8 = 10.5 and run -> 'max_hr' = 'null' and run ->> 'name' = 'Easy one' and run -> 'edits' = '{"distanceKm": 10.5}',
+    'edits applied; only that the distance was corrected is told';
   assert run ->> 'notes' = 'secret note' and (run ->> 'calories')::float8 = 600 and run -> 'weather' ->> 'tempC' = '20'
     and run -> 'splits' -> 0 ->> 'avgHr' = '149' and run -> 'hr_hist' ->> '180' = '40' and run ->> 'shoe_id' = shoe::text, 'every running field';
   select array_agg(k order by k collate "C") into keys from jsonb_object_keys(run) k;
-  assert keys = array['avg_hr', 'cadence', 'calories', 'date', 'distance_km', 'edits', 'elev_gain', 'healthkit_uuid', 'hr_curve', 'hr_hist',
+  assert keys = array['avg_hr', 'bests', 'cadence', 'calories', 'date', 'distance_km', 'edits', 'elev_gain', 'healthkit_uuid', 'hr_curve', 'hr_hist',
     'id', 'max_hr', 'min_hr', 'name', 'needs_type', 'notes', 'segments', 'shoe_id', 'source', 'splits', 'splits_mi', 'started_at',
     'stride_m', 'sub_type', 'time_sec', 'type_id', 'weather'], format('run fields %s', keys);
   assert j -> 'zoneStarts' = '[120,140,160,180]' and jsonb_array_length(j -> 'types') = 7 and j -> 'shoes' -> 0 ->> 'model' = 'Pegasus', 'types, shoes, zones';
   select array_agg(k order by k collate "C") into keys from jsonb_object_keys(j) k;
-  assert keys = array['kudos', 'maps', 'runs', 'shoes', 'types', 'zoneStarts'], 'nothing else of the trainee';
+  assert keys = array['kudos', 'maps', 'runs', 'shoes', 'targets', 'types', 'weekStart', 'zoneStarts'], 'nothing else of the trainee';
   assert public.friend_run(ann, r1) is null, 'coaching does not open the friend functions';
 
   -- direct reads
```

- [ ] **Step 4: Run the tests on a local Postgres.** In a scratch folder outside the repo: `npm init -y`, `npm install @electric-sql/pglite@0.2`, then copy there: `$D/run.mjs`, the five files of `supabase/tests/`, the new schema as `schema.new.sql`, the migration as `migration.sql`, and `git show main:supabase/schema.sql` as `old.sql`.

Run: `node run.mjs` — expected: 10 lines ending in `ok`.
Run: `node run.mjs --faults` — expected: 9 lines with `caught:`, none with `MISSED`.

### Task 2: Logic, stores, sync

- [ ] **Step 1: Apply only the self-checks and see them fail**

```bash
git apply --include='*.check.ts' $D/logic.patch
node src/targets/targets.check.ts
```
Expected: FAIL, `targets.ts` does not provide an export named `coachCanEdit`.

- [ ] **Step 2: Apply the rest**

```bash
git apply --exclude='*.check.ts' $D/logic.patch
```

```diff
diff --git a/src/api/coach.ts b/src/api/coach.ts
index 7e3c925..a5c65c1 100644
--- a/src/api/coach.ts
+++ b/src/api/coach.ts
@@ -1,6 +1,7 @@
 // RA-49: every call about coaching. The server (supabase/schema.sql → Coach) decides who sees what;
 // nothing here is written to SQLite. null = offline, timed out or refused.
 import type { CoachHome, TraineeData } from '../coach/coach'
+import type { TargetRow } from '../targets/targets'
 import { call } from './friends'
 
 /** 'coach' = they had already approved. */
@@ -13,3 +14,9 @@ export const removeCoaching = (coach: string, trainee: string) => call<null>('re
 export const coachHome = (weekFrom: string) => call<CoachHome>('coach_home', { week_from: weekFrom })
 /** data null = not (or no longer) their coach. */
 export const traineeData = (trainee: string) => call<TraineeData | null>('trainee_data', { trainee_id: trainee })
+/** RA-54. replaces = the reached target it takes over from. 'gone' = not my trainee, or not my target any more. */
+export const setCoachTarget = (trainee: string, target: TargetRow, replaces: string | null) =>
+  call<'ok' | 'full' | 'gone'>('set_coach_target', { trainee_id: trainee, target, replaces })
+/** keep = it was reached: it stops and the trainee keeps the medals. */
+export const removeCoachTarget = (trainee: string, target: string, keep: boolean) =>
+  call<boolean>('remove_coach_target', { trainee_id: trainee, target_id: target, keep })
diff --git a/src/coach/coach.check.ts b/src/coach/coach.check.ts
index 21f62d0..94c22e1 100644
--- a/src/coach/coach.check.ts
+++ b/src/coach/coach.check.ts
@@ -1,5 +1,6 @@
 // Run: node src/coach/coach.check.ts
 import type { RunRow } from '../db/merge.ts'
+import { timeForKm } from '../achievements/badges.ts'
 import type { Run } from '../types/index.ts'
 import { fromServer, hasNew, lastRunText, monthYear, weekFrom, isNewRun, matches, newestAt, summary, traineeList, withTraineeKudos, type Trainee } from './coach.ts'
 
@@ -76,4 +77,9 @@ eq([lastRunText({ lastDay: '2026-06-10', lastLabel: 'Intervals' }, today), lastR
 const none = { runs: [], types: [], shoes: [], zoneStarts: null }
 eq([fromServer(none, new Date()).maps, fromServer({ ...none, maps: true }, new Date()).maps], [false, true], 'maps only once they were told')
 
+// targets (RA-54): a 5K gives the trainee's own result, measured or corrected
+const five = (more: Partial<RunRow>) => timeForKm(fromServer({ ...none, runs: [{ ...row('x', '2026-06-10', 10, 3000), bests: { '5': 1480 }, ...more }] }, new Date()).runs[0], 5)
+eq([five({}), five({ edits: { timeSec: 3000 } })], [1480, 1500], 'the measured stretch; a corrected run counts its average')
+eq([fromServer(none, new Date()).targets, fromServer(none, new Date()).weekStart, fromServer({ ...none, weekStart: 0 }, new Date()).weekStart], [[], null, 0], 'an older server; Sunday is not "never chosen"')
+
 console.log('coach checks passed')
diff --git a/src/coach/coach.ts b/src/coach/coach.ts
index 161912c..18aff3d 100644
--- a/src/coach/coach.ts
+++ b/src/coach/coach.ts
@@ -2,6 +2,7 @@
 import { rowToRun, type RunRow } from '../db/merge.ts'
 import type { Person } from '../friends/friends.ts'
 import type { ColorKey } from '../shoes/shoes.ts'
+import type { TargetRow } from '../targets/targets.ts'
 import { effectiveAll, fartlekIds } from '../subtypes/subtypes.ts'
 import type { Run, RunType, SubType } from '../types/index.ts'
 import { effectiveHrMax } from '../utils/profile.ts'
@@ -29,6 +30,8 @@ export interface TraineeData {
   zoneStarts: Starts | null
   kudos?: Record<string, RunKudos>          // by run id; only runs that have some
   maps?: boolean                            // they were told that I see maps; missing from an older server
+  targets?: TargetRow[]                     // RA-54: only those I set; missing from an older server
+  weekStart?: WeekStart | null              // null = never chosen on their phone
 }
 
 /** One trainee's runs and what the run screen needs to show them. Memory only, never the run store. */
@@ -37,6 +40,8 @@ export interface TraineeSet {
   eff: Record<string, SubType | null>  // saved ?? detected sub-types, worked out once per load
   kudos: Record<string, RunKudos>
   maps: boolean
+  targets: TargetRow[]
+  weekStart: WeekStart | null
 }
 
 export function fromServer(d: TraineeData, today: Date): TraineeSet {
@@ -44,7 +49,7 @@ export function fromServer(d: TraineeData, today: Date): TraineeSet {
   const types: RunType[] = d.types.map(t => ({ ...t, defaultShoeId: null }))
   return {
     runs, types, typeMap: Object.fromEntries(types.map(t => [t.id, t])), shoes: d.shoes, eff: effectiveAll(runs, fartlekIds(types)), kudos: d.kudos ?? {},  // none from a server without the people-links migration
-    maps: d.maps ?? false,
+    maps: d.maps ?? false, targets: d.targets ?? [], weekStart: d.weekStart ?? null,
     // a trainee whose phone never saved zone starts: the default method on their runs' HRmax
     starts: d.zoneStarts ?? zoneStarts(null, effectiveHrMax(null, runs, today)),
   }
diff --git a/src/db/queries.ts b/src/db/queries.ts
index cc70b04..f1952b8 100644
--- a/src/db/queries.ts
+++ b/src/db/queries.ts
@@ -22,7 +22,7 @@ const COLS: Record<Table, readonly string[]> = {
   shoes: ['id', 'brand', 'model', 'name', 'color', 'in_use_from', 'limit_km', 'extra_km', 'retired',
     'alert_level', 'card_dismissed', 'updated_at'],
   targets: ['id', 'kind', 'period', 'repeats', 'goal_km', 'goal_runs', 'goal_sec', 'starts_on', 'due_on', 'ended_on',
-    'position', 'celebrated_on', 'deleted', 'updated_at'],
+    'position', 'celebrated_on', 'set_by', 'notice', 'deleted', 'updated_at'],
 }
 
 // JS value → SQLite value: objects/arrays as JSON text, booleans as 0/1
diff --git a/src/db/schema.ts b/src/db/schema.ts
index f79b92a..c991b32 100644
--- a/src/db/schema.ts
+++ b/src/db/schema.ts
@@ -94,6 +94,10 @@ db.execSync(`CREATE TABLE IF NOT EXISTS targets (
   starts_on TEXT NOT NULL, due_on TEXT, ended_on TEXT, position REAL NOT NULL DEFAULT 0,
   celebrated_on TEXT, deleted INTEGER NOT NULL DEFAULT 0, updated_at TEXT
 );`)
+// RA-54: the coach who set a target, and whether the user has seen it.
+// Pull the targets again: an older app version may have pulled a coach's target and dropped these two.
+if (!hasColumn('targets', 'set_by')) db.execSync("ALTER TABLE targets ADD COLUMN set_by TEXT; DELETE FROM sync_state WHERE key = 'pulled:targets';")
+if (!hasColumn('targets', 'notice')) db.execSync('ALTER TABLE targets ADD COLUMN notice TEXT;')
 // GPS routes of the user's own runs. Never in the outbox; friends and coaches get theirs from uploadRoutes.ts. points '' = the run has none.
 db.execSync('CREATE TABLE IF NOT EXISTS routes (run_id TEXT PRIMARY KEY, points TEXT NOT NULL);')
 // Place name of the route ("Tel Aviv, Israel"). NULL = not looked up yet, '' = Apple knows none.
diff --git a/src/db/sync.check.ts b/src/db/sync.check.ts
index 28295f0..193fd73 100644
--- a/src/db/sync.check.ts
+++ b/src/db/sync.check.ts
@@ -90,6 +90,9 @@ eq(src('./queries.ts').match(/FROM runs (?!WHERE)/g), null, 'every read of runs
 // RA-23: targets sync, and a logout leaves none behind
 eq(src('./sync.ts').includes("'targets'"), true, 'targets are pulled')
 eq(src('./queries.ts').includes('DELETE FROM targets;'), true, 'logout clears the targets')
+// RA-54: who set a target reaches the phone, also when an older app pulled it before
+eq(src('./queries.ts').includes("'set_by', 'notice'"), true, 'set_by and notice are synced target columns')
+eq(src('./schema.ts').includes("key = 'pulled:targets'"), true, 'targets are pulled again after the update')
 // Routes show where someone lives: never in the outbox or the sync, gone after a logout
 eq(src('./queries.ts').includes('DELETE FROM routes;') && src('./queries.ts').includes('clearPictures()'), true, 'logout clears routes and map pictures')
 eq([src('./sync.ts'), src('../api/sync.ts')].some(x => /route/i.test(x)), false, 'routes never go through the sync or the outbox')
diff --git a/src/friends/friends.check.ts b/src/friends/friends.check.ts
index 00b51c3..5404634 100644
--- a/src/friends/friends.check.ts
+++ b/src/friends/friends.check.ts
@@ -74,6 +74,7 @@ eq([waiting(null, 0), waiting(null, 1), waiting(home, 0), waiting({ ...home, rec
 const askHome = { friends: [l(a, ['hr']), l(b, null, true), l(c, ['route'], false, true), l(d, null)], received: [], sent: [l(p('e', 'Eli'), []), l(p('f', 'Fay'), null)], kudos: [] }
 eq(mapLinks(askHome).map(x => [x.link.person.id, x.waiting]), [['a', false], ['c', false], ['e', true]], 'no coach, nobody without a choice; my own requests too')
 eq([waiting({ ...home, askMaps: true }, 0), waiting({ ...home, askMaps: false }, 0)], [true, false], 'the maps question lights the bell')
+eq([waiting(null, 0, 1), waiting(home, 0, 0)], [true, false], 'a new target lights the bell')
 eq([sharedSummary([]), sharedSummary(['route', 'hr'])], ['Basics only', 'Basics + 2 more'], 'sharing in short')
 
 // nothing extra shared → a run without extras
diff --git a/src/friends/friends.ts b/src/friends/friends.ts
index 295446a..e2b1158 100644
--- a/src/friends/friends.ts
+++ b/src/friends/friends.ts
@@ -81,9 +81,9 @@ export const mapLinks = (home: Home): { link: Link; waiting: boolean }[] => [
   ...home.friends.filter(l => l.shares != null && !l.coachesMe).map(link => ({ link, waiting: false })),
   ...home.sent.filter(l => l.shares != null && !l.coachesMe).map(link => ({ link, waiting: true })),
 ]
-/** Something is under the bell (and a dot on the People tab): requests, a choice to make, the maps question, new kudos. */
-export const waiting = (home: Home | null, coachRequests: number): boolean =>
-  coachRequests > 0 || (!!home && (!!home.askMaps || home.received.length + home.kudos.length + toChoose(home.friends).length > 0))
+/** Something is under the bell (and a dot on the People tab): requests, a choice to make, the maps question, new kudos, targets from a coach. */
+export const waiting = (home: Home | null, coachRequests: number, newTargets = 0): boolean =>
+  coachRequests + newTargets > 0 || (!!home && (!!home.askMaps || home.received.length + home.kudos.length + toChoose(home.friends).length > 0))
 /** "Basics" = date, distance, time, pace. */
 export const sharedSummary = (on: readonly Share[]): string => (on.length ? `Basics + ${on.length} more` : 'Basics only')
 /** What the sharing page shows for a friend. */
diff --git a/src/store/useCoachStore.ts b/src/store/useCoachStore.ts
index 527c99f..1d26c77 100644
--- a/src/store/useCoachStore.ts
+++ b/src/store/useCoachStore.ts
@@ -1,11 +1,13 @@
 // RA-49 coaching in memory only: trainees' runs never reach the runs tables, so they can't touch the coach's own
 // totals, badges or targets. Only `seen` (newest run start shown per trainee) is kept on this phone, for the new-run dots.
 import { create } from 'zustand'
-import { coachHome, traineeData } from '../api/coach'
+import { coachHome, removeCoachTarget, setCoachTarget, traineeData } from '../api/coach'
 import { setKudos } from '../api/friends'
 import { fromServer, weekFrom, withTraineeKudos, type CoachHome, type TraineeSet } from '../coach/coach'
 import { askRoutesAgain, dropRoutes } from '../coach/traineeRoutes'
 import { getMeta, setMeta } from '../db/queries'
+import { coachChange, standing, type Goal } from '../targets/targets'
+import { isoDate } from '../utils/profile'
 import { unitsNow } from './useProfileStore'
 
 type State = {
@@ -20,6 +22,10 @@ type State = {
   /** Shows at once, goes back if the server refuses. false = it went back; null = nothing to say: one is
    *  on its way for this run, or they aren't my trainee any more (the screen says so). */
   giveKudos: (id: string, run: string, on: boolean) => Promise<boolean | null>
+  /** RA-54. ids.id = the id a new target gets, the same for every try of one form. null = offline or refused. */
+  saveTarget: (id: string, g: Goal, ids: { id: string; editing?: string }) => Promise<'ok' | 'full' | 'gone' | null>
+  /** Reached before: the trainee keeps the medals. false = couldn't save. */
+  removeTarget: (id: string, target: string) => Promise<boolean>
   /** After removing a trainee: their runs leave memory. */
   drop: (id: string) => void
   reset: () => void
@@ -91,6 +97,31 @@ export const useCoachStore = create<State>((set, get) => ({
     return ok
   },
 
+  // Both read the trainee again first: whether the target was reached decides what happens to its medals.
+  saveTarget: async (id, g, ids) => {
+    const e = epoch
+    if (!(await get().loadTrainee(id))) return null
+    const t = get().trainees[id]
+    if (!t || t === 'gone') return 'gone'
+    const next = coachChange(t.targets, t.runs, g, ids, t.weekStart ?? unitsNow().weekStart, isoDate(new Date()))
+    if (!next) return 'gone'
+    const res = await setCoachTarget(id, next.target, next.replaces)
+    if (e !== epoch) return null
+    await get().loadTrainee(id)
+    return res ? res.data : null
+  },
+
+  removeTarget: async (id, target) => {
+    const e = epoch
+    if (!(await get().loadTrainee(id))) return false
+    const t = get().trainees[id], row = t && t !== 'gone' ? t.targets.find(x => x.id === target) : undefined
+    if (!t || t === 'gone' || !row) return true  // gone already
+    const res = await removeCoachTarget(id, target, standing(row, t.runs, t.weekStart ?? unitsNow().weekStart, isoDate(new Date())).medals.length > 0)
+    if (!res || e !== epoch) return false
+    await get().loadTrainee(id)
+    return true
+  },
+
   drop: id => { dropRoutes(id); set(s => { const { [id]: _, ...rest } = s.trainees; return { trainees: rest } }) },
 
   reset: () => { epoch++; dropRoutes(); set(EMPTY) },
diff --git a/src/store/useTargetStore.ts b/src/store/useTargetStore.ts
index dc51960..effd1b3 100644
--- a/src/store/useTargetStore.ts
+++ b/src/store/useTargetStore.ts
@@ -23,6 +23,8 @@ type State = {
   /** A Once target whose period is over: again in the current one. */
   retry: (id: string) => void
   makeMain: (id: string) => void
+  /** RA-54: the user saw what their coach set or changed. */
+  noticed: (ids: readonly string[]) => void
   celebrated: (items: readonly { id: string; date: string }[]) => void
 }
 
@@ -47,7 +49,7 @@ export const useTargetStore = create<State>((set, get) => {
     change: (id, g) => {
       guard(g)
       const t = row(id)
-      if (!t) return
+      if (!t || t.set_by) return   // a coach's target is the coach's to change
       if (now(t).medals.length) { close(t); insert(g, t.position) }
       else {
         const starts_on = startAfterEdit(t, g, today())
@@ -59,12 +61,17 @@ export const useTargetStore = create<State>((set, get) => {
     remove: id => { writeChange('targets', 'update', { id, deleted: true }); done() },
     retry: id => {
       const t = row(id)
-      if (!t) return
+      if (!t || t.set_by) return
       const next = silent({ ...t, starts_on: today() })
       writeChange('targets', 'update', { id, starts_on: next.starts_on, celebrated_on: next.celebrated_on })
       done()
     },
     makeMain: id => { writeChange('targets', 'update', { id, position: Math.min(...get().targets.map(t => t.position)) - 1 }); done() },
+    noticed: ids => {
+      if (!ids.length) return
+      for (const id of ids) writeChange('targets', 'update', { id, notice: null })
+      done()
+    },
     celebrated: items => {
       if (!items.length) return
       for (const x of items) writeChange('targets', 'update', { id: x.id, celebrated_on: x.date })
@@ -84,3 +91,6 @@ export function useTargets(): Standing[] {
   const targets = useTargetStore(s => s.targets), runs = useRunStore(s => s.runs), { weekStart } = useUnits(), day = today()
   return useMemo(() => standings(targets, runs, weekStart, day), [targets, runs, weekStart, day])
 }
+
+/** RA-54: how many targets a coach set or changed that the user hasn't seen (the bell and the People dot). */
+export const useNewTargets = (): number => useTargetStore(s => s.targets.filter(t => t.notice).length)
diff --git a/src/targets/suggest.ts b/src/targets/suggest.ts
index 9ed2c86..68df368 100644
--- a/src/targets/suggest.ts
+++ b/src/targets/suggest.ts
@@ -14,12 +14,14 @@ const base: Goal = { kind: 'km', period: null, repeats: true, goal_km: null, goa
 const toKm = (n: number, u: DistUnit) => (u === 'mi' ? miToKm(n) : n)
 const upTo = (n: number, step: number) => Math.ceil(n / step - 1e-9) * step
 
-export function suggestions(runs: readonly Run[], running: readonly Goal[], ws: WeekStart, today: string, u: DistUnit): Suggestion[] {
+/** who = first name of the trainee a coach sets it for (RA-54). */
+export function suggestions(runs: readonly Run[], running: readonly Goal[], ws: WeekStart, today: string, u: DistUnit, who?: string): Suggestion[] {
+  const your = who ? `${who}'s` : 'Your'
   const out: Suggestion[] = []
   if (runs.filter(r => r.date > addDays(today, -56) && r.date <= today).length < 4) {
     out.push({ goal: { ...base, kind: 'runs', period: 'week', goal_runs: 3 }, why: 'A good start' })
     out.push({ goal: { ...base, period: 'month', goal_km: toKm(u === 'mi' ? 30 : 50, u) }, why: 'A good start' })
-    if (!runs.some(r => r.distanceKm >= 5)) out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: 5 }, why: 'Your first 5K' })
+    if (!runs.some(r => r.distanceKm >= 5)) out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: 5 }, why: `${your} first 5K` })
   } else {
     const first = runs.reduce((m, r) => (r.date < m ? r.date : m), today)
     /** The usual amount of the last `n` full weeks / months, without those before the first run. */
@@ -28,7 +30,7 @@ export function suggestions(runs: readonly Run[], running: readonly Goal[], ws:
         .map(k => of(runs.filter(r => bucketKey(r.date, p, ws) === k)))) ?? 0
     const km = (rs: Run[]) => rs.reduce((a, r) => a + distIn(r.distanceKm, u), 0)
     const week = usual('week', 8, km), month = usual('month', 3, km), count = Math.round(usual('week', 8, rs => rs.length))
-    const why = (x: string, p: string) => `You usually run ${x} a ${p}`
+    const why = (x: string, p: string) => `${who ? `${who} usually runs` : 'You usually run'} ${x} a ${p}`
     if (week > 0) out.push({ goal: { ...base, period: 'week', goal_km: toKm(upTo(week * 1.1, week * 1.1 < 20 ? 1 : 5), u) }, why: why(`${Math.round(week)} ${u}`, 'week') })
     if (month > 0) out.push({ goal: { ...base, period: 'month', goal_km: toKm(upTo(month * 1.1, month * 1.1 < 100 ? 5 : 10), u) }, why: why(`${Math.round(month)} ${u}`, 'month') })
     if (count > 0 && count < 7) out.push({ goal: { ...base, kind: 'runs', period: 'week', goal_runs: count + 1 }, why: why(count === 1 ? 'once' : `${count} times`, 'week') })
@@ -38,7 +40,7 @@ export function suggestions(runs: readonly Run[], running: readonly Goal[], ws:
     const ts = year.flatMap(r => timeFor(r, k) ?? [])
     if (!ts.length) continue
     const best = Math.min(...ts), step = k === '21' ? 60 : 30
-    out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: BEST_KM[k], goal_sec: Math.floor((best * 0.975) / step) * step }, why: `Your best in a year is ${clock(best)}` })
+    out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: BEST_KM[k], goal_sec: Math.floor((best * 0.975) / step) * step }, why: `${your} best in a year is ${clock(best)}` })
   }
   const same = (a: Goal, b: Goal) => a.kind === b.kind && (a.kind === 'run'
     ? a.goal_km != null && b.goal_km != null && Math.abs(a.goal_km - b.goal_km) <= 0.01 && (a.goal_sec == null) === (b.goal_sec == null)
diff --git a/src/targets/targets.check.ts b/src/targets/targets.check.ts
index 6437de9..b2d1273 100644
--- a/src/targets/targets.check.ts
+++ b/src/targets/targets.check.ts
@@ -2,8 +2,8 @@
 import type { Run } from '../types/index.ts'
 import { BLANK, distField, parseTime, toForm, toGoal } from './form.ts'
 import { suggestions } from './suggest.ts'
-import { isActive, newMedal, problem, reachedList, standing, standings, startAfterEdit, type Goal, type TargetRow } from './targets.ts'
-import { eyebrow, leftText, meaning, medalName, medalText, nameOf, progressOf, titleOf } from './words.ts'
+import { coachCanEdit, coachChange, coachState, isActive, newMedal, problem, reachedList, standing, standings, startAfterEdit, type Goal, type TargetRow } from './targets.ts'
+import { coachText, eyebrow, leftText, meaning, medalName, medalText, nameOf, progressOf, setByText, titleOf } from './words.ts'
 
 function eq(actual: unknown, expected: unknown, msg: string) {
   const a = JSON.stringify(actual), e = JSON.stringify(expected)
@@ -146,4 +146,27 @@ eq(S([]).map(x => nameOf(x.goal, 'km')), ['3 runs a week', '50 km a month', 'Run
 eq(S([run('2026-03-01', 6, 2100)]).length, 2, 'had a 5K, few runs lately')
 eq(S([]).every(x => problem(x.goal, '2026-12-15') === null) && S(usual).every(x => problem(x.goal, '2026-12-15') === null), true, 'every suggestion can be saved')
 
+// ─── coach targets (RA-54) ───────────────────────────────────────────────────
+const coached = T({ goal_km: 60, set_by: 'c' }), today = '2026-12-15'
+const view = (t: TargetRow, runs: Run[], on = today) => { const x = at(t, runs, on); return [coachState(x), coachCanEdit(x), coachText(x, 'Noa')] }
+eq(view(T({ goal_km: 100 }), dec), ['running', true, '16 days left'], 'coach: running')
+eq(view(coached, dec), ['waiting', true, 'Reached on Dec 10 · Back on Jan 1'], 'coach: reached, waits for January')
+eq(view(coached, dec, '2027-01-02'), ['running', true, 'Reached once · 29 days left'], 'coach: again, with its count')
+eq(view(T({ goal_km: 60, repeats: false }), dec), ['done', false, 'Reached on Dec 10'], 'coach: reached for good, only Remove')
+eq(view(T({ goal_km: 100, repeats: false }), dec, '2027-01-02'), ['passed', true, 'Date passed'], 'coach: too late')
+eq([view(T({ goal_km: 60, deleted: true }), dec), view(T({ goal_km: 60, ended_on: today }), dec)], Array(2).fill(['removed', false, 'Removed by Noa']), 'coach: removed by the trainee')
+const who = [{ id: 'c', name: 'Dana Katz' }]
+eq([setByText(coached, who), setByText(coached, []), setByText(coached, who, 'Set by'), setByText(month, who)], ['From Dana', 'From your coach', 'Set by Dana', null], 'who set it')
+const goal90 = G({ kind: 'km', period: 'month', repeats: true, goal_km: 90 }), goal50 = { ...goal90, goal_km: 50 }
+const save = (list: TargetRow[], g: Goal, editing?: string) => { const c = coachChange(list, dec, g, { id: 'new', editing }, 1, today); return c && [c.target.id, c.target.goal_km, c.target.starts_on, c.target.celebrated_on, c.replaces] }
+eq(save([], goal90), ['new', 90, today, null, null], 'a new one')
+eq(save([], goal50), ['new', 50, today, '2026-12-10', null], 'reached already: no moment')
+const before = T({ id: 'a', goal_km: 100, starts_on: '2026-12-01' })
+eq(save([before], goal90, 'a'), ['a', 90, today, null, null], 'never reached: changed in place')
+eq(save([{ ...before, goal_km: 60 }], goal90, 'a'), ['new', 90, today, null, 'a'], 'reached before: replaced')
+eq(save([T({ id: 'new', goal_km: 50 })], goal90), ['new', 90, today, null, null], 'a retry changes the one that arrived, reached or not')
+eq(save([T({ id: 'new', goal_km: 50 })], goal90, 'a'), ['new', 90, today, null, null], 'also when it replaced another')
+eq([save([], goal90, 'a'), save([{ ...before, deleted: true }], goal90, 'a')], [null, null], "not the coach's any more")
+eq(suggestions(usual, [], 1, today, 'km', 'Noa').map(x => x.why).filter((_, i) => i === 0 || i === 3), ['Noa usually runs 20 km a week', "Noa's best in a year is 25:40"], 'suggestions for a trainee')
+
 console.log('targets.check: all passed')
diff --git a/src/targets/targets.ts b/src/targets/targets.ts
index c1b2c39..275071b 100644
--- a/src/targets/targets.ts
+++ b/src/targets/targets.ts
@@ -23,6 +23,9 @@ export interface TargetRow extends Goal {
   ended_on: string | null     // day it was stopped
   position: number            // lowest = main target
   celebrated_on: string | null  // date of the last reaching run already celebrated
+  set_by?: string | null      // RA-54: the coach who set it; null = the user
+  notice?: 'new' | 'changed' | null  // a coach's change the user hasn't seen yet
+  deleted?: boolean           // only in a coach's view (trainee_data): the trainee removed it
 }
 /** One time the target was reached: the run that did it and its period (one run: its own day). */
 export interface Medal { date: string; runId: string; from: string; to: string }
@@ -108,6 +111,31 @@ export const reachedList = (list: readonly Standing[]): Reached[] =>
     return { s, medal, last, back: last && s.state === 'running' && s.now ? addDays(medal.to, 1) : null }
   })).sort((a, b) => b.medal.date.localeCompare(a.medal.date))
 
+// ─── Coach targets (RA-54) ───────────────────────────────────────────────────
+
+/** waiting = a Repeat target reached in this period; removed = by the trainee. */
+export type CoachState = 'running' | 'waiting' | 'done' | 'passed' | 'removed'
+export const coachState = (s: Standing): CoachState =>
+  s.target.deleted || s.target.ended_on ? 'removed' : s.state === 'running' && s.now ? 'waiting' : s.state
+/** One reached for good is over: the coach can only remove it. */
+export const coachCanEdit = (s: Standing): boolean => ['running', 'waiting', 'passed'].includes(coachState(s))
+
+/** What a coach's Save sends. Never reached: changed in place. Reached before: a new one replaces it and the old one keeps its medals.
+ *  ids.id = the id a new target gets, the same on every try, so a retry after a timeout changes the one that did arrive.
+ *  null = the target isn't the coach's any more. */
+export function coachChange(
+  targets: readonly TargetRow[], runs: readonly Run[], g: Goal, ids: { id: string; editing?: string }, ws: WeekStart, today: string,
+): { target: TargetRow; replaces: string | null } | null {
+  const arrived = targets.find(t => t.id === ids.id), old = arrived ?? targets.find(t => t.id === ids.editing)
+  if (old ? old.deleted || old.ended_on : ids.editing) return null
+  const fresh = !old || (!arrived && standing(old, runs, ws, today).medals.length > 0)
+  const target: TargetRow = {
+    ...g, id: fresh ? ids.id : old.id, starts_on: fresh ? today : startAfterEdit(old, g, today), ended_on: null, position: old?.position ?? 0, celebrated_on: null,
+  }
+  // reached already when saved: no full-screen moment follows, like a personal target
+  return { target: { ...target, celebrated_on: standing(target, runs, ws, today).medals.at(-1)?.date ?? null }, replaces: fresh && old ? old.id : null }
+}
+
 /** The medal still to celebrate: the latest one, unless it (or a later day of its period) was celebrated already. */
 export function newMedal(s: Standing): Medal | null {
   const m = s.medals[s.medals.length - 1], seen = s.target.celebrated_on
diff --git a/src/targets/words.ts b/src/targets/words.ts
index 2b8e152..0471e7a 100644
--- a/src/targets/words.ts
+++ b/src/targets/words.ts
@@ -2,7 +2,8 @@
 import { badgeKm, badgeOf } from '../achievements/badges.ts'
 import { fmtDate, fmtDateFull, fmtMMSS } from '../utils/format.ts'
 import { distIn, type DistUnit } from '../utils/units.ts'
-import type { Goal, Medal, Reached, Standing } from './targets.ts'
+import { addDays } from '../insights/summary.ts'
+import { coachState, type Goal, type Medal, type Reached, type Standing, type TargetRow } from './targets.ts'
 
 const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
 const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1]
@@ -67,6 +68,22 @@ export function progressOf(s: Standing, u: DistUnit): { big: string; rest: strin
 /** Under a name in the Reached list. */
 export const medalText = (x: Reached): string => `on ${fmtDateFull(x.medal.date)}${x.back ? ` · Back on ${fmtDate(x.back)}` : ''}`
 
+/** RA-54, the trainee's side: "From Dana"; the name isn't known offline. null = the user's own target. */
+export function setByText(t: TargetRow, coaches: readonly { id: string; name: string }[], verb = 'From'): string | null {
+  if (!t.set_by) return null
+  return `${verb} ${coaches.find(c => c.id === t.set_by)?.name.split(' ')[0] ?? 'your coach'}`
+}
+/** RA-54, under a target on the trainee's page. first = the trainee's first name. */
+export function coachText(s: Standing, first: string): string {
+  const last = s.medals.at(-1), state = coachState(s)
+  if (state === 'removed') return `Removed by ${first}`
+  if (state === 'passed') return 'Date passed'
+  if (state === 'done') return last ? `Reached on ${fmtDate(last.date)}` : ''
+  if (state === 'waiting') return `Reached on ${fmtDate(s.now!.date)} · Back on ${fmtDate(addDays(s.now!.to, 1))}`
+  const n = s.medals.length
+  return [n === 1 ? 'Reached once' : n ? `Reached ${n} times` : '', leftText(s)].filter(Boolean).join(' · ')
+}
+
 /** The line under the form: what this target means today. */
 export function meaning(s: Standing, u: DistUnit): string {
   const t = s.target
```

What to know:
- `saveTarget` and `removeTarget` read the trainee again first: a target reached an hour ago must keep its medal.
- `newId` stays the same for one open form. If the first Save arrived but its answer didn't, the second one changes that target (`arrived` in `coachChange`) instead of making another.
- `schema.ts` drops the pull position of `targets`, or a phone that synced before the update would never learn who set a target.

- [ ] **Step 3: Run the checks**

```bash
for f in targets/targets coach/coach friends/friends db/sync; do node src/$f.check.ts; done
```
Expected: four "passed" lines.

### Task 3: Screens

- [ ] **Step 1: Apply**

```bash
git apply $D/screens.patch
```

```diff
diff --git a/app/(tabs)/_layout.tsx b/app/(tabs)/_layout.tsx
index c77e15e..666d3cf 100644
--- a/app/(tabs)/_layout.tsx
+++ b/app/(tabs)/_layout.tsx
@@ -6,7 +6,8 @@ import { DrawDotIcon, type DotIcon } from '../../src/components/TabDot'
 import { waiting } from '../../src/friends/friends'
 import { useFriendsStore } from '../../src/store/useFriendsStore'
 import { useCoachStore } from '../../src/store/useCoachStore'
-import { useProfileStore, useZoneStarts } from '../../src/store/useProfileStore'
+import { unitsNow, useProfileStore, useZoneStarts } from '../../src/store/useProfileStore'
+import { useNewTargets, useTargetStore } from '../../src/store/useTargetStore'
 import { palette } from '../../src/utils/tokens'
 
 // Spec: docs/superpowers/specs/2026-12-18-design-refresh-design.md §1 — opens on Home.
@@ -35,11 +36,21 @@ function useSavedZones() {
   }, [ready, now, saved])
 }
 
+// RA-54: a coach sees the progress of their targets in the trainee's weeks, so a week start that was never chosen is saved once.
+function useSavedWeek() {
+  const profile = useProfileStore(s => s.profile)
+  const coached = useTargetStore(s => s.targets.some(t => t.set_by))
+  const id = coached && profile?.zone_method != null && profile.week_start == null ? profile.id : null  // zone_method: the profile was pulled
+  useEffect(() => { if (id) useProfileStore.getState().save(id, { week_start: unitsNow().weekStart }) }, [id])
+}
+
 export default function TabLayout() {
   useMoment()
   useSavedZones()
+  useSavedWeek()
+  const newTargets = useNewTargets()
   const coachRequests = useCoachStore(s => s.home?.received.length ?? 0)  // RA-49
-  const news = useFriendsStore(s => waiting(s.home, coachRequests))
+  const news = useFriendsStore(s => waiting(s.home, coachRequests, newTargets))
   const [dotIcon, setDotIcon] = useState<DotIcon | null>(null)  // People with a small red dot; until it is drawn, iOS's own badge
   return (
     <>
diff --git a/app/(tabs)/people/index.tsx b/app/(tabs)/people/index.tsx
index f7e0b2b..dfc36e4 100644
--- a/app/(tabs)/people/index.tsx
+++ b/app/(tabs)/people/index.tsx
@@ -10,6 +10,7 @@ import { TraineesList } from '../../../src/components/TraineesList'
 import { waiting } from '../../../src/friends/friends'
 import { useCoachStore } from '../../../src/store/useCoachStore'
 import { useFriendsStore } from '../../../src/store/useFriendsStore'
+import { useNewTargets } from '../../../src/store/useTargetStore'
 
 const VIEWS = [{ key: 'friends', label: 'Friends' }, { key: 'trainees', label: 'Trainees' }] as const
 
@@ -18,7 +19,8 @@ export default function People() {
   const [view, setView] = useState<'friends' | 'trainees'>('friends')  // the tab keeps its side while the app is open
   const [list, setList] = useState(false)  // Friends as a list of people; opens on the feed
   const coachRequests = useCoachStore(s => s.home?.received.length ?? 0)
-  const news = useFriendsStore(s => waiting(s.home, coachRequests))
+  const newTargets = useNewTargets()
+  const news = useFriendsStore(s => waiting(s.home, coachRequests, newTargets))
   const bar = useMemo(() => ({ headerTitle: () => <Segmented options={VIEWS} value={view} onChange={setView} width={220} /> }), [view])  // same object between renders, so the bar isn't re-set every time
   return (
     <>
diff --git a/app/friends/waiting.tsx b/app/friends/waiting.tsx
index 5059486..541d97a 100644
--- a/app/friends/waiting.tsx
+++ b/app/friends/waiting.tsx
@@ -1,4 +1,4 @@
-// The bell: everything that waits for the user. Coach and friend requests, what a former coach may see, who sees maps, new kudos.
+// The bell: everything that waits for the user. Coach and friend requests, what a former coach may see, who sees maps, targets from a coach, new kudos.
 import { useCallback, useEffect, useState } from 'react'
 import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
 import { useFocusEffect, useRouter } from 'expo-router'
@@ -9,10 +9,13 @@ import { Chevron, Group } from '../../src/components/ui'
 import { declineCoach, dropFriendRequest, reloadPeople } from '../../src/friends/endLinks'
 import { uploadRoutes } from '../../src/routes/uploadRoutes'
 import { kudosByRun, names, toChoose, willSee, type Link, type NewKudos, type Person } from '../../src/friends/friends'
+import { syncNow } from '../../src/db/sync'
 import { useCoachStore } from '../../src/store/useCoachStore'
 import { useFriendsStore } from '../../src/store/useFriendsStore'
 import { useUnits } from '../../src/store/useProfileStore'
 import { useRunStore } from '../../src/store/useRunStore'
+import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
+import { setByText, titleOf } from '../../src/targets/words'
 import { fmtDate, fmtDistance } from '../../src/utils/format'
 import { font, palette, shape } from '../../src/utils/tokens'
 
@@ -29,16 +32,25 @@ export default function Waiting() {
   const coachRequests = useCoachStore(s => s.home?.received) ?? []
   const runs = useRunStore(s => s.runs)
   const [kudos, setKudos] = useState<NewKudos[]>([])  // seen as soon as they show here, so they are kept until the page closes
+  const coaches = useCoachStore(s => s.home?.coaches) ?? []
+  const targets = useTargets()
+  const unseen = targets.filter(x => x.target.notice).map(x => ({ id: x.target.id, verb: x.target.notice === 'new' ? 'Set by' : 'Changed by' }))
+  const [fresh, setFresh] = useState<typeof unseen>([])  // like the kudos: seen now, shown until the page closes
   const [busy, setBusy] = useState(false)
   const [refreshing, setRefreshing] = useState(false)
 
-  useFocusEffect(useCallback(() => { reloadPeople() }, []))
+  useFocusEffect(useCallback(() => { reloadPeople(); syncNow() }, []))  // targets come with the sync
   useEffect(() => {
     if (!home?.kudos.length) return
     setKudos(old => [...home.kudos, ...old])
     openedKudos()
   }, [home?.kudos])
-  const pull = async () => { setRefreshing(true); await reloadPeople(); setRefreshing(false) }
+  useEffect(() => {
+    if (!unseen.length) return
+    setFresh(old => [...unseen, ...old.filter(x => !unseen.some(n => n.id === x.id))])
+    useTargetStore.getState().noticed(unseen.map(x => x.id))
+  }, [unseen.map(x => x.id).join()])
+  const pull = async () => { setRefreshing(true); await Promise.all([reloadPeople(), syncNow()]); setRefreshing(false) }
 
   const open = (p: Person, mode: 'approve' | 'choose') =>
     router.push({ pathname: '/friends/[id]', params: { id: p.id, mode, name: p.name, username: p.username ?? '' } })
@@ -56,8 +68,9 @@ export default function Waiting() {
   const approveFriend = (l: Link) => (l.coachesMe ? approve(l.person, () => approveRequest(l.person.id, null)) : open(l.person, 'approve'))
 
   const requests = home?.received ?? [], choices = toChoose(home?.friends ?? []), byRun = kudosByRun(kudos)
+  const newTargets = fresh.flatMap(n => { const t = targets.find(x => x.target.id === n.id); return t?.target.set_by ? [{ ...n, t }] : [] })
   const askMaps = !!home?.askMaps
-  const empty = home && !askMaps && !coachRequests.length && !requests.length && !choices.length && !byRun.length
+  const empty = home && !askMaps && !coachRequests.length && !requests.length && !choices.length && !newTargets.length && !byRun.length
 
   return (
     <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic"
@@ -107,6 +120,20 @@ export default function Waiting() {
         </Group>
       )}
 
+      {newTargets.length > 0 && (
+        <Group title="New targets">
+          {newTargets.map(({ id, verb, t }) => (
+            <TouchableOpacity key={id} style={s.row} activeOpacity={0.6} onPress={() => router.push('/targets')} accessibilityRole="button">
+              <View style={{ flex: 1, gap: 2 }}>
+                <Text style={font.body}>{titleOf(t, dist)}</Text>
+                <Text style={font.caption}>{setByText(t.target, coaches, verb)}</Text>
+              </View>
+              <Chevron />
+            </TouchableOpacity>
+          ))}
+        </Group>
+      )}
+
       {byRun.length > 0 && (
         <Group title="Kudos">
           {byRun.map(({ runId, people }) => {
diff --git a/app/targets/edit.tsx b/app/targets/edit.tsx
index 087a540..b7018e2 100644
--- a/app/targets/edit.tsx
+++ b/app/targets/edit.tsx
@@ -1,19 +1,23 @@
+// RA-54: with tid a coach sets it for a trainee: the trainee's runs and weeks, saved on the server.
 // RA-23 New / Edit target: + on a suggestion (new only) sets it at once, its text fills the form; Save creates or changes the target.
 import { useMemo, useState } from 'react'
 import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
 import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
+import * as Crypto from 'expo-crypto'
 import DateTimePicker from '@react-native-community/datetimepicker'
 import { Icon } from '../../src/components/Icon'
 import { Segmented } from '../../src/components/Segmented'
 import { Group } from '../../src/components/ui'
 import { BEST_KM } from '../../src/healthkit/bests'
+import { useCoachStore } from '../../src/store/useCoachStore'
 import { useUnits } from '../../src/store/useProfileStore'
 import { useRunStore } from '../../src/store/useRunStore'
 import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
 import { BLANK, distField, toForm, toGoal, type Form } from '../../src/targets/form'
 import { suggestions } from '../../src/targets/suggest'
-import { problem, standing, startAfterEdit } from '../../src/targets/targets'
+import { problem, standing, standings, startAfterEdit, type Goal } from '../../src/targets/targets'
 import { meaning, nameOf } from '../../src/targets/words'
+import type { Run } from '../../src/types'
 import { fmtDateFull } from '../../src/utils/format'
 import { isoDate } from '../../src/utils/profile'
 import { font, palette, shape } from '../../src/utils/tokens'
@@ -37,12 +41,20 @@ function Choice<T extends string>({ items, value, onPick }: { items: readonly (r
   return <View style={{ marginBottom: 6 }}><Segmented options={items.map(([label, key]) => ({ key, label }))} value={value} onChange={onPick} /></View>
 }
 
+const NO_RUNS: Run[] = []
+
 export default function EditTarget() {
   const router = useRouter()
-  const { id } = useLocalSearchParams<{ id?: string }>()
-  const { dist: u, weekStart } = useUnits()
-  const runs = useRunStore(x => x.runs)
-  const list = useTargets()
+  const { id, tid, name } = useLocalSearchParams<{ id?: string; tid?: string; name?: string }>()
+  const first = tid ? (name ?? '').split(' ')[0] : undefined   // a trainee's target
+  const set = useCoachStore(x => (tid ? x.trainees[tid] : undefined)), theirs = set && set !== 'gone' ? set : null
+  const own = useUnits(), u = own.dist, weekStart = theirs?.weekStart ?? own.weekStart
+  const ownRuns = useRunStore(x => x.runs), ownList = useTargets()
+  const runs = tid ? theirs?.runs ?? NO_RUNS : ownRuns
+  const theirList = useMemo(() => standings((theirs?.targets ?? []).filter(t => !t.deleted && !t.ended_on), runs, weekStart, isoDate(new Date())), [theirs, runs, weekStart])
+  const list = tid ? theirList : ownList
+  const [newId] = useState(() => Crypto.randomUUID())   // one per form, so saving again after a timeout doesn't make a second target
+  const [saving, setSaving] = useState(false)
   const existing = list.find(x => x.target.id === id)
   const { add, change } = useTargetStore.getState()
   const today = isoDate(new Date())
@@ -50,8 +62,8 @@ export default function EditTarget() {
   const [f, setF] = useState<Form>(() => (existing ? toForm(existing.target, u) : BLANK))
   const [showDate, setShowDate] = useState(false)
   const put = (patch: Partial<Form>) => setF(old => ({ ...old, ...patch }))
-  const ideas = useMemo(() => (id ? [] : suggestions(runs, list.filter(x => x.state === 'running').map(x => x.target), weekStart, today, u)),
-    [id, runs, list, weekStart, today, u])
+  const ideas = useMemo(() => (id ? [] : suggestions(runs, list.filter(x => x.state === 'running').map(x => x.target), weekStart, today, u, first)),
+    [id, runs, list, weekStart, today, u, first])
 
   const goal = toGoal(f, u)
   const wrong = typeof goal === 'string' ? goal : problem(goal, today)
@@ -60,8 +72,19 @@ export default function EditTarget() {
     ...goal, id: '', starts_on: existing && !existing.medals.length ? startAfterEdit(existing.target, goal, today) : today, ended_on: null, position: 0, celebrated_on: null,
   }, runs, weekStart, today), u)
 
+  const send = async (g: Goal) => {
+    if (!tid || saving) return
+    setSaving(true)
+    const res = await useCoachStore.getState().saveTarget(tid, g, { id: newId, editing: id })
+    setSaving(false)
+    if (res === 'ok') return router.back()
+    if (res === 'full') return Alert.alert('Remove a target first', 'You can have 20 for each trainee.')
+    if (res === 'gone') return Alert.alert("This isn't possible any more", `${first} removed the target or isn't your trainee any more.`, [{ text: 'OK', onPress: () => router.back() }])
+    Alert.alert("Couldn't save", 'Check your connection and try again.')
+  }
   const save = () => {
     if (typeof goal === 'string' || wrong) return Alert.alert(wrong ?? '')
+    if (tid) return send(goal)
     if (existing) change(existing.target.id, goal)
     else add(goal)
     router.back()
@@ -69,25 +92,25 @@ export default function EditTarget() {
 
   return (
     <ScrollView style={shape.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
-      <Stack.Screen options={{ title: id ? 'Edit target' : 'New target' }} />
+      <Stack.Screen options={{ title: id ? 'Edit target' : first ? `Target for ${first}` : 'New target' }} />
       <Stack.Toolbar placement="left">
         <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
       </Stack.Toolbar>
       <Stack.Toolbar placement="right">
-        <Stack.Toolbar.Button variant="done" onPress={save}>Save</Stack.Toolbar.Button>
+        <Stack.Toolbar.Button variant="done" disabled={saving} onPress={save}>Save</Stack.Toolbar.Button>
       </Stack.Toolbar>
 
-      {existing && existing.medals.length > 0 && <Text style={font.caption}>You reached this target before. Saving starts a new one; the old one keeps its medals.</Text>}
+      {existing && existing.medals.length > 0 && <Text style={font.caption}>{first ? `${first} reached this target before. Saving starts a new one; ${first} keeps the medals.` : 'You reached this target before. Saving starts a new one; the old one keeps its medals.'}</Text>}
 
       {ideas.length > 0 && (
-        <Group title="Suggested for you">
+        <Group title={first ? `Suggested for ${first}` : 'Suggested for you'}>
           {ideas.map(x => (
             <View key={nameOf(x.goal, u)} style={s.idea}>
               <TouchableOpacity style={s.ideaText} activeOpacity={0.6} onPress={() => setF(toForm(x.goal, u))} accessibilityHint="Fills the form below">
                 <Text style={font.bodyStrong}>{nameOf(x.goal, u)}</Text>
                 <Text style={font.caption}>{x.why}</Text>
               </TouchableOpacity>
-              <TouchableOpacity style={s.ideaAdd} onPress={() => { add(x.goal); router.back() }} accessibilityRole="button" accessibilityLabel={`Set target: ${nameOf(x.goal, u)}`}>
+              <TouchableOpacity style={s.ideaAdd} onPress={() => { if (tid) send(x.goal); else { add(x.goal); router.back() } }} accessibilityRole="button" accessibilityLabel={`Set target: ${nameOf(x.goal, u)}`}>
                 <Icon name="plus" size={17} color={palette.runningStrong} weight="semibold" />
               </TouchableOpacity>
             </View>
diff --git a/app/trainee/[tid].tsx b/app/trainee/[tid].tsx
index 1cf1e78..b62fe5c 100644
--- a/app/trainee/[tid].tsx
+++ b/app/trainee/[tid].tsx
@@ -5,6 +5,7 @@ import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
 import { isNewRun, monthYear, newestAt, summary } from '../../src/coach/coach'
 import { PersonTop, RemoveButton } from '../../src/components/Person'
 import { RunCard } from '../../src/components/RunCard'
+import { TraineeTargets } from '../../src/components/TraineeTargets'
 import { Gone, RunSourceProvider, useTraineeSource } from '../../src/run/RunSource'
 import { useCoachStore } from '../../src/store/useCoachStore'
 import { useFriendsStore } from '../../src/store/useFriendsStore'
@@ -22,7 +23,8 @@ export default function TraineePage() {
   const router = useRouter()
   const navigation = useNavigation()
   const units = useUnits()
-  const gone = useCoachStore(s => s.trainees[tid] === 'gone')
+  const set = useCoachStore(s => s.trainees[tid])
+  const gone = set === 'gone'
   const since = useCoachStore(s => s.home?.trainees.find(t => t.id === tid)?.since)
   const friend = useFriendsStore(s => s.home?.friends.find(l => l.person.id === tid))
   const seen = useCoachStore(s => s.seen[tid])
@@ -88,6 +90,7 @@ export default function TraineePage() {
               ))}
             </View>
           </View>
+          {set && <TraineeTargets tid={tid} name={name} set={set} />}
           <Section title="Runs" />
         </>
       )}
diff --git a/src/components/Person.tsx b/src/components/Person.tsx
index d412085..7414002 100644
--- a/src/components/Person.tsx
+++ b/src/components/Person.tsx
@@ -42,7 +42,7 @@ export function Small({ label, onPress, main }: { label: string; onPress: () =>
   )
 }
 
-export const COACH_SEES = 'A coach sees all your runs: maps with the start and end and where you were at each moment, charts, splits, heart rate, notes, shoe. Never your Apple Health data.'
+export const COACH_SEES = 'A coach sees all your runs: maps with the start and end and where you were at each moment, charts, splits, heart rate, notes, shoe. Never your Apple Health data. A coach can also set targets for you.'
 
 const s = StyleSheet.create({
   row:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
diff --git a/src/components/TargetCard.tsx b/src/components/TargetCard.tsx
index b4fe8b3..796cc03 100644
--- a/src/components/TargetCard.tsx
+++ b/src/components/TargetCard.tsx
@@ -1,8 +1,9 @@
 // RA-23: the main target (Dashboard only, never a reached one) and a small row (Dashboard + Targets screen).
 import { useState } from 'react'
 import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
+import { useCoachStore } from '../store/useCoachStore'
 import type { Standing } from '../targets/targets'
-import { eyebrow, leftText, progressOf, titleOf } from '../targets/words'
+import { eyebrow, leftText, progressOf, setByText, titleOf } from '../targets/words'
 import { font, palette, shape } from '../utils/tokens'
 import type { DistUnit } from '../utils/units'
 import { Icon } from './Icon'
@@ -11,8 +12,13 @@ import { TrackOval } from './TrackOval'
 
 const OVAL_H = 124
 
+const NONE: { id: string; name: string }[] = []
+/** "From Dana" on a target a coach set (RA-54). */
+const useFrom = (x: Standing) => setByText(x.target, useCoachStore(s => s.home?.coaches) ?? NONE)
+
 export function TargetHero({ s: x, unit, roll, onPress }: { s: Standing; unit: DistUnit; roll: number; onPress: () => void }) {
   const [w, setW] = useState(0)
+  const from = useFrom(x)
   const p = progressOf(x, unit)
   const total = x.target.kind !== 'run'   // "68 / 100 km" says it all; a one-run target needs its name
   const foot = [p.pct != null ? `${p.pct}%` : '', p.rest].filter(Boolean).join(' · ')
@@ -27,7 +33,7 @@ export function TargetHero({ s: x, unit, roll, onPress }: { s: Standing; unit: D
       <View style={s.between}>
         <View style={s.title}>
           <Icon name="target" size={15} color={palette.running} weight="semibold" />
-          <Text style={[font.caption, s.titleText]}>{eyebrow(x)}</Text>
+          <Text style={[font.caption, s.titleText]}>{[eyebrow(x), from].filter(Boolean).join(' · ')}</Text>
         </View>
         <Text style={font.caption}>{leftText(x)}</Text>
       </View>
@@ -43,13 +49,13 @@ export function TargetHero({ s: x, unit, roll, onPress }: { s: Standing; unit: D
 }
 
 export function TargetRow({ s: x, unit }: { s: Standing; unit: DistUnit }) {
-  const p = progressOf(x, unit)
+  const p = progressOf(x, unit), from = useFrom(x)
   return (
     <View style={s.row}>
       {p.pct != null && <TrackOval pct={p.pct} width={48} height={28} stroke={6} />}
       <View style={s.rowText}>
         <Text style={font.bodyStrong} numberOfLines={1}>{titleOf(x, unit)}</Text>
-        <Text style={font.support}>{p.big}</Text>
+        <Text style={font.support}>{[from, p.big].filter(Boolean).join(' · ')}</Text>
       </View>
     </View>
   )
diff --git a/src/components/TargetsList.tsx b/src/components/TargetsList.tsx
index aa0ce0f..3481574 100644
--- a/src/components/TargetsList.tsx
+++ b/src/components/TargetsList.tsx
@@ -1,4 +1,5 @@
 // RA-23: every target. Active (main first) · Date passed · Reached, one entry per time (RA-58). Specs: 2026-12-15-personal-targets-design.md, 2026-12-19-target-reached-design.md
+// A coach's target (RA-54): Make main and Remove only.
 // Shared by the Targets page and the Progress side of the Runs tab; the screen around it scrolls.
 import { useState } from 'react'
 import { ActionSheetIOS, Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
@@ -36,18 +37,20 @@ export function TargetsList() {
   const confirmDelete = (x: Standing, close?: () => void) => {
     const n = x.medals.length, medals = n === 1 ? 'its medal' : `its ${n} medals`
     const keep = n > 0 && x.state === 'running'
-    Alert.alert(`Delete "${titleOf(x, u)}"?`, keep ? `Stop it to keep ${medals} in the Reached list.` : n ? `This deletes ${medals} too.` : undefined, [
-      ...(keep ? [{ text: `Stop, keep ${medals}`, onPress: () => { close?.(); stop(x.target.id) } }] : []),
-      { text: keep ? `Delete with ${medals}` : 'Delete', style: 'destructive', onPress: () => remove(x.target.id) },
+    const coached = !!x.target.set_by, verb = coached ? 'Remove' : 'Delete'
+    const text = [coached && 'Your coach will see that you removed it.', keep ? (coached ? `You can keep ${medals} in the Reached list.` : `Stop it to keep ${medals} in the Reached list.`) : n > 0 && `This deletes ${medals} too.`].filter(Boolean).join(' ')
+    Alert.alert(`${verb} "${titleOf(x, u)}"?`, text || undefined, [
+      ...(keep ? [{ text: coached ? `Remove, keep ${medals}` : `Stop, keep ${medals}`, onPress: () => { close?.(); stop(x.target.id) } }] : []),
+      { text: keep ? `Delete with ${medals}` : verb, style: 'destructive', onPress: () => remove(x.target.id) },
       { text: 'Cancel', style: 'cancel', onPress: close },
     ])
   }
   // iOS action sheet; Stop is red and still asks first
   const menu = (x: Standing, main: boolean) => {
     const items = [
-      { label: 'Edit', run: () => edit(x.target.id) },
+      ...(x.target.set_by ? [] : [{ label: 'Edit', run: () => edit(x.target.id) }]),
       ...(main || x.now ? [] : [{ label: 'Make main', run: () => makeMain(x.target.id) }]),
-      { label: 'Stop', run: () => confirmStop(x) },
+      x.target.set_by ? { label: 'Remove', run: () => confirmDelete(x) } : { label: 'Stop', run: () => confirmStop(x) },
     ]
     ActionSheetIOS.showActionSheetWithOptions({
       title: titleOf(x, u),
@@ -68,7 +71,7 @@ export function TargetsList() {
       {active.map((x, i) => {
         const rest = [x.target.repeats ? 'Repeats' : '', leftText(x)].filter(Boolean).join(' · ')
         return (
-          <SwipeToRemove key={x.target.id} label="Delete" radius={RADIUS} edit={() => edit(x.target.id)} ask={close => confirmDelete(x, close)}>
+          <SwipeToRemove key={x.target.id} label={x.target.set_by ? 'Remove' : 'Delete'} radius={RADIUS} edit={x.target.set_by ? undefined : () => edit(x.target.id)} ask={close => confirmDelete(x, close)}>
             <TouchableOpacity style={s.card} activeOpacity={0.8} onPress={() => menu(x, i === 0)}>
               <TargetRow s={x} unit={u} />
               <View style={s.between}>
@@ -85,14 +88,16 @@ export function TargetsList() {
 
       {passed.length > 0 && <Section title="Date passed" />}
       {passed.map(x => (
-        <SwipeToRemove key={x.target.id} label="Delete" radius={RADIUS} edit={() => edit(x.target.id)} ask={close => confirmDelete(x, close)}>
+        <SwipeToRemove key={x.target.id} label={x.target.set_by ? 'Remove' : 'Delete'} radius={RADIUS} edit={x.target.set_by ? undefined : () => edit(x.target.id)} ask={close => confirmDelete(x, close)}>
           <View style={s.card}>
             <TargetRow s={x} unit={u} />
             <View style={s.actions}>
-              <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => (x.target.kind === 'run' ? edit(x.target.id) : retry(x.target.id))}>
-                <Text style={buttons.linkText}>{x.target.kind === 'run' ? 'New date' : 'Try again'}</Text>
-              </TouchableOpacity>
-              <TouchableOpacity hitSlop={13} onPress={() => confirmDelete(x)}><Text style={[font.support, { color: palette.danger }]}>Delete</Text></TouchableOpacity>
+              {!x.target.set_by && (
+                <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => (x.target.kind === 'run' ? edit(x.target.id) : retry(x.target.id))}>
+                  <Text style={buttons.linkText}>{x.target.kind === 'run' ? 'New date' : 'Try again'}</Text>
+                </TouchableOpacity>
+              )}
+              <TouchableOpacity hitSlop={13} onPress={() => confirmDelete(x)}><Text style={[font.support, { color: palette.danger }]}>{x.target.set_by ? 'Remove' : 'Delete'}</Text></TouchableOpacity>
             </View>
           </View>
         </SwipeToRemove>
@@ -124,7 +129,7 @@ export function TargetsList() {
         )
         // only where the target itself is handled: ⋯ (Edit + Delete) or ✕ (Delete)
         return !x.back && !done ? row : (
-          <SwipeToRemove key={key} label="Delete" radius={RADIUS} edit={x.back ? () => edit(x.s.target.id) : undefined} ask={close => confirmDelete(x.s, close)}>{row}</SwipeToRemove>
+          <SwipeToRemove key={key} label={x.s.target.set_by ? 'Remove' : 'Delete'} radius={RADIUS} edit={x.back && !x.s.target.set_by ? () => edit(x.s.target.id) : undefined} ask={close => confirmDelete(x.s, close)}>{row}</SwipeToRemove>
         )
       })}
       {!all && reached.length > SHOWN && (
diff --git a/src/components/TraineeTargets.tsx b/src/components/TraineeTargets.tsx
new file mode 100644
index 0000000..71fbbe4
--- /dev/null
+++ b/src/components/TraineeTargets.tsx
@@ -0,0 +1,71 @@
+// RA-54: the targets a coach set, on the trainee's page. Progress is computed here from the trainee's runs, in the trainee's weeks.
+import { useMemo, useState } from 'react'
+import { ActionSheetIOS, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
+import { useRouter } from 'expo-router'
+import type { TraineeSet } from '../coach/coach'
+import { useCoachStore } from '../store/useCoachStore'
+import { useUnits } from '../store/useProfileStore'
+import { coachCanEdit, coachState, standings, type Standing } from '../targets/targets'
+import { coachText, titleOf } from '../targets/words'
+import { isoDate } from '../utils/profile'
+import { font, palette, shape } from '../utils/tokens'
+import { Icon } from './Icon'
+import { TargetRow } from './TargetCard'
+import { Section } from './ui'
+
+export function TraineeTargets({ tid, name, set }: { tid: string; name: string; set: TraineeSet }) {
+  const router = useRouter()
+  const { dist: u, weekStart } = useUnits()
+  const [busy, setBusy] = useState(false)
+  const first = name.split(' ')[0], ws = set.weekStart ?? weekStart, today = isoDate(new Date())
+  const list = useMemo(() => standings(set.targets, set.runs, ws, today), [set, ws, today])
+
+  const open = (id?: string) => router.push({ pathname: '/targets/edit', params: { tid, name, ...(id ? { id } : {}) } })
+  const remove = async (x: Standing) => {
+    if (busy) return
+    setBusy(true)
+    const ok = await useCoachStore.getState().removeTarget(tid, x.target.id)
+    setBusy(false)
+    if (!ok) Alert.alert("Couldn't save", 'Check your connection and try again.')
+  }
+  const confirm = (x: Standing) => Alert.alert(`Remove "${titleOf(x, u)}"?`, x.medals.length ? `${first} keeps the medals.` : `${first} won't have it any more either.`, [
+    { text: 'Cancel', style: 'cancel' },
+    { text: 'Remove', style: 'destructive', onPress: () => remove(x) },
+  ])
+  const menu = (x: Standing) => {
+    const items = [...(coachCanEdit(x) ? [{ label: 'Edit', run: () => open(x.target.id) }] : []), { label: 'Remove', run: () => confirm(x) }]
+    ActionSheetIOS.showActionSheetWithOptions({
+      title: titleOf(x, u), options: [...items.map(i => i.label), 'Cancel'], cancelButtonIndex: items.length, destructiveButtonIndex: items.length - 1,
+    }, i => items[i]?.run())
+  }
+
+  return (
+    <View style={s.list}>
+      <Section title="Targets" link="Set target" onLink={() => open()} />
+      {list.length === 0 && <Text style={font.caption}>No targets from you yet.</Text>}
+      {list.map(x => (coachState(x) === 'removed' ? (
+        <View key={x.target.id} style={[s.card, s.between]}>
+          <View style={s.flex}>
+            <Text style={font.bodyStrong} numberOfLines={1}>{titleOf(x, u)}</Text>
+            <Text style={font.caption}>{coachText(x, first)}</Text>
+          </View>
+          <TouchableOpacity hitSlop={16} onPress={() => remove(x)} accessibilityRole="button" accessibilityLabel={`Clear ${titleOf(x, u)}`}>
+            <Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" />
+          </TouchableOpacity>
+        </View>
+      ) : (
+        <TouchableOpacity key={x.target.id} style={s.card} activeOpacity={0.8} onPress={() => menu(x)} accessibilityRole="button">
+          <TargetRow s={x} unit={u} />
+          <Text style={font.caption}>{coachText(x, first)}</Text>
+        </TouchableOpacity>
+      )))}
+    </View>
+  )
+}
+
+const s = StyleSheet.create({
+  list:    { gap: 12 },
+  card:    { ...shape.card, gap: 8 },
+  between: { flexDirection: 'row', alignItems: 'center', gap: 12 },
+  flex:    { flex: 1 },
+})
```

- [ ] **Step 2: Everything at once**

```bash
npx tsc --noEmit
for f in $(find src -name '*.check.ts'); do node $f > /dev/null || echo "FAIL $f"; done
npx expo export --platform ios --output-dir "$(mktemp -d)"
```
Expected: no type errors, no FAIL, a bundle.

### Task 4: Review and docs

- [ ] **Step 1: Independent review** by a fresh agent (Opus): the diff against the spec. Look for a way for a coach to reach a personal target or another coach's; for a trainee to lose a medal; for a notice that never goes away; for the personal target flow behaving differently than before. Fix what it finds and run Task 3 Step 2 again, and Task 1 Step 4 if SQL changed.
- [ ] **Step 2: Docs**
  - `architecture.md` → Personal targets: `set_by`, `notice`, the guard trigger, what the trainee may do. → Coach: the two functions, `targets` / `weekStart` / `bests` in `trainee_data()`, `saveTarget` reads first, limit of 20; take RA-54 off "Not yet".
  - `CLAUDE.md`: one line each under Targets and Coach; after a change run `supabase/tests/coach-targets.sql` too.
  - `FRONTEND_SPEC.md` → targets and the trainee page: section Targets, card states, "From Dana", New targets under the bell.
  - `docs/HANDOFF.md`: the task, the setup, the phone test, next = the 1.5.0 build (RA-62, RA-63, RA-59).
- [ ] **Step 3:** Delete `docs/superpowers/plans/2026-12-19-coach-targets-drafts/`.
- [ ] **Step 4:** Draft the RA-54 text for Jira and show it to Bar. Post it only after he approves.

### Task 5: Bar

- [ ] **Step 1: Migration first.** Run `supabase/migrations/2026-12-19-coach-targets.sql` in the Supabase SQL Editor, then `supabase/tests/coach-targets.sql`, `coach.sql`, `friends.sql`, `people-links.sql`, `routes.sql`. No error = passed. The app now on the phones keeps working with it.
- [ ] **Step 2: Update**

```powershell
eas update --branch preview --environment preview --message "Coach targets"
```

- [ ] **Step 3: Phone test, two accounts**
  1. Coach: trainee page → Set target → a suggestion with +; then one built by hand. Both show with progress.
  2. Trainee: dot on People and the bell; New targets says "Set by …"; opening it clears the dot. Targets and Home show "From …". The tap menu has no Edit.
  3. Coach changes the amount → trainee sees "Changed by …" and the new amount, in the same place in the list.
  4. A 5K with a time: the same "Best so far" on both phones. A weekly target: the same total on both.
  5. A target that is reached: the trainee's medal; the coach sees "Reached on …"; the coach edits it → the trainee keeps the medal and has a new target.
  6. Trainee removes one without internet, then goes online → the coach sees "Removed by …" and clears it with ✕.
  7. Coach removes one that was never reached → gone on both phones.
  8. End the coaching → the trainee's targets stay, without "From …", and can be edited.
  9. Own targets: new, edit, swipe, stop, as before.
- [ ] **Step 4: Commits,** after Bar's OK on files and messages:
  1. `docs: plan for coach targets` — this plan
  2. `feat: targets set by a coach (database)` — `supabase/`
  3. `feat: save and follow a trainee's targets (logic)` — `src/` without components
  4. `feat: coach targets on the trainee page, the bell and Targets (screens)` — `app/`, `src/components/`
  5. `docs: coach targets` — `architecture.md`, `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`
- [ ] **Step 5:** Push when Bar says so, with the PR description as the last step.
