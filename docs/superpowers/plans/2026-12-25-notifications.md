# Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** New runs load in the background, and every kind of message can be switched on or off, also per friend and trainee.

**Spec:** `docs/superpowers/specs/2026-12-25-notifications-design.md` (approved 2026-12-25). It holds every text, default and rule; this file says what goes where, in which order, and what is easy to get wrong.

**Architecture:** Messages about people start in Supabase: trigger → `pg_net` → Expo → Apple. Messages about own runs and the recap start on the phone. All choices are one jsonb on the profile plus one nullable switch per link; pure rules in `src/notify/notify.ts`, the same rules once more in SQL.

**Tech Stack:** Expo 58, `expo-notifications` (new, native), `@kingstinct/react-native-healthkit` background delivery (already installed, off), Postgres triggers, `pg_net`, `pg_cron`.

## Rules for whoever builds this

- Branch `feature/notifications`. Check `.git/HEAD` first. **No commits** until Bar has seen the split and the messages (Task 9). No AI attribution.
- Never import `expo-notifications` at the top level: Expo Go and build 1.5.0 don't have it. Same pattern as `hk()` in `src/healthkit/native.ts`.
- Health stays read-only. No Health values in any message.
- Self-checks are plain node; pure files import with the `.ts` ending.

## Files

| File | Job |
|---|---|
| Create `src/notify/notify.ts`, `src/notify/notify.check.ts` | Pure: settings, person's switch, own-run texts, recap date, tap → page |
| Create `src/notify/native.ts` | Permission, token, local messages, listeners |
| Create `src/api/notify.ts` | `registerDevice`, `forgetDevice`, `setPersonNotify` |
| Create `src/healthkit/late.ts`, `src/healthkit/late.check.ts` | Pure: which runs are read again, what the second read may write |
| Create `src/healthkit/background.ts` | Register for workouts, handle a wake |
| Create `app/notifications.tsx`, `src/components/PersonNotify.tsx` | The page; the switch on a person's page |
| Create `supabase/migrations/2026-12-25-notifications.sql`, `supabase/tests/notifications.sql` | Server |
| Modify `supabase/schema.sql` | The same objects, final state |
| Modify `app.json`, `package.json` | 1.6.0, plugin, `background: true` |
| Modify `src/db/{schema,queries}.ts`, `src/utils/profile.ts` | `profiles.notify` |
| Modify `src/healthkit/importRuns.ts`, `src/store/useAuthStore.ts`, `app/health-access.tsx` | Background import, register, logout |
| Modify `app/_layout.tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/more/index.tsx` | Route, taps, More row |
| Modify `app/person/[id].tsx`, `app/trainee/[tid].tsx`, `app/friends/{index,waiting,[id]}.tsx`, `app/(tabs)/dashboard/index.tsx` | The switch; the moments that ask |
| Modify `src/friends/friends.ts`, `src/coach/coach.ts` | `notify` on `Link` and `Trainee` |

---

### Task 1: Pure rules

**Files:** Create `src/notify/notify.ts`, `src/notify/notify.check.ts`.

Interface (used by every later task):

```ts
export type Switch = 'run' | 'best' | 'request' | 'accepted' | 'kudos' | 'friendRuns' | 'coachRequest' | 'coachTarget' | 'coachAccepted' | 'recap'
export type TraineeMode = 'each' | 'daily' | 'off'
/** profiles.notify: only what differs from the default. */
export type Notify = Partial<Record<Switch, boolean>> & { trainees?: TraineeMode; dailyAt?: string }   // 'HH:MM', quarter hours

export const isOn = (n: Notify | null | undefined, k: Switch): boolean => n?.[k] ?? k !== 'friendRuns'
export const traineeMode = (n: Notify | null | undefined): TraineeMode => n?.trainees ?? 'each'
export const dailyAt = (n: Notify | null | undefined): string => n?.dailyAt ?? '20:00'

/** Where a person's switch stands without an own choice. */
export const personDefault = (n: Notify | null | undefined, asTrainee: boolean): boolean =>
  asTrainee ? traineeMode(n) === 'each' : isOn(n, 'friendRuns')
export const personOn = (own: boolean | null | undefined, n: Notify | null | undefined, asTrainee: boolean): boolean =>
  own ?? personDefault(n, asTrainee)
/** What to store after a tap: back at the general setting = follow it again (null). */
export const personChoice = (on: boolean, n: Notify | null | undefined, asTrainee: boolean): boolean | null =>
  on === personDefault(n, asTrainee) ? null : on
```

Also here: `withSwitch(n, k, on)` (drops a value equal to the default), `runMessage(run, best, n, unit)` → `{ title, body } | null`, `bestOf(runId, items, targets)` (1st place → new badge → target), `recapAt(now, closed)` → `Date | null`, `routeOf(data)` → a path or `/dashboard`.

- [ ] **Step 1: the check.** Every row of both tables in spec §2; own `true` with friends off; own `true` with Daily review; tapping back stores `null`; run + best with each of the four combinations of the two switches; km and miles; the same run id gives the same line; no line contains "today"; `recapAt` on Dec 25, Dec 27, Jan 14, Jan 15 and with the card closed; `routeOf` with an unknown kind, a missing id and an id that isn't a uuid.
- [ ] **Step 2:** `node src/notify/notify.check.ts` fails, file missing.
- [ ] **Step 3:** write `notify.ts` (texts from spec §1; distances with `fmtDistance`, paces with `fmtPace`, badge texts from `src/achievements/words.ts`).
- [ ] **Step 4:** the check prints `notify.check: ok`.

### Task 2: Server

**Files:** Create the migration and the test, modify `supabase/schema.sql`.

- [ ] **Step 1: tables and columns.**

```sql
create extension if not exists pg_net;
create extension if not exists pg_cron;

alter table public.profiles add column notify jsonb;
alter table public.friendships add column requester_notify boolean, add column addressee_notify boolean;
alter table public.coachings add column notify boolean;

create table public.devices (
  token   text primary key check (token ~ '^Expo(nent)?PushToken\[[^\]]+\]$'),
  user_id uuid not null references auth.users on delete cascade,
  tz      text not null,
  unit    text not null check (unit in ('km', 'mi')),
  seen_at timestamptz not null default now()
);
create index devices_user on public.devices (user_id);
alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;

create table private.review_runs (
  coach uuid not null, trainee uuid not null, run_id uuid not null,
  primary key (coach, run_id),
  foreign key (coach, trainee) references public.coachings on delete cascade,
  foreign key (trainee, run_id) references public.runs (user_id, id) on delete cascade
);
```

- [ ] **Step 2: sending.** `private.send(message jsonb)` is the only function that calls `net.http_post('https://exp.host/--/api/v2/push/send', …)`; the test replaces it. `private.tell(who, kind, title, body, data, collapse, quiet)` loops over that person's devices seen in the last 60 days, and adds `sound: 'default'` only when it is not quiet and not night in the device's `tz`; otherwise `interruptionLevel: 'passive'` without `sound`.
- [ ] **Step 3: triggers**, all `after`, `security definer`, `set search_path = ''`. The body of each is inside `begin … exception when others then raise warning …; end` so that a failed message never undoes the request, kudos or run.
  - `friendships`: insert → `request` to the addressee; `accepted_at` null → set → `accepted` to the requester.
  - `coachings`: insert → `coachRequest` to the trainee; accepted → `coachAccepted` to the coach.
  - `kudos`: insert → owner; names from the unseen kudos of that run, `collapseId` = `kudos-<run>`, quiet when others exist.
  - `targets`: insert or update where `notice` is not null and changed, `set_by` not null → `coachTarget`.
  - `runs`: insert, first line returns when `started_at` is null or older than 24 hours (a first import has thousands).
- [ ] **Step 4: who hears about a run.** `auth.uid()` is the runner here, so `private.friend_runs` can't be used. Coaches first; a friend who also coaches the runner is left out of the friends part:

```sql
-- p.notify = the receiver's general settings
coalesce(c.notify, coalesce(p.notify ->> 'trainees', 'each') = 'each')          -- coach, single message
coalesce(p.notify ->> 'trainees', 'each') = 'daily'                             -- coach, goes to private.review_runs
coalesce(case when f.requester = p.user_id then f.requester_notify else f.addressee_notify end,
         (p.notify ->> 'friendRuns')::boolean, false)                           -- friend
```

  Friends need an accepted link and the **runner's** shares not null. Both need `date >= runs_from` of the runner.
- [ ] **Step 5: daily review.** `private.send_reviews()`: coaches in daily mode with waiting runs whose `daily_at` equals the current quarter hour in the time zone of their newest device; one message per coach, names once each; then their rows are deleted, also those of coaches no longer in daily mode. `select cron.schedule('daily-review', '*/15 * * * *', 'select private.send_reviews()');` The current quarter comes from `date_bin('15 minutes', …)`, not from an exact minute: the job can start seconds late. The same job deletes devices not seen for 60 days.
- [ ] **Step 6: functions for the app.** `register_device(token, tz, unit)` (upsert, moves the token to the caller; an unknown `tz` becomes UTC, checked in `pg_timezone_names`), `forget_device(token)` (own only), `set_person_notify(other, as_trainee, value)` (own side only; false = no accepted link). `friends_home()` and `coach_home()` get `notify` per person. Revoke and grant like the other functions.
- [ ] **Step 7: the test**, style of `supabase/tests/coach-targets.sql`: in the transaction, replace `private.send` by one that writes into a temp table. Cases from spec §8, every "gets nothing" case included, plus: `tell` raising an error leaves the kudos saved; another user can't forget my token or read `devices`.
- [ ] **Step 8:** run migration and all six tests on a local pglite with small stand-ins for `net` and `cron`, once on a fresh schema and once on a migrated one. Then compare both databases: same functions, same columns.

### Task 3: Settings on the phone

**Files:** Modify `src/db/schema.ts`, `src/db/queries.ts`, `src/utils/profile.ts`, `src/friends/friends.ts`, `src/coach/coach.ts`. Create `src/api/notify.ts`.

- [ ] **Step 1:** column `notify TEXT` on `profiles`, added with `hasColumn`, and `DELETE FROM sync_state WHERE key = 'pulled:profiles'` as for `username`. Add it to `COLS.profiles`, parse it in `loadProfile()`, type it in `ProfileRow`.
- [ ] **Step 2:** `notify?: boolean | null` on `Link` and `Trainee`; the three calls in `src/api/notify.ts` through `call()`.
- [ ] **Step 3:** `node src/db/sync.check.ts` and `npx tsc --noEmit` pass.

### Task 4: Native side

**Files:** Modify `app.json`, `package.json`. Create `src/notify/native.ts`.

- [ ] **Step 1:** `npx expo install expo-notifications`. In `app.json`: `version` 1.6.0, plugin `expo-notifications`, `background: true` for the Health plugin.
- [ ] **Step 2:** `native.ts`: `notifications()` (lazy, null without the native module; check with `requireOptionalNativeModule` first, because the package itself fails without it), `permission()` → `'on' | 'off' | 'ask' | 'none'`, `askOnce()` (own question, then Apple's; remembers "asked" per phone outside the tables that `clearAll()` empties), `register()`, `forget()`, `show(id, message, data)`, `scheduleRecap()`, `onTap(cb)` (also the tap that started the app; cleared after use).
- [ ] **Step 3:** the handler returns no banner, no list, no sound while the app is open, and reloads people and targets.
- [ ] **Step 4:** `register()` after login and at each return to the app when permission is on. In logout **before** `signOut()`: `forget()`, then cancel scheduled and dismiss shown messages. A failed `forget()` must not block the logout: the token moves to the next user at their login, and the server drops it after 60 days.

### Task 5: Loading in the background

**Files:** Create `src/healthkit/background.ts`, `late.ts`, `late.check.ts`. Modify `importRuns.ts`, `useAuthStore.ts`, `health-access.tsx`.

- [ ] **Step 1: the check** for `late.ts`: `isLate(end, savedAt)` (saved less than an hour after the end), `due(list, now)`, `latePatch(saved, fresh)`: only Health columns, never `type_id`, `needs_type`, `notes`, `shoe_id`, `sub_type`, `rpe`, `edits`; fewer splits keep the saved ones; a missing value never replaces a saved one; no difference = `{}`.
- [ ] **Step 2:** write `late.ts`; the check passes. The list `{ id, end }[]` is kept with `setMeta`, so logout clears it.
- [ ] **Step 3: `importRuns.ts`.** `run(epoch, background)`:
  - Background: `Promise.race([syncNow(), 5 s])`; stop when `getMeta('synced')` is still empty.
  - A run that is late goes on the list; later openings read it again with `readWorkout()` + plan + step distances and write `latePatch`.
  - Background ends after the upload of the runs: no backfills, no `readRoutes`, no `uploadRoutes`, no shoe pop-up.
  - A wake while an import runs sets `again`, or a run added after its Health query would wait for the next opening.
  - Whether it is background is decided at the start with `AppState.currentState !== 'active'`. A cold start in the background already runs `syncThenImport` from `useAuthStore`, so it needs the same flag, and it must not load people then.
- [ ] **Step 4: the message.** After the runs are saved: `useNews.getState().check()`, then for each new run of the last 24 hours `runMessage()` and `show('run-' + id, …)`, only if the app is still not active. `check()` only queues the full-screen moment, so it still opens in the app later. Before the first import (no anchor) nothing is shown.
- [ ] **Step 5: `background.ts`.** `watchWorkouts()`: `configureBackgroundTypes(['HKWorkoutTypeIdentifier'], immediate)` and one `subscribeToObserverQuery`, only when Health was asked and the user is logged in; `stopWatching()` at logout (`clearBackgroundTypes`). Subscribe at every start: the library hands over the wake that came before JavaScript was ready.
- [ ] **Step 6:** loading times (last 20) in `setMeta`, for the preview-only row in Task 6.
- [ ] **Step 7:** `late.check`, `import.check`, `sync.check` and tsc pass.

### Task 6: The page and the person's switch

**Files:** Create `app/notifications.tsx`, `src/components/PersonNotify.tsx`. Modify `app/_layout.tsx`, `app/(tabs)/more/index.tsx`, `app/person/[id].tsx`, `app/trainee/[tid].tsx`.

- [ ] **Step 1:** route `notifications` with `largeHeader`; row "Notifications" (tile `bell.fill`) above Preferences in More.
- [ ] **Step 2:** the page: spec §2, `Group` + `Row` with iOS `Switch` (colours as in `app/friends/[id].tsx`), `Segmented` for Per trainee / Daily review, `DateTimePicker` mode `time`, `minuteInterval={15}`, `themeVariant="light"`. My trainees only when `coach_home` has trainees. Each change through `useProfileStore.save(userId, { notify })`.
- [ ] **Step 3:** the state of iOS on top, read again whenever the page or the app comes to the front.
- [ ] **Step 4:** `PersonNotify`: "Tell me when Dana runs", shows at once, goes back when the server refuses. On `person/[id]` only for a friend who isn't a trainee; on `trainee/[tid]` always. Switching on calls `askOnce()`.

### Task 7: Asking and taps

**Files:** Modify `app/friends/{index,waiting,[id]}.tsx`, `app/(tabs)/dashboard/index.tsx`, `app/(tabs)/_layout.tsx`.

- [ ] **Step 1:** `askOnce()` after a successful send or approval (four places) and after the type of a new run was chosen on Home. On Home wait until no pop-up or full-screen moment is open: iOS drops a second one.
- [ ] **Step 2:** taps are handled in `app/(tabs)/_layout.tsx`: it is only there after login and onboarding, and the stores are loaded. `router.push(routeOf(data))`.
- [ ] **Step 3:** open each target page directly after a cold start. A trainee's run reads from `useCoachStore`: check that it loads the trainee by itself; if not, load it before the push.
- [ ] **Step 4:** `scheduleRecap()` after each import and when the recap is opened or its card closed.

### Task 8: Checks

- [ ] `npx tsc --noEmit`, every `*.check.ts`, the iOS bundle (`npx expo export --platform ios`), all six SQL tests locally.
- [ ] The app still starts without the new native module (Expo Go path: `notifications()` returns null everywhere).
- [ ] One independent review of the whole branch, with two questions first: can anyone get a message about a run they may not see, and can the second read change something the user entered? Fix, then check again.

### Task 9: Docs and commits

- [ ] `architecture.md` (new section Notifications; Push notifications leaves "What Is Not In Scope"), `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`: written as merged, with the setup below. RA-59: propose the ticket text to Bar (friends' runs added, shoes dropped, person's switch).
- [ ] Show Bar the commits (data and SQL · logic · background import · screens · docs), commit after his OK. Push and PR text when he says so.

### Task 10 (Bar)

- [ ] Run `supabase/migrations/2026-12-25-notifications.sql`, then the six tests, in the SQL Editor. This can be done before the merge: the app on the phone ignores the new columns.
- [ ] After the recap video is merged too: `eas build --profile preview --platform ios`; answer yes when EAS offers to create the push key.
- [ ] Phone test, spec §8.
