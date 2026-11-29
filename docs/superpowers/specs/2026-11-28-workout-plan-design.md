# RA-40 Real Interval Step Names: workout plan module (design)

Branch `feature/step-names`. Background: `2026-11-28-step-names-spike.md`. Bar's probe showed all recent Watch interval runs carry a WorkoutKit plan. Approved with Bar 2026-11-28.

## Goal

For Watch custom-workout runs, use the workout's **plan** to give each step its real kind (warm-up / work / recovery / cool-down), its real goal (time or distance) and its target pace. RA-42 then builds the sub-type from the plan instead of guessing. Scope = option A: real step names on Run detail plus plan-based sub-types. Not in scope: showing the plan's name, plan editing, HR/cadence/power alerts.

## 1. Native module `modules/workout-plan/`

Local Expo module (Swift, `expo-modules-core`, autolinked from `modules/`). One function:

`getPlan(workoutUuid: string) → Plan | null`

- Fetches the `HKWorkout` by UUID (`HKQuery.predicateForObject(with:)`), then `try await workout.workoutPlan`.
- Returns `null` when: no plan (WorkoutKit throws an error, treated as "no plan"), the plan isn't `.custom`, iOS < 17, workout not found.
- Shape (units converted in Swift: lengths → km, durations → s, speeds → pace s/km):
  ```ts
  type Goal = { km: number } | { sec: number } | { open: true }
  type PlanStep = { goal: Goal; paceSec?: number }       // paceSec = target pace from a pace/speed alert
  type Plan = {
    warmup?: PlanStep
    blocks: { iterations: number; steps: (PlanStep & { purpose: 'work' | 'recovery' })[] }[]
    cooldown?: PlanStep
  }
  ```
- `paceSec` from the step's alert. For a speed **range** it's the middle of the two *paces* (3:40–3:50 → 3:45), for a single **target** it's that value, rounded to whole seconds. Other alerts (HR, cadence, power) are ignored.
- JS side: `src/healthkit/plan.ts` loads the module lazily with `requireOptionalNativeModule`, the same way `native.ts` does. In Expo Go it is `null`, so no plans and everything works as today.
- No new permission (workout read access already granted). **Needs one new EAS dev build.**

## 1b. The Watch's own step distance (added 2026-11-29)

Bar's backfill log showed step distances far off (a 400 m rep read 0.26 km, the jog after it 0.41 km; 0.8 km reps 0.45–0.68 km). Step distance was the distance samples prorated over each step's time; the Watch writes samples that span several steps, so fast and slow steps get averaged. Totals were right, the split wasn't.

- The module gets a second function `getStepKm(uuid) → number[] | null`: each `HKWorkoutActivity`'s `statistics(for: .distanceWalkingRunning).sumQuantity()` in step order (what Fitness shows). All or nothing.
- `withStepKm(segments, kms)` (`src/healthkit/mapWorkout.ts`) puts them on the step segments (the "Open" tail keeps its sample distance) and re-does the rep/rest colours by pace. Wrong count / null → unchanged.
- Import and backfill: `applyPlan(withStepKm(segments, kms), plan)`. The backfill flag became `plan_backfill_3` and only runs on a build that has `getStepKm`.
- With real distances the fit check is back to ±10 %, with a ±25 m floor. Bar's log after the build: 60 of 64 runs fit; the misses were 80–120 m sprints (+10–20 m) and 2025-12-06 (a real mess-up).

## 2. Applying the plan (pure, `src/healthkit/plan.ts`)

`unroll(plan)` → ordered planned steps: warm-up, each block's steps × iterations, cool-down. Each carries `kind` (`warmup` / `work` / `recovery` / `cooldown`), goal, paceSec and, inside blocks, `[blockIndex, iteration, iterations]`.

`applyPlan(segments, plan) → segments` works on the segments `stepSegments` already built (each Watch step = one segment; the trailing "Open" segment is left as is).

**Fit check.** If it fails, the segments come back unchanged and RA-42 guesses as today:
- recorded steps are matched to planned steps in order;
- more recorded steps than planned means no fit; fewer is fine (stopped early);
- the last recorded step isn't checked (may have been cut);
- at most **one** checked step may miss its goal: time goal ±5 s, distance goal ±10 % or ±25 m (whichever is larger; short sprints overshoot 10–20 m), against the Watch's own step distance (`getStepKm`, see §1b). Open goals always pass. One accidental skip still fits.

**Effort per step.** Decided per block step position, so every iteration agrees. A position's pace = its `paceSec` if the plan has one, else the median actual pace of that position's recorded steps.
- Work steps: if the work paces split into two groups with a gap > 30 s/km, the faster group is **fast** and the slower is **easy**. Otherwise all are **fast**. A plan with only one work step makes it **steady**.
- Recovery steps: **rest** (jog, walk, standing), unless the plan gives the recovery a target pace less than **120 s/km** slower than the fast steps → **easy** (a float). The pace actually run is not used (2026-11-29): a jog recovery sits near that line, so the same workout would flip between `6 × 800 m / 90 s` and `6 × (800 m F / 90 s E)` from run to run and split in the RA-42 filter. Bar's plans call floats "work".
- Warm-up / cool-down: no effort (dropped from sub-types as today).

**Result per segment** (plan fits):

| Planned | `type` | `label` |
|---|---|---|
| warm-up | `warmup` | Warm-up |
| work / easy recovery | `rep` (`main` for a single steady step) | kind · planned amount, e.g. "Work · 800 m", "Work · 4′" (Bar 2026-11-29) |
| rest recovery | `rest` | "Recovery · 90 s" |
| cool-down | `cooldown` | Cool-down |
| open goal | as above | Work / Recovery (no amount) |

New optional field on `Segment` (`src/types/index.ts`):
```ts
goal?: { km?: number; sec?: number; paceSec?: number; effort: Effort; block?: [number, number, number] }
```
Planned values are unrounded. No goal on open steps or warm-up/cool-down (they carry only type and label). `segments` is already JSON in SQLite and Supabase: **no migration, no SQLite version bump.**

**Import.** In `importRuns.ts`, after `mapWorkout`: `plan = await getPlan(uuid)` for runs with ≥ 2 activities, then `segments = applyPlan(segments, plan)` before `writeChange('runs', 'insert', …)`.

## 3. RA-42 detection from goals (`src/subtypes/subtypes.ts`)

In `detect()`, when segments have goals:
- **Blocks:** one sub-type block per plan block (`goal.block[0]`). Steps = the goals of iteration 0, as `{ km | sec, effort, paceSec? }`. Reps = the **planned** iterations, so a run stopped after 4 of 6 still groups with the same workout.
- Values are not rounded (the plan is exact), so "250 m" stays 250 m.
- A plan with one steady work step becomes a single-goal run (`6 km`, `20′`) with its paceSec.
- Labels and matching are RA-42's own: `label()` shows `@ pace` where it already does; `key()` ignores paceSec, so target pace still isn't part of matching. `targetVsActual()` then shows target vs actual on Run detail automatically.
- An open-goal step inside a block has no amount, so that run's sub-type falls back to guessing (its step names still come from the plan). Other steps keep their goals and target paces (2026-11-29: a lone open "get ready" block used to drop every goal). Target pace on Run detail reads the steps' `paceSec` first, so a sub-type saved before RA-40 doesn't hide it.
- Without goals: unchanged (guessing). Saved sub-types are never touched; only the detected one changes.

## 4. Backfill of older runs

Once, after `importNewRuns`, guarded by meta flag `plan_backfill_2` (renamed when the labels changed, so already-planned runs are relabelled). For each Apple Health run with ≥ 2 segments: `getPlan(id)`, then `applyPlan`, and if the segments differ, `writeChange('runs', 'update', { id, segments })`. Then one `syncNow()` and `load()`, and the flag is set. Segments are HealthKit-derived; type, notes, shoe, edits and sub_type aren't written. If the pass is interrupted, the flag isn't set and it runs again on the next start. Runs without a plan are re-asked each pass until the flag is set; that's acceptable for a one-off pass.

## Errors

- `getPlan` failures are caught per run and treated as no plan.
- A plan that doesn't fit leaves the segments unchanged.
- No case blocks or fails the import.

## Testing

- `node src/healthkit/plan.check.ts`: unroll (warm-up + 2 blocks + cool-down), clean fit, one miss fits, two misses don't, stopped early, too many steps, open goal, fast/easy split, recovery = rest unless a planned float pace, pace-range midpoint handled upstream (paceSec passed through).
- `node src/subtypes/subtypes.check.ts`: new cases for detection from goals (time reps 5 × 4′ / 1′, distance reps with paceSec, 250 m not rounded, stopped early keeps planned reps, single steady goal, fast/easy block label).
- `tsc`.
- Device (after the new dev build): the 4′/1′ run, the 22-step run from 2026-11-09 and the 9-step run from 2026-11-24 (same plan id). Check whether each run's plan matches that day's workout (snapshot) or the current one. Either way the fit check protects mismatches.
