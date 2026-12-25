# Races and Calendar Implementation Plan

> **For agentic workers:** built inline in one session (superpowers:executing-plans), task by task. Part B starts only after Bar has tested part A.

**Goal:** One calendar with past runs and coming races, a live countdown on Home, and friends who can be added to a race.

**Architecture:** `races` is a shared read-only table, `my_races` syncs like `targets`, invitations live on the server and in memory. All rules are pure functions in `src/races/`; the calendar page and the countdown only draw them.

**Tech Stack:** Expo 58, expo-router, Zustand, expo-sqlite, Reanimated 4, react-native-svg, Supabase. No new package, no new build (stays on 1.6.0).

**Spec:** `docs/superpowers/specs/2026-12-25-races-calendar-design.md` (approved 2026-12-25)

## Rules

- Branch `feature/races`. **Don't commit** before Bar has seen the split and the messages. No AI attribution.
- No raw hex in screens, UI text in American English, pure files import with the `.ts` ending.
- The migration runs in Supabase **before** the `eas update` that needs it: a change sent to a missing table is marked failed for good.
- Dates are `'YYYY-MM-DD'` text, never a `Date`, except inside `countdown.ts`.

## Files

| File | Does |
|---|---|
| `src/races/races.ts` + check | my races with the table's facts, next races, tile per day, number on top, run suggestion |
| `src/races/countdown.ts` + check | wall time in a time zone → moment, what is left |
| `src/components/WallCalendar.tsx` | the page, rings and roll; knows nothing about races |
| `src/components/Countdown.tsx` | days and h : m : s with rolling digits |
| `src/components/RaceCard.tsx` | one race, in the list and in full on its day |
| `src/store/useRaceStore.ts` | table + my races from SQLite; invitations in memory |
| `src/api/races.ts` | the three server calls (part B) |
| `app/calendar/index.tsx`, `app/calendar/race.tsx` | the calendar, the add / edit sheet |
| `scripts/gen-races.mjs` | `races.json` → SQL, refuses bad rows |
| `supabase/migrations/…-races.sql`, `…-races-data.sql`, `…-race-invites.sql` | tables, rows, part B |

## Interfaces

```ts
// src/races/races.ts
export interface Dist { km: number; start: string | null }             // 'HH:MM', the race's own time
export interface Race {                                                 // a row of `races`
  id: string; name: string; date: string; confirmed: boolean; city: string | null; code: string
  country: string; country_name: string; tz: string; surface: 'road' | 'trail' | null
  distances: Dist[]; website: string | null; photo: string | null; photo_credit: string | null; cancelled: boolean
}
export type Status = 'interested' | 'signed'
export interface MyRaceRow {                                            // a row of `my_races`
  id: string; race_id: string | null; status: Status; distance_km: number | null; target_sec: number | null
  run_id: string | null; no_run: boolean
  name: string | null; date: string | null; city: string | null; start_time: string | null; website: string | null  // by hand only
}
/** My race with everything a screen needs; the facts come from the table when race_id is set. */
export interface Mine {
  row: MyRaceRow; race: Race | null; name: string; date: string; city: string | null; code: string
  tz: string | null; start: string | null; confirmed: boolean; cancelled: boolean
}
export const codeOf: (name: string, city: string | null) => string      // by hand: first three letters, 'RUN' without any
export const mine: (rows: readonly MyRaceRow[], races: readonly Race[]) => Mine[]   // by date; a double = the first added
export const coming: (list: readonly Mine[], today: string) => Mine[]   // signed, not cancelled, from today on
export type Tile =
  | { kind: 'mine'; code: string; signed: boolean } | { kind: 'invited'; code: string }
  | { kind: 'run'; km: number; typeId: string | null } | { kind: 'race'; code: string }
export interface Cell { date: string; day: number; tile: Tile | null; more: number }
export const month: (ym: string, d: { races: readonly Race[]; mine: readonly Mine[]; invited: readonly Race[]; runs: readonly Run[]; today: string }, ws: WeekStart) => (Cell | null)[]  // always 42
export type Top = { kind: 'km'; km: number; runs: number } | { kind: 'days'; days: number; name: string } | { kind: 'races'; n: number }
export const top: (ym: string, d: Parameters<typeof month>[1]) => Top
export const guessRun: (m: Mine, runs: readonly Run[], today: string) => Run | null   // spec: 14 days, 10 %

// src/races/countdown.ts
export const moment: (date: string, start: string | null, tz: string | null) => number   // ms; tz null = this phone's
export interface Left { days: number; h: number; m: number; s: number }
export const left: (to: number, now: number) => Left | null             // null = started
export const dayOver: (date: string, tz: string | null, now: number) => boolean

// src/components/WallCalendar.tsx
<WallCalendar ym={ym} cells={(ym) => Cell[]} onMonth={(ym) => void} picked={date | null} onPick={(date) => void} />
```

## Part A: calendar, my races, countdown

### Task 1: The roll, on Bar's phone first

- [ ] `src/components/WallCalendar.tsx` with plain numbers and sample tiles. Two pages on top of each other; `u` = 0 (flat) → 1 (gone), 550 ms, ease in and out. Upper page: a box with `overflow: hidden`, turned by `-slant` around the paper edge, its content turned back, so the cut is slanted. A 30–60 pt band of paper (`LinearGradient` in `react-native-svg`) moves with the edge. Previous month plays it backwards. Taps wait while it moves.
- [ ] `useReducedMotion()`: the page changes at once. VoiceOver: arrows are buttons, every day has a label ("March 19, Jerusalem Marathon, signed up").
- [ ] Show it on a page only reachable from More, run `npx tsc --noEmit` and the iOS export, then ask Bar for the OK to publish and to try it. Not smooth → straight cut without the slant.

### Task 2: Countdown maths

- [ ] Write `src/races/countdown.check.ts` first:

```ts
eq(moment('2027-04-19', null, 'America/New_York'), Date.UTC(2027, 3, 19, 4), 'Boston midnight = 04:00 UTC')
eq(moment('2027-02-26', '06:00', 'Asia/Jerusalem'), Date.UTC(2027, 1, 26, 4), 'Tel Aviv in winter: UTC+2')
eq(moment('2027-04-30', '06:45', 'Asia/Jerusalem'), Date.UTC(2027, 3, 30, 3, 45), 'Caesarea in summer: UTC+3')
eq(left(90_061_000, 0), { days: 1, h: 1, m: 1, s: 1 }, 'a day, an hour, a minute, a second')
eq(left(1000, 1000), null, 'exactly at the start: started')
eq(dayOver('2027-04-19', 'America/New_York', Date.UTC(2027, 3, 20, 3, 59)), false, 'still race day in Boston')
eq(dayOver('2027-04-19', 'America/New_York', Date.UTC(2027, 3, 20, 4)), true, 'over at midnight there')
```

- [ ] Run it (`node src/races/countdown.check.ts`): it fails. Then write it: take the wall time as UTC, ask `Intl.DateTimeFormat` what that moment shows in `tz`, subtract the difference, and do it once more (right across a clock change). An unknown `tz` falls back to the phone's.

### Task 3: Race rules

- [ ] `src/races/races.check.ts` first: order of tiles (mine > invited > run > other race); other races only from today on; "+2"; interested and signed; a moved table date moves mine; a double shows once; a cancelled race only for whoever has it; 42 cells for both week starts, also February 2026 (four full weeks); number on top for a past, the current and a later month, with and without a race ahead; `guessRun` at 9.9 % and 10.1 %, longest first, not after 14 days, not after `no_run`, not with `run_id`.
- [ ] It fails; write `races.ts`; it passes.

### Task 4: Data

- [ ] `supabase/schema.sql` + `supabase/migrations/2026-12-25-races.sql`: `races` (read for `authenticated`, no write) and `my_races` (own rows), both with the `touch` trigger. Checks: `status`, `start_time ~ '^([01]\d|2[0-3]):[0-5]\d$'`, a name and date when `race_id` is null, name at most 80, website only `https?://`.
- [ ] `scripts/gen-races.mjs`: refuses a double id, a date that isn't one, an unknown time zone, a code that isn't 2–3 capitals, a distance ≤ 0; leaves out rows without a usable date; writes `…-races-data.sql` with `on conflict (id) do update … where` something changed, so an unchanged race isn't pulled again. Every city gets `tz` and `country_name` in `races.json`.
- [ ] Second pass over the race pages for the start time of each distance.
- [ ] `src/db/schema.ts` (two tables), `queries.ts` (`COLS`, `Table`, `loadRaces()`, `loadMyRaces()`, `clearAll()`), `sync.ts` (`TABLES`). `races.id` is text: `pullSince` puts it in a filter unquoted, so ids stay `[a-z0-9-]`, which `gen-races.mjs` checks.
- [ ] `sync.check.ts`: both are pulled, a logout clears both, no `writeChange('races'` anywhere.
- [ ] `supabase/tests/races.sql`: own rows only, nobody writes `races`. On a local Postgres, fresh and migrated.
- [ ] **Bar checks `supabase/race-data/REVIEW.md`**, then runs the two migrations.

### Task 5: Store and screens

- [ ] `useRaceStore`: `add`, `update`, `remove` (`deleted: true`), `setRun`, `notRun`; loaded and reset in `useAuthStore` like the targets.
- [ ] `RaceCard`: picture or tinted tile with the code, name, date, place, distances. In full: start times, website, credit, "Date not confirmed yet", "Cancelled", the one filled button Add to my races, or status, distance, target time, Edit, Remove (asks).
- [ ] `app/calendar/index.tsx`: number on top, `WallCalendar`, switch All | region | Mine, list, tapped day, Results on Mine; `?day=` opens a day. `app/calendar/race.tsx`: the sheet, with Cancel and Save like `app/targets/edit.tsx`.
- [ ] `app/_layout.tsx` (two screens), More → Training → Calendar with "Next race in 84 days".

### Task 6: Countdown on Home

- [ ] `Digit` in `Rolling.tsx` is exported and takes a duration; the seconds use 300 ms, a new race 900 ms.
- [ ] `Countdown.tsx`: one timer, set to the next full second, only while the screen has focus and the app is active. VoiceOver gets "84 days, 7 hours" as one label.
- [ ] `RaceCountdown` on Home under the New run card: horizontal pages, "Race 1 of 3", tap → `/calendar?day=`. "Race day!" after the start. After the day: "Is this your …?" with Confirm and Not this one.

### Task 7: Check and hand over part A

- [ ] `npx tsc --noEmit`, all `*.check.ts` (side by side), `npx expo export --platform ios` into a temporary folder, the seven SQL tests.
- [ ] Independent review; fix what it finds.
- [ ] Docs: `FRONTEND_SPEC.md` (Calendar, the motion exception, More), `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`.
- [ ] Show Bar the commits. After his OK: commit, then `eas update`.
- [ ] **Phone test (Bar):** roll both ways, ten months quickly; add from the table and by hand, also offline; countdown against the clock; Reduce Motion; a past month with runs; a race date changed in the table.

## Part B: friends

### Task 8: Server

- [ ] `race_invites` with its three functions and triggers (spec → Data), `raceInvite` in `private.wants`. Before `insert`, each friend must be an accepted friendship, locked, so it can't end in between.
- [ ] `supabase/tests/races.sql` grows: stranger, former friend, someone else's entry, the 21st friend, answering twice, a target time never leaves, changes by hand reach only friends, both endings, account deletion. Then all seven files.

### Task 9: App

- [ ] `src/api/races.ts` with `call()` from `api/friends.ts`; `useRaceStore.loadInvites()` where `useAuthStore` loads the friends.
- [ ] Add friends (a list with `Check`) on my race, who runs with me, "Not running"; the card on Home and on the day with I'm in / No thanks; I'm in asks for the distance.
- [ ] `notify.ts`: switch `raceInvite` (on), kind `race` → `/calendar?day=`; `notify.check.ts`; the row in `app/notifications.tsx`.
- [ ] Task 7's checks again, two accounts on the phone, docs, commits, PR description last.
