# RA-43 Cadence + Stride on the Run Screen — Design (2026-12-13)

Branch `feature/cadence-stride`. Jira RA-43.

## Decisions (Bar, 2026-12-13)

- **Stride source:** Apple's `HKQuantityTypeIdentifierRunningStrideLength` samples (Apple Watch Series 6+ / SE 2+, watchOS 9+), not distance ÷ steps. Older runs have none → stride hidden.
- **Run screen:** two new stat cards, `CADENCE` (spm) and `AVG STRIDE LENGTH` (m). No value → the card stays with "No data" and a small "Tap to see why ›" hint; tap = Alert with the reason (Bar changed this from hiding the card, 2026-12-13).
- **Splits:** each split gets cadence and stride; the Splits screen gets two columns.
- **Saved runs:** one-time backfill so past runs get stride and per-split values.
- **Not in scope:** stride in Compare, Search, Insights.

## Data

- `Split` gains `cadence?: number | null` (spm, whole) and `strideM?: number | null` (m, 2 decimals). Stored in the existing `splits` JSON; no schema change for these. Absent = not backfilled yet, shown like null.
- `Run` gains `strideM: number | null`. New column `stride_m real` on `runs`:
  - Cloud: `supabase/schema.sql` + `supabase/migrations/2026-12-13-stride.sql` (`alter table public.runs add column if not exists stride_m real;`). Bar runs it in the SQL Editor.
  - SQLite: VERSION 10 → 11, `if (v < 11)` adds `stride_m REAL` (check the real column first, like v7 / v8).
  - `merge.ts` (`stride_m` ↔ `strideM`), `queries.ts` column list.
- `runs.cadence` stays as is (total steps ÷ active minutes).

## Maths (pure, in `mapWorkout.ts`)

- **Split cadence** = steps inside the split's wall-time window (a sample crossing an edge counts by its overlap, same as `distIn`) ÷ the split's `timeSec` / 60. Null when there are no steps or `timeSec` is 0.
- **Stride** (split or run) = mean of stride samples inside the window, weighted by each sample's duration (a zero-length sample weighs 1 s). Null when no samples.
- Both split builders already know each split's window: `appleSplits` (segment event start/end) and `sampleSplits` (`lastWall` → `wall`). They take `steps` and `stride` samples too.
- `mapWorkout(w, hr, dist, steps, stride = [])` sets `strideM` for the whole workout.

## Import

- `permissions.ts` `BASE` adds `HKQuantityTypeIdentifierRunningStrideLength`. iOS asks once more, only for the new type (`needsHealthPrompt` returns true again). HealthKit read types are runtime, not native config, so this likely works on the current dev build; the plan's device test confirms it (a new `eas build` only if it doesn't).
- `importRuns.ts` reads stride samples (`unit: 'm'`) next to steps, workout's own source only (`own()`), and passes them to `mapWorkout`.

## Backfill

- Flag `stride_backfill_1` in `sync_state` (per login, like `plan_backfill_5`). Started after the import, not awaited, own `running` guard.
- For each saved `apple_health` run: load the workout by UUID (events for Apple splits), read HR / distance / steps / stride for its time range, run `mapWorkout`, write **only** `splits` and `stride_m` with `writeChange('runs', 'update', …)` when they differ (`canon` compare). Type, edits, notes, shoe, sub-type, segments untouched.
- Flag set only when at least one run got stride samples (or there are no runs). Expo Go / permission not granted yet → runs again next start.
  `ponytail:` if Bar denies stride access, the backfill re-reads every run on each start; add a "tried N times" cap if that shows up as slow.
- Workout no longer in Health → that run is skipped.

## Screens

- `app/run/[id].tsx` `StatGrid`: `CADENCE` `172` sub `spm`, `AVG STRIDE LENGTH` `1.12` sub `m`; null → "No data" card, tap explains (cadence: the recording app saved no steps, or Steps access off; stride: needs Watch Series 6+ / SE 2 with watchOS 9+, runs recorded on the Watch, or Running Stride Length access off). Icons: reuse existing `ICONS` (no new assets).
- `app/run/[id]/splits.tsx`: columns Cadence (`172`) and Stride (`1.12 m`), "—" when null/absent; Total row = `run.cadence` / `run.strideM`. Column widths so the table still fits (it may need horizontal scroll — check what the screen does today).

## Checks

- `node src/healthkit/import.check.ts`: split cadence + stride on both split paths, duration weighting, an edge-crossing step sample, null without samples, run `strideM`.
- `node src/db/sync.check.ts`: still passes (protected fields never overwritten by HealthKit sync); `stride_m` round-trips through merge.
- `npx tsc --noEmit` clean.
- Device test: new permission prompt appears; a recent Watch run shows both cards and both columns; an old run (pre-watchOS 9) shows cadence, no stride card, "—" in Stride; backfill fills past runs once; a run with manual edits keeps them.

## Bar to do

- Run `supabase/migrations/2026-12-13-stride.sql` in the SQL Editor **before** opening the new app version (sync would send `stride_m`).
- Allow the new Health permission when asked.
