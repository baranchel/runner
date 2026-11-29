# Effort Levels (Fast / Steady / Easy) — Design

Date: 2026-11-29 · Branch: `feature/effort-levels` · Builds on RA-40 (`src/healthkit/plan.ts`) and RA-42 (`src/subtypes/`)

## Goal

Work steps of a Watch-plan run get one of three efforts, **Fast / Steady / Easy**, judged against Bar's own running at the time of that run. Today a multi-step plan only gets fast or easy (gap > 30 s/km), so a Fast-then-Steady session (Bar's 8 / 2.5) comes out Fast twice.

Why not HR zones: HR lags. A 2′ easy step right after a hard rep still shows hard-rep HR. Why not easy-run pace: Bar's Z2 runs are ~8:00/km, but easy *inside a workout* is ~6:30 (steady ~5:45, fast ≤ 5:00). So the reference paces come only from workout steps.

## Scope

- **Only runs with a Watch plan** (RA-40 matched the plan), **only work steps**. A run without a plan keeps fast / rest from `stepSegments` (an easy rep and a recovery jog look the same there).
- Decided **once, at import**, and saved on the steps. A run is judged against the 8 weeks before it, so old runs never change as Bar gets faster.
- No Profile setting for the reference paces (a step can still be changed in the sub-type Edit sheet). Add one only if the learned values are wrong on the device.

## Rules

1. **History:** the paces of the work steps (`goal.kind === 'work'`) of plan runs that started in the **56 days before this run**. Each work step's pace = time / distance. Only runs with 2+ work steps (a tempo / Z2 run done as a Watch workout isn't a workout pace), and only steps that reached their goal count (a rep cut short, e.g. the run's last step or the one allowed miss, isn't a real pace). Recovery, warm-up and cool-down steps never count.
2. **Grouping** (used for history and fallback): sort the paces; a jump of **≥ 20 s/km** between neighbours starts a new group; group pace = its median.
3. **Naming groups** (Bar's rule): the fastest group is **Fast**. Three or more groups: the slowest is **Easy**, the ones between are **Steady**. Two groups: the second is **Steady** when it is within **65 s/km** of Fast, else **Easy**. One group: Fast.
4. **Reference paces** = the named history groups. They are used only when the history has **≥ 10 work steps and all three levels**; otherwise rule 6.
5. **A run's work steps:** the pace of a block step position = the plan's target pace when set, else the median pace run at that position (as today). With reference paces, each position takes the **nearest** reference (tie → the faster one).
6. **Fallback** (no usable reference paces): rules 2–3 applied to this run's own work-step position paces.
7. **Unchanged:** a plan with a single work step → Steady. A recovery → Rest, unless the plan gives it a target pace < 120 s/km slower than the run's Fast steps → Easy (float); a run with no Fast step has no floats. Segment type: steady → `main`, fast / easy → `rep`, rest → `rest`.

20 s/km, 65 s/km, 56 days and 10 steps are starting values, to tune on Bar's runs.

## Data and flow

- **`src/healthkit/plan.ts`** (pure): `applyPlan(segs, plan, history?)`, `history` = work-step paces (s/km) from the window. `efforts()` follows the rules above. A pure helper builds the history from saved runs: `historyFor(runs, startedAt)` (work steps of runs with goals, 56 days before `startedAt`).
- **`Segment.goal`** gains `kind: 'work' | 'recovery'` (`src/types/index.ts`), so the history can take work steps only (an easy work step and a float recovery otherwise look the same).
- **Import** (`src/healthkit/importRuns.ts`): new runs are handled oldest first; the saved runs are read once, and each newly imported run is added to that list, so every run on a first import still sees only its own 8 weeks.
- **Saved runs:** the RA-40 backfill runs once more (flag `plan_backfill_4` → `plan_backfill_5`), oldest first, with the same history. As today it only rewrites `segments` (HealthKit-derived). Type, notes, shoe, edits and a saved sub-type are not written; a saved sub-type wins over the detected one.
- **RA-42:** no change. `fromGoals()` reads `goal.effort`, so a Fast + Steady plan → `N × (… F / … S)` and the filter groups by it.
- **Cloud:** none. Segments already sync; no schema change or migration.

## Testing

- `node src/healthkit/plan.check.ts`: reference paces from history (~5:00 / 5:45 / 6:30, ≥ 10 steps → F / S / E); nearest reference (5:10 + 5:50 → Fast + Steady, Bar's 8 / 2.5); window (steps > 56 days before or after the run ignored); < 10 steps or only 2 levels → fallback; fallback with 3 groups → F / S / E, 2 groups → F / S (≤ 65) or F / E (> 65), 1 group → Fast; plan target pace wins over run pace; single work step stays Steady; recovery stays Rest and never enters the history; existing plan tests still pass.
- `node src/subtypes/subtypes.check.ts`: a Fast + Steady plan → `N × (… F / … S)`, same key across runs.
- `npx tsc --noEmit`.
- Device (Bar, dev build with the WorkoutPlan module): after the backfill, the 8 / 2.5 run shows Fast then Steady on Run detail; interval runs from ~a year ago still show Fast reps; Runs tab sub-type filter groups the same workouts.

## Not in scope

Runs without a Watch plan; a Profile setting for the reference paces; grade-adjusted pace (hills, heat); HR-based effort; partial use of history with only two levels.
