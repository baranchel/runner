# Effort Levels (Fast / Steady / Easy) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Work steps of Watch-plan runs get Fast / Steady / Easy, judged against the work steps of the 8 weeks before each run, with Bar's fallback rule when there is too little history.

**Architecture:** All rules live in the pure `src/healthkit/plan.ts` (`efforts()` inside `applyPlan`), which gains a `history` input (work-step paces) and a `historyFor(runs, startedAt)` helper. Plan goals gain `kind: 'work' | 'recovery'` so history takes work steps only. `importRuns.ts` passes history on import (oldest first) and in a re-run of the RA-40 backfill (flag `plan_backfill_5`). RA-42 needs no code change: `fromGoals()` already reads `goal.effort`.

**Tech Stack:** TypeScript, plain-node self-checks (`node <file>.check.ts`), `npx tsc --noEmit`. Expo dev build for the device test.

Spec: `docs/superpowers/specs/2026-11-29-effort-levels-design.md`.

> **Note (after review, 2026-11-29):** the code changed after this plan was run. `historyFor` takes only runs with 2+ work steps and steps that reached their goal (`reached`), dates use `parseIso`; floats need a real Fast step; `own` is only computed without refs; open steps drop an older goal; the backfill compares with sorted keys (`canon`). `src/healthkit/plan.ts` / `importRuns.ts` are the source of truth.

**Rules for whoever executes this:**
- Branch: `feature/effort-levels` (check `.git/HEAD`, file read only).
- **Never run git.** Where a step says "Commit", stop and list the files + message for Bar; he commits. Messages have no `Co-Authored-By` / AI attribution.
- Self-checks print a `MODULE_TYPELESS_PACKAGE_JSON` warning first; ignore it. Success = the last line `… all passed`.

## Files

- Modify `src/types/index.ts`: `Segment.goal.kind?`.
- Modify `src/healthkit/plan.ts`: constants, `namedGroups`, `refsFrom`, `historyFor`, new `efforts()`, `toSegment` sets `kind`, `applyPlan(segs, plan, history = [])`.
- Modify `src/healthkit/plan.check.ts`: updated expectations + new cases.
- Modify `src/healthkit/importRuns.ts`: history on import and in the backfill, flag `_5`.
- Modify `src/subtypes/subtypes.check.ts`: Fast + Steady case.
- Docs: `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`.

---

### Task 1: `goal.kind` on plan steps

**Files:**
- Modify: `src/types/index.ts:14-16`
- Modify: `src/healthkit/plan.ts` (`toSegment`, last line)
- Test: `src/healthkit/plan.check.ts:33-34`

- [ ] **Step 1: Update the two goal expectations (failing test)**

In `src/healthkit/plan.check.ts` replace

```ts
eq(done![1].goal, { km: 0.8, paceSec: 225, effort: 'fast', block: [0, 0, 3, 2] }, 'work goal')
eq(done![2].goal, { sec: 90, effort: 'rest', block: [0, 0, 3, 2] }, 'recovery goal (jog: 450 s/km)')
```

with

```ts
eq(done![1].goal, { km: 0.8, paceSec: 225, effort: 'fast', kind: 'work', block: [0, 0, 3, 2] }, 'work goal')
eq(done![2].goal, { sec: 90, effort: 'rest', kind: 'recovery', block: [0, 0, 3, 2] }, 'recovery goal (jog: 450 s/km)')
```

- [ ] **Step 2: Run, expect FAIL**

Run: `node src/healthkit/plan.check.ts`
Expected: `Error: work goal: expected {"km":0.8,"paceSec":225,"effort":"fast","kind":"work",…}, got {…"effort":"fast","block":…}`

- [ ] **Step 3: Add the field to the type**

In `src/types/index.ts` replace

```ts
   *  block = [blockIndex, iteration, iterations, stepsPerIteration]. */
  goal?: { km?: number; sec?: number; paceSec?: number; effort: Effort; block: [number, number, number, number] }
```

with

```ts
   *  block = [blockIndex, iteration, iterations, stepsPerIteration]; kind = the plan step's purpose
   *  (absent on runs saved before effort levels, until the plan backfill rewrites them). */
  goal?: { km?: number; sec?: number; paceSec?: number; effort: Effort; kind?: 'work' | 'recovery'; block: [number, number, number, number] }
```

- [ ] **Step 4: Set it in `toSegment`**

In `src/healthkit/plan.ts` replace

```ts
  return { ...s, type, label: `${kind} · ${amount({ ...amt, effort })}`, goal: { ...amt, ...pace, effort, block: p.block! } }
```

with

```ts
  return { ...s, type, label: `${kind} · ${amount({ ...amt, effort })}`, goal: { ...amt, ...pace, effort, kind: p.kind === 'work' ? 'work' : 'recovery', block: p.block! } }
```

- [ ] **Step 5: Run, expect PASS**

Run: `node src/healthkit/plan.check.ts` → `plan.check: all passed`
Run: `node src/subtypes/subtypes.check.ts` → `subtypes.check: all passed`

- [ ] **Step 6: Commit (Bar)**

Files: `src/types/index.ts`, `src/healthkit/plan.ts`, `src/healthkit/plan.check.ts`
Message: `Workout plan: steps keep their plan purpose (goal.kind: work / recovery)`

---

### Task 2: Fast / Steady / Easy in `efforts()`

**Files:**
- Modify: `src/healthkit/plan.ts` (constants, `efforts`, `applyPlan`)
- Test: `src/healthkit/plan.check.ts`

- [ ] **Step 1: Update the old fast / easy case and add the new cases (failing test)**

In `src/healthkit/plan.check.ts` replace

```ts
// work steps split into fast / easy by pace (gap > 30 s/km)
```

with

```ts
// two work paces 65 s/km apart (no history): fast / steady (≤ 65 s/km)
```

and replace

```ts
eq(fe!.map(s => s.goal!.effort), ['fast', 'easy', 'fast', 'easy'], 'fast / easy work')
```

with

```ts
eq(fe!.map(s => s.goal!.effort), ['fast', 'steady', 'fast', 'steady'], 'fast / steady work')
```

Then insert right before the final `console.log('plan.check: all passed')`:

```ts
// effort levels: Fast / Steady / Easy against the 8 weeks before the run (history), else the run's own paces
const H = [...Array(4).fill(300), ...Array(4).fill(345), ...Array(4).fill(390)]  // 5:00 / 5:45 / 6:30, 12 steps
const eff = (paces: number[], history: number[] = [], paceSec: (number | undefined)[] = []) => {
  const p: Plan = { blocks: [{ iterations: 1, steps: paces.map((_, i) => ({ purpose: 'work' as const, goal: { km: 1 }, ...(paceSec[i] ? { paceSec: paceSec[i] } : {}) })) }] }
  return applyPlan(paces.map(x => seg(1, x)), p, history)!.map(s => s.goal!.effort)
}
eq(eff([305, 350, 395], H), ['fast', 'steady', 'easy'], 'history: nearest of 3 reference paces')
eq(eff([305, 350], H), ['fast', 'steady'], "Bar's 8 / 2.5: fast then steady")
eq(eff([345, 390], H), ['steady', 'easy'], 'history decides: no fast step in this run')
eq(eff([345, 390]), ['fast', 'steady'], 'no history: own paces')
eq(eff([345, 390], [300, 300, 300, 345, 345, 345, 390, 390, 390]), ['fast', 'steady'], 'history < 10 steps → own paces')
eq(eff([345, 390], [...Array(6).fill(300), ...Array(6).fill(390)]), ['fast', 'steady'], 'history with 2 levels → own paces')
eq(eff([322.5, 345], H), ['fast', 'steady'], 'tie (22.5 s/km from 5:00 and 5:45) → the faster reference')
eq(eff([300, 345, 390]), ['fast', 'steady', 'easy'], 'own paces: 3 groups')
eq(eff([300, 360]), ['fast', 'steady'], 'own paces: 2 groups, 60 s/km apart → steady')
eq(eff([300, 370]), ['fast', 'easy'], 'own paces: 2 groups, 70 s/km apart → easy')
eq(eff([300, 315]), ['fast', 'fast'], 'own paces: < 20 s/km apart → one group, all fast')
eq(eff([300, 330, 360, 400]), ['fast', 'steady', 'steady', 'easy'], 'own paces: 4 groups → the middle ones steady')
eq(eff([345, 345], [], [300, 390]), ['fast', 'easy'], 'plan target pace wins over the pace run')
eq(applyPlan([seg(2, 660), seg(6.02, 1500), seg(1.5, 540)], pTempo, H)![1].goal!.effort, 'steady', 'single work step stays steady with history')
```

- [ ] **Step 2: Run, expect FAIL**

Run: `node src/healthkit/plan.check.ts`
Expected: `Error: fast / steady work: expected ["fast","steady","fast","steady"], got ["fast","easy","fast","easy"]`

- [ ] **Step 3: Replace the constants**

In `src/healthkit/plan.ts` replace

```ts
const STEP_GAP = 30     // s/km: work paces further apart than this are fast vs easy
```

with

```ts
const LEVEL_GAP = 20    // s/km: sorted work paces jumping by this much or more start a new effort group
const STEADY_MAX = 65   // s/km: with two groups, the slower is steady when within this of fast, else easy (Bar 2026-11-29)
const WINDOW_DAYS = 56  // history: work steps of plan runs in the 8 weeks before the run
const MIN_HISTORY = 10  // fewer history steps (or fewer than 3 groups) → the run's own paces decide
```

(`WINDOW_DAYS` is used in Task 3.)

- [ ] **Step 4: Replace `efforts()`**

In `src/healthkit/plan.ts` replace the whole block from `/** Effort per block step position: the plan's target pace, else (work steps only) the median pace actually run there. */` down to the closing `}` of `efforts` (the line before `function toSegment`) with:

```ts
interface Group { pace: number; effort: Effort; members: number[] }
/** Paces → groups (sorted; a jump ≥ LEVEL_GAP starts a new one), fastest first, named by Bar's rule:
 *  fastest = fast; 3+ groups → slowest easy, the rest steady; 2 groups → steady within STEADY_MAX of fast, else easy. */
function namedGroups(paces: number[]): Group[] {
  const gs: number[][] = []
  for (const p of [...paces].sort((a, b) => a - b)) {
    const g = gs[gs.length - 1]
    if (g && p - g[g.length - 1] < LEVEL_GAP) g.push(p)
    else gs.push([p])
  }
  return gs.map((members, i) => {
    const pace = median(members)
    const effort: Effort = i === 0 ? 'fast'
      : gs.length === 2 ? (pace - median(gs[0]) <= STEADY_MAX ? 'steady' : 'easy')
      : i === gs.length - 1 ? 'easy' : 'steady'
    return { pace, effort, members }
  })
}

/** Reference paces from history: only with ≥ MIN_HISTORY steps and all three levels, else null. */
function refsFrom(history: number[]): Group[] | null {
  if (history.length < MIN_HISTORY) return null
  const gs = namedGroups(history)
  return gs.length >= 3 ? gs : null
}

/** Effort per block step position. Pace = the plan's target pace, else (work steps only) the median pace run there.
 *  Work: the nearest reference pace from history (tie → the faster), else this run's own groups. */
function efforts(rec: Segment[], steps: Planned[], history: number[]): Map<string, Effort> {
  const ran = new Map<string, number[]>()
  rec.forEach((s, i) => {
    const p = steps[i].pos
    if (p && s.distanceKm > 0) ran.set(p, [...(ran.get(p) ?? []), s.timeSec / s.distanceKm])
  })
  const pos = new Map<string, { kind: Kind; pace: number | null }>()
  for (const p of steps) if (p.pos && !pos.has(p.pos)) {
    const r = ran.get(p.pos)
    pos.set(p.pos, { kind: p.kind, pace: p.paceSec ?? (r && p.kind === 'work' ? median(r) : null) })
  }
  const work = [...pos.values()].filter(x => x.kind === 'work' && x.pace != null).map(x => x.pace!)
  const refs = refsFrom(history)
  const own = namedGroups(work)
  const level = (p: number): Effort => refs
    ? refs.reduce((b, r) => (Math.abs(r.pace - p) < Math.abs(b.pace - p) ? r : b)).effort
    : own.find(g => g.members.includes(p))!.effort
  const fast = work.filter(p => level(p) === 'fast')
  const fastPace = fast.length ? median(fast) : work.length ? Math.min(...work) : null
  const single = steps.filter(p => p.kind === 'work').length === 1
  const out = new Map<string, Effort>()
  for (const [k, x] of pos) out.set(k, x.kind === 'work'
    ? (single ? 'steady' : x.pace == null ? 'fast' : level(x.pace))
    : x.pace != null && fastPace != null && x.pace - fastPace < FLOAT ? 'easy' : 'rest')
  return out
}
```

Notes: `refs` is sorted fastest first and `reduce` only switches on a strictly nearer one, so a tie keeps the faster. A float (recovery with a planned pace) is measured from the median Fast pace, or from the fastest work pace when the run has no Fast step.

- [ ] **Step 5: Pass history through `applyPlan`**

In `src/healthkit/plan.ts` replace

```ts
 *  missing their goal; the last recorded step is never checked) → the same array back, so RA-42 guesses. */
export function applyPlan(segs: Segment[] | null, plan: Plan | null): Segment[] | null {
```

with

```ts
 *  missing their goal; the last recorded step is never checked) → the same array back, so RA-42 guesses.
 *  history = historyFor(runs, this run's startedAt): the work-step paces its efforts are judged against. */
export function applyPlan(segs: Segment[] | null, plan: Plan | null, history: number[] = []): Segment[] | null {
```

and replace `const eff = efforts(rec, steps)` with `const eff = efforts(rec, steps, history)`.

- [ ] **Step 6: Run, expect PASS**

Run: `node src/healthkit/plan.check.ts` → `plan.check: all passed`
Run: `node src/subtypes/subtypes.check.ts` → `subtypes.check: all passed`

- [ ] **Step 7: Commit (Bar)**

Files: `src/healthkit/plan.ts`, `src/healthkit/plan.check.ts`
Message: `Workout plan: Fast / Steady / Easy work steps from reference paces, own-pace fallback`

---

### Task 3: `historyFor`

**Files:**
- Modify: `src/healthkit/plan.ts` (new export after `refsFrom`)
- Test: `src/healthkit/plan.check.ts`

- [ ] **Step 1: Failing test**

In `src/healthkit/plan.check.ts` change the import line to

```ts
import { applyPlan, historyFor, unroll, type Plan } from './plan.ts'
```

and insert right before the final `console.log('plan.check: all passed')`:

```ts
// history = work steps of runs in the 56 days before the run; recoveries and runs without goals don't count
const day = (d: number) => new Date(Date.UTC(2026, 10, 1) + d * 86400e3).toISOString()
const gstep = (sec: number, kind: 'work' | 'recovery'): Segment =>
  ({ ...seg(1, sec), goal: { km: 1, effort: kind === 'work' ? 'fast' : 'rest', kind, block: [0, 0, 1, 2] } })
const past = [
  { startedAt: day(0), segments: [gstep(300, 'work'), gstep(420, 'recovery')] },   // 60 days before day 60: out
  { startedAt: day(10), segments: [gstep(310, 'work'), gstep(420, 'recovery')] },  // in
  { startedAt: day(59), segments: [gstep(320, 'work'), seg(1, 330)] },             // in; the step without a goal doesn't count
  { startedAt: day(60), segments: [gstep(330, 'work')] },                          // the run itself: out
  { startedAt: day(61), segments: [gstep(340, 'work')] },                          // after: out
  { startedAt: null, segments: [gstep(350, 'work')] },                             // no start time: out
]
eq(historyFor(past, day(60)), [310, 320], 'history window')
eq(historyFor(past, null), [], 'no start time → no history')
```

- [ ] **Step 2: Run, expect FAIL**

Run: `node src/healthkit/plan.check.ts`
Expected: `SyntaxError: The requested module './plan.ts' does not provide an export named 'historyFor'`

- [ ] **Step 3: Implement**

In `src/healthkit/plan.ts` insert after `refsFrom`:

```ts
/** Work-step paces (s/km) of plan runs that started in the WINDOW_DAYS before `startedAt` (the run itself excluded).
 *  ponytail: scans every run per call (O(n²) on a first import); index by date if imports get slow. */
export function historyFor(runs: { startedAt: string | null; segments: Segment[] | null }[], startedAt: string | null): number[] {
  if (!startedAt) return []
  const end = Date.parse(startedAt), start = end - WINDOW_DAYS * 86400e3
  return runs.flatMap(r => {
    const t = r.startedAt ? Date.parse(r.startedAt) : NaN
    return t >= start && t < end
      ? (r.segments ?? []).filter(s => s.goal?.kind === 'work' && s.distanceKm > 0).map(s => s.timeSec / s.distanceKm)
      : []
  })
}
```

- [ ] **Step 4: Run, expect PASS**

Run: `node src/healthkit/plan.check.ts` → `plan.check: all passed`

- [ ] **Step 5: Commit (Bar)**

Files: `src/healthkit/plan.ts`, `src/healthkit/plan.check.ts`
Message: `Workout plan: effort history = work steps of the 8 weeks before a run`

---

### Task 4: Pass history on import and in the backfill

**Files:**
- Modify: `src/healthkit/importRuns.ts:12,16,71,111,140-150`

No self-check covers this file (it needs HealthKit); `tsc` + the device test do.

- [ ] **Step 1: Import and flag**

Replace `import { applyPlan } from './plan'` with

```ts
import { applyPlan, historyFor } from './plan'
```

Replace

```ts
const PLAN_BACKFILL = 'plan_backfill_4'  // RA-40: saved runs got plans + Watch step distances once (_4: goals kept beside open steps)
```

with

```ts
const PLAN_BACKFILL = 'plan_backfill_5'  // RA-40: saved runs got plans + Watch step distances once (_4: goals kept beside open steps; _5: Fast / Steady / Easy levels + goal.kind)
```

- [ ] **Step 2: History on import**

Replace

```ts
  const todo = pickNew(cands, saved)
```

with

```ts
  const todo = pickNew(cands, saved)  // oldest first: each run's effort history holds the runs before it
  // effort levels: every saved run + each run imported below (a first import still judges a run by its own 8 weeks)
  const past = useRunStore.getState().runs.map(r => ({ startedAt: r.startedAt, segments: r.segments }))
```

and replace

```ts
    const segments = applyPlan(withStepKm(mapped.segments, kms), plan)
```

with

```ts
    const segments = applyPlan(withStepKm(mapped.segments, kms), plan, historyFor(past, mapped.startedAt))
    past.push({ startedAt: mapped.startedAt, segments })
```

(`pickNew` in `src/healthkit/dedupe.ts` already returns oldest first.)

- [ ] **Step 3: History in the backfill**

In `backfillPlans` replace

```ts
    const todo = loadRuns().map(rowToRun).filter(r =>
      r.source === 'apple_health' && (r.segments?.length ?? 0) >= 2)
```

with

```ts
    const all = loadRuns().map(rowToRun)
    // oldest first, so each run's effort history (the runs before it) already has its new levels
    const todo = all.filter(r => r.source === 'apple_health' && (r.segments?.length ?? 0) >= 2)
      .sort((a, b) => (a.startedAt ? Date.parse(a.startedAt) : 0) - (b.startedAt ? Date.parse(b.startedAt) : 0))
```

and replace

```ts
      const segments = applyPlan(real, plan)
      if (JSON.stringify(segments) !== JSON.stringify(r.segments)) { writeChange('runs', 'update', { id: r.id, segments }); changed++ }
```

with

```ts
      const segments = applyPlan(real, plan, historyFor(all, r.startedAt))
      if (JSON.stringify(segments) !== JSON.stringify(r.segments)) { writeChange('runs', 'update', { id: r.id, segments }); changed++ }
      r.segments = segments  // the later runs' history sees the new levels
```

(`r` is an object inside `all`, so the update is what later runs' `historyFor(all, …)` reads. The compare runs before it.)

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no output, exit 0.

- [ ] **Step 5: Commit (Bar)**

Files: `src/healthkit/importRuns.ts`
Message: `Import: judge plan runs against their own 8 weeks, re-run the plan backfill once for effort levels`

---

### Task 5: Sub-type check for Fast + Steady

**Files:**
- Test: `src/subtypes/subtypes.check.ts` (after the `'distance recovery → builder'` line)

- [ ] **Step 1: Add the case**

Insert after `eq(tabFor({ blocks: [{ reps: 6, steps: [{ km: 0.8, effort: 'fast' }, { km: 0.2, effort: 'rest' }] }] }), 'builder', 'distance recovery → builder')`:

```ts
// effort levels: a Fast + Steady plan (Bar's 8 / 2.5) → F / S, same key with or without a target pace
const fs = (paceSec?: number) => fromGoals([
  gseg({ sec: 480, ...(paceSec ? { paceSec } : {}), effort: 'fast', kind: 'work', block: [0, 0, 1, 2] }, 1.6, 480),
  gseg({ sec: 150, effort: 'steady', kind: 'work', block: [0, 0, 1, 2] }, 0.45, 150)])
eq(label(fs()), '8′ F / 2′30″ S', 'goals: fast + steady label')
eq(key(fs(300)), key(fs()), 'goals: fast + steady key ignores pace')
```

- [ ] **Step 2: Run, expect PASS** (no production change: this pins RA-42's existing behaviour)

Run: `node src/subtypes/subtypes.check.ts` → `subtypes.check: all passed`

- [ ] **Step 3: Commit (Bar)**

Files: `src/subtypes/subtypes.check.ts`
Message: `Sub-types: check a Fast + Steady plan label and key`

---

### Task 6: Docs

**Files:**
- Modify: `architecture.md` (the "Workout plans (RA-40)" bullet, ~line 293)
- Modify: `CLAUDE.md` (the "Workout plans (RA-40)" line)
- Modify: `docs/HANDOFF.md`

- [ ] **Step 1: `architecture.md`**

At the end of the "Workout plans (RA-40)" bullet, replace `plus a one-off backfill of saved runs (meta `plan_backfill_2`, only when the module exists).` with:

```md
plus a one-off backfill of saved runs (meta `plan_backfill_5`, oldest first, only when the module exists). **Effort levels (2026-11-29):** work steps get Fast / Steady / Easy. Reference paces = the work steps (`goal.kind === 'work'`) of plan runs in the 56 days before the run (`historyFor`), grouped by pace jumps ≥ 20 s/km; used only with ≥ 10 steps and 3+ groups, each step taking the nearest. Otherwise the run's own paces, same grouping: fastest Fast; 3+ groups → slowest Easy, middle Steady; 2 groups → Steady within 65 s/km of Fast, else Easy. Plan target pace wins over the pace run; a single work step stays Steady; a recovery is Rest unless the plan gives it a float pace. Decided at import, so old runs keep the levels of their own time. Runs without a plan keep fast / rest. Spec `docs/superpowers/specs/2026-11-29-effort-levels-design.md`.
```

- [ ] **Step 2: `CLAUDE.md`**

In the "Workout plans (RA-40)" line, replace `Segments get `goal` from the plan; RA-42 `fromGoals()` uses it.` with:

```md
Segments get `goal` (with `kind` work / recovery) from the plan; RA-42 `fromGoals()` uses it. Work-step effort (Fast / Steady / Easy) is judged against the 8 weeks before the run (`historyFor`); see `architecture.md` → Workout plans.
```

- [ ] **Step 3: `docs/HANDOFF.md`**

Add a bullet under the current-work section:

```md
- **Effort levels (`feature/effort-levels`, 2026-11-29): implemented, not device-tested.** Spec `docs/superpowers/specs/2026-11-29-effort-levels-design.md`, plan `docs/superpowers/plans/2026-11-29-effort-levels.md`. Watch-plan work steps get Fast / Steady / Easy against the work steps of the 8 weeks before the run (else Bar's own-pace rule); recoveries are Rest unless the plan sets a float pace. Backfill flag `plan_backfill_5` re-runs once on the next app start (dev build with the WorkoutPlan module, no new build needed). Starting values to tune on device: 20 s/km group jump, 65 s/km steady line, 56 days, 10 steps. Known: without history, a run of 400 m @ 3:45 + 200 m @ 3:20 splits into Steady + Fast (25 s/km apart); with history both are Fast.
```

- [ ] **Step 4: Commit (Bar)**

Files: `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`, `docs/superpowers/specs/2026-11-29-effort-levels-design.md`, `docs/superpowers/plans/2026-11-29-effort-levels.md`
Message: `docs: effort levels design, plan, architecture and handoff`

---

### Task 7: Device test (Bar)

- [ ] **Step 1:** `npx expo start --dev-client`, open the app on the iPhone (existing dev build). The backfill runs once in the background after the import.
- [ ] **Step 2:** Open the 8 / 2.5 run on Run detail: the first step is Fast, the second Steady (sub-type chip `… F / … S`).
- [ ] **Step 3:** Open two interval runs from about a year ago: reps still Fast.
- [ ] **Step 4:** Runs tab → filter the Intervals type → Sub-type: the same workouts are grouped together; note any run whose levels look wrong (date + steps), so the starting values can be tuned.
