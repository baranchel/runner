# Efforts only on Fartlek, or when the user sets them — design (2026-12-09)

Branch: `bug-fixes`. Found while device-testing RA-47 (Filter Intervals by Type).

## Problem

Every sub-type step must carry an effort (Fast / Steady / Easy / Rest). On Watch-plan runs the efforts come from
the app's 8-week guess (effort levels, `plan.ts`), and **Confirm** on the New run card saves that guess as the
user's sub-type. Bar doesn't think of his interval or tempo steps as Fast / Steady / Easy — those are for fartlek.
Results: RA-47 shows effort pills the user never chose, and one workout can split into two sub-types when the guess
says Steady one week and Fast the next (the match key includes effort).

## Decisions (Bar, 2026-12-09)

1. A work step is plain **Work** unless the user gives it Fast / Steady / Easy. Rest stays Rest.
2. Efforts are **guessed only on Fartlek runs** (as today). Every other run has efforts only when set by hand.
3. Saved sub-types already holding guessed efforts are **cleaned once** (choice A).

## Design

### 1. New effort value `work`

- `Effort = 'work' | 'fast' | 'steady' | 'easy' | 'rest'` (`src/types/index.ts`). `work` = a work step with no
  intensity. `EFFORT_LABEL.work = 'Work'`, initial `''` → labels show no letter (`2′ / 1′`, `3 × 800 m / 90 s`).
- No schema change: `runs.sub_type` is JSON; the new string fits. Old app versions never see it (single user).
- Key / matching unchanged in logic: `work` is just another effort, so two Intervals runs with the same steps
  always share a key.

### 2. Guess only on Fartlek

- A Fartlek run = its run type's name is "Fartlek" (case-insensitive), the same name rule RA-15 uses
  (`byName` in `src/autotype/suggest.ts`). One helper `isFartlek(typeName)`.
  - ponytail: by name; a renamed Fartlek type stops getting guesses. Add a type flag if that matters.
- `detect(run, typeDefault, fartlek)` gains a flag. Not Fartlek → its result goes through `plain(sub)`:
  fast / steady / easy → `work`, rest stays. Callers: `effectiveAll()` (needs the type names → pass the set of
  Fartlek type ids) and the New run card in `app/(tabs)/dashboard.tsx` (uses the suggested type's name).
- So **Confirm / Edit blocks** on a non-Fartlek run save Work / Rest only.
- Changing a run's type already clears its sub-type (RA-42); the next detect follows the new type.
- Unchanged: `Segment.goal.effort` (the Watch-step guess) stays for the pace-chart colours and RA-15's
  "changing efforts, no rest" Fartlek suggestion. It's internal and never saved into a non-Fartlek sub-type.

### 3. Sub-type sheet (`app/run/[id]/sub-type.tsx`)

- Effort picker lists **Work** first, then Fast / Steady / Easy / Rest. A new Builder step defaults to Work.
- `repsSub` / `singleSub` build `work` steps (were fast / steady). Reps / Single presets follow; the three
  fartlek presets keep their F / S / E.
- `tabFor`: Reps tab = first step `work` or `fast` (+ optional time rest); Single = one `work` or `steady` step.
  Old saved sub-types keep opening on the same tab.

### 4. One-time clean-up

- A one-off SQL migration (`supabase/migrations/2026-12-09-plain-work-effort.sql`), run once by Bar after the new code is on the phone. Not an app backfill: the app's meta flags live in `sync_state`, which logout wipes, so an in-app clean-up would re-run on every login and wipe efforts set by hand after it. The `touch` trigger bumps `updated_at`, so every device pulls the cleaned rows.
- Fartlek runs and runs without a saved sub-type are untouched. Hand-set efforts on non-Fartlek runs are lost too
  (they can't be told apart from a confirmed guess; ~10 days of use, accepted).

### 5. Knock-on effects

- RA-47 effort pills: no change needed. `work` isn't a pill (pills are fast / steady / easy), so they show only
  for efforts the user set or on Fartlek runs.
- "Two sub-types for one workout" (effort-levels note in HANDOFF) goes away for non-Fartlek runs.

## Checks

- `node src/subtypes/subtypes.check.ts`: `plain()` (F/S/E → work, rest kept, idempotent); detect on a Watch-plan
  interval run → Work / Rest when not Fartlek, F / S / E when Fartlek; labels with `work`; `tabFor` with `work`
  and with old fast / steady sub-types; builders make `work`.
- Clean-up pick (pure): which runs change — non-Fartlek with F/S/E yes; Fartlek, unsaved, already plain no.
- `node src/utils/segFilter.check.ts`: `work` efforts give no effort pills.
- `npx tsc --noEmit`.
- Device: the last Intervals run (confirmed with F / S) shows `3 × 800 m …` without letters after the clean-up,
  and no effort pills on its Segments screen; a Fartlek run keeps its efforts; the sheet's effort picker shows Work.

## Not in scope

- Recognising a renamed Fartlek type.
- Remembering which efforts were set by hand before the clean-up.
- Changing the effort-levels guess itself (`plan.ts`).
