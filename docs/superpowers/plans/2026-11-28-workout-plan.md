# RA-40 Workout Plan Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Subagents: Sonnet minimum. **Never run git** (Bar commits); at the end list the files per commit.

**Goal:** Watch custom-workout runs get real step kinds, goals and target paces from the workout's WorkoutKit plan, and RA-42 builds the sub-type from it instead of guessing.

**Architecture:** A small local Expo module (`modules/workout-plan/`, Swift) returns a run's plan as JSON. Pure TS (`src/healthkit/plan.ts`) unrolls it, checks that it fits the recorded steps and rewrites the segments (type, label, `goal`). `subtypes.ts` builds the sub-type from segment goals when present. The import applies plans to new runs, and a one-off backfill applies them to saved ones.

**Tech Stack:** Expo 58 modules (`expo-modules-core`, Swift, WorkoutKit/HealthKit), TypeScript, node self-checks.

Spec: `docs/superpowers/specs/2026-11-28-workout-plan-design.md`. Branch: `feature/step-names`.

**Deviations from the spec (decided while planning):**
- The open-goal steps of a plan are labelled "Work" / "Recovery", not "Open". "Open" stays the marker for the time after the last step (`stepSegments`), and `applyPlan` relies on it.
- `goal.block` = `[blockIndex, iteration, iterations, stepsPerIteration]`. The 4th number lets `fromGoals` tell when iteration 0 is incomplete.
- If any block step has an open goal, no segment gets a `goal`. Labels and types still come from the plan, and the sub-type is guessed.
- Planned km are rounded to 2 decimals and seconds/pace to whole numbers, because `subProblem()` rejects anything finer and Dashboard Confirm checks it.
- The JS loader goes into `src/healthkit/native.ts` (it already holds the HealthKit loader), so `plan.ts` stays pure and node-runnable.

## File structure

| File | Responsibility |
|---|---|
| `src/types/index.ts` (modify) | `Segment.goal` |
| `src/healthkit/plan.ts` (create) | pure: `Plan` types, `unroll`, `applyPlan` |
| `src/healthkit/plan.check.ts` (create) | self-check for plan.ts |
| `src/subtypes/subtypes.ts` (modify) | `fromGoals`, used first in `detect()` |
| `src/subtypes/subtypes.check.ts` (modify) | goal cases |
| `modules/workout-plan/expo-module.config.json` (create) | autolinking config |
| `modules/workout-plan/ios/WorkoutPlan.podspec` (create) | pod |
| `modules/workout-plan/ios/WorkoutPlanModule.swift` (create) | `getPlan(uuid)` |
| `src/healthkit/native.ts` (modify) | `getPlan()` JS loader (null in Expo Go) |
| `src/healthkit/importRuns.ts` (modify) | apply plan on import + one-off backfill |
| `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md` (modify) | docs |

---

### Task 1: `Segment.goal` + pure plan logic

**Files:**
- Modify: `src/types/index.ts` (interface `Segment`, line 8)
- Create: `src/healthkit/plan.ts`
- Test: `src/healthkit/plan.check.ts`

- [ ] **Step 1: Add `goal` to `Segment`**

In `src/types/index.ts` replace the `Segment` interface with:

```ts
export interface Segment {
  type: 'warmup' | 'rep' | 'rest' | 'main' | 'cooldown'
  label: string
  distanceKm: number
  timeSec: number
  avgHr: number | null
  /** RA-40: the planned goal of a Watch workout step (from its WorkoutKit plan); absent = no plan / open goal.
   *  block = [blockIndex, iteration, iterations, stepsPerIteration]. */
  goal?: { km?: number; sec?: number; paceSec?: number; effort: Effort; block: [number, number, number, number] }
}
```

(`Effort` is declared further down in the same file; TS allows that.)

- [ ] **Step 2: Write the failing self-check**

Create `src/healthkit/plan.check.ts`:

```ts
// Run: node src/healthkit/plan.check.ts
import type { Segment } from '../types/index.ts'
import { applyPlan, unroll, type Plan } from './plan.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const seg = (km: number, sec: number, label = 'Step'): Segment =>
  ({ type: 'rep', label, distanceKm: km, timeSec: sec, avgHr: null })
const OPEN = seg(0.1, 30, 'Open')
const labels = (s: Segment[] | null) => s!.map(x => x.label)
const types = (s: Segment[] | null) => s!.map(x => x.type)

// 6 × 800 m @ 3:45 / 90 s, warm-up 10′, open cool-down
const p800: Plan = {
  warmup: { goal: { sec: 600 } },
  blocks: [{ iterations: 3, steps: [
    { purpose: 'work', goal: { km: 0.8 }, paceSec: 225 },
    { purpose: 'recovery', goal: { sec: 90 } },
  ] }],
  cooldown: { goal: { open: true } },
}
eq(unroll(p800).map(s => s.kind), ['warmup', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'cooldown'], 'unroll order')
eq(unroll(p800)[3].block, [0, 1, 3, 2], 'unroll block tuple')

const reps = (kms: number[]) => kms.flatMap(km => [seg(km, 180), seg(0.2, 90)])
const clean = [seg(2, 600), ...reps([0.81, 0.8, 0.79]), seg(1.5, 540), OPEN]
const done = applyPlan(clean, p800)
eq(labels(done), ['Warm-up', '800 m', '90 s', '800 m', '90 s', '800 m', '90 s', 'Cool-down', 'Open'], 'clean fit labels')
eq(types(done), ['warmup', 'rep', 'rest', 'rep', 'rest', 'rep', 'rest', 'cooldown', 'rep'], 'clean fit types (Open untouched)')
eq(done![1].goal, { km: 0.8, paceSec: 225, effort: 'fast', block: [0, 0, 3, 2] }, 'work goal')
eq(done![2].goal, { sec: 90, effort: 'rest', block: [0, 0, 3, 2] }, 'recovery goal (jog: 450 s/km)')
eq(done![0].goal, undefined, 'warm-up has no goal')
eq(done![1].distanceKm, 0.81, 'measured values kept')

// one accidental skip still fits; two misses don't (same array back)
const oneMiss = [seg(2, 600), ...reps([0.81, 0.3, 0.79]), seg(1.5, 540), OPEN]
eq(labels(applyPlan(oneMiss, p800))[3], '800 m', 'one miss fits')
const twoMiss = [seg(2, 600), ...reps([0.3, 0.3, 0.79]), seg(1.5, 540), OPEN]
eq(applyPlan(twoMiss, p800) === twoMiss, true, 'two misses: unchanged')
// more recorded steps than planned: unchanged
const extra = [...clean.slice(0, -1), seg(1, 300), OPEN]
eq(applyPlan(extra, p800) === extra, true, 'too many steps: unchanged')
// stopped early: last recorded step isn't checked
const early = [seg(2, 600), seg(0.8, 180), seg(0.2, 90), seg(0.3, 70), OPEN]
eq(labels(applyPlan(early, p800)), ['Warm-up', '800 m', '90 s', '800 m', 'Open'], 'stopped early fits')
// no plan / no segments
eq(applyPlan(clean, null) === clean, true, 'no plan: unchanged')
eq(applyPlan(null, p800), null, 'no segments')

// 5 × 4′ / 1′ by time
const p41: Plan = { blocks: [{ iterations: 5, steps: [
  { purpose: 'work', goal: { sec: 240 } }, { purpose: 'recovery', goal: { sec: 60 } }] }] }
const t41 = Array.from({ length: 5 }, () => [seg(1.05, 240), seg(0.15, 60)]).flat()
eq(labels(applyPlan(t41, p41)).slice(0, 2), ['4′', '1′'], 'time goals')

// recovery float (< 120 s/km slower than fast) = easy; a jog = rest
const pFloat: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 1 } }, { purpose: 'recovery', goal: { km: 1 } }] }] }
const float = applyPlan([seg(1, 225), seg(1, 300), seg(1, 225), seg(1, 300)], pFloat)
eq([float![1].type, float![1].goal!.effort], ['rep', 'easy'], 'float recovery = easy rep')
const jog = applyPlan([seg(1, 225), seg(1, 380), seg(1, 225), seg(1, 380)], pFloat)
eq([jog![1].type, jog![1].goal!.effort], ['rest', 'rest'], 'jog recovery = rest')

// work steps split into fast / easy by pace (gap > 30 s/km)
const pFE: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 1 } }, { purpose: 'work', goal: { km: 1 } }] }] }
const fe = applyPlan([seg(1, 225), seg(1, 290), seg(1, 225), seg(1, 290)], pFE)
eq(fe!.map(s => s.goal!.effort), ['fast', 'easy', 'fast', 'easy'], 'fast / easy work')

// one work step in the whole plan = steady main
const pTempo: Plan = { warmup: { goal: { open: true } }, blocks: [{ iterations: 1, steps: [{ purpose: 'work', goal: { km: 6 } }] }],
  cooldown: { goal: { open: true } } }
const tempo = applyPlan([seg(2, 660), seg(6.02, 1500), seg(1.5, 540)], pTempo)
eq([tempo![1].type, tempo![1].label, tempo![1].goal!.effort], ['main', '6 km', 'steady'], 'single work step = steady')

// an open step inside a block: names from the plan, but no goals at all
const pOpen: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 0.4 } }, { purpose: 'recovery', goal: { open: true } }] }] }
const op = applyPlan([seg(0.4, 90), seg(0.2, 80), seg(0.4, 90), seg(0.2, 80)], pOpen)
eq(labels(op), ['400 m', 'Recovery', '400 m', 'Recovery'], 'open step label')
eq(op!.some(s => s.goal), false, 'open step in a block: no goals')

// miles → km rounded to 2 decimals
const pMi: Plan = { blocks: [{ iterations: 2, steps: [{ purpose: 'work', goal: { km: 1.609344 } }, { purpose: 'recovery', goal: { sec: 90 } }] }] }
const mi = applyPlan([seg(1.61, 360), seg(0.2, 90), seg(1.6, 360), seg(0.2, 90)], pMi)
eq([mi![0].label, mi![0].goal!.km], ['1.61 km', 1.61], 'mile goal rounded')

console.log('plan.check: all passed')
```

- [ ] **Step 3: Run it to verify it fails**

Run: `node src/healthkit/plan.check.ts`
Expected: FAIL, `Cannot find module …/plan.ts`.

- [ ] **Step 4: Implement `src/healthkit/plan.ts`**

```ts
// Pure (RA-40): a Watch workout's WorkoutKit plan → real step kinds, goals and efforts on the run's segments.
// No React Native imports: `node src/healthkit/plan.check.ts` runs it. The plan itself comes from
// modules/workout-plan (getPlan in native.ts).
import type { Effort, Segment } from '../types/index.ts'
import { amount } from '../subtypes/subtypes.ts'

export type Goal = { km: number } | { sec: number } | { open: true }
export interface PlanStep { goal: Goal; paceSec?: number }  // paceSec = target pace (middle of a pace-alert range)
export interface Plan {
  warmup?: PlanStep
  blocks: { iterations: number; steps: (PlanStep & { purpose: 'work' | 'recovery' })[] }[]
  cooldown?: PlanStep
}
type Kind = 'warmup' | 'work' | 'recovery' | 'cooldown'
export interface Planned extends PlanStep {
  kind: Kind
  block?: [number, number, number, number]  // [blockIndex, iteration, iterations, stepsPerIteration]
  pos?: string                              // "block:step": the same step in every iteration
}

const TIME_TOL = 5      // s: a time goal counts as reached within ±5 s
const DIST_TOL = 0.1    // a distance goal within ±10 %
const STEP_GAP = 30     // s/km: work paces further apart than this are fast vs easy
const FLOAT = 120       // s/km: a recovery less than this slower than the fast steps is an easy rep (float)

/** Plan → ordered steps as the Watch runs them: warm-up, each block's steps × iterations, cool-down. */
export function unroll(plan: Plan): Planned[] {
  const out: Planned[] = []
  if (plan.warmup) out.push({ ...plan.warmup, kind: 'warmup' })
  plan.blocks.forEach((b, bi) => {
    for (let it = 0; it < b.iterations; it++)
      b.steps.forEach((s, si) => out.push({
        goal: s.goal, ...(s.paceSec ? { paceSec: s.paceSec } : {}), kind: s.purpose,
        block: [bi, it, b.iterations, b.steps.length], pos: `${bi}:${si}`,
      }))
  })
  if (plan.cooldown) out.push({ ...plan.cooldown, kind: 'cooldown' })
  return out
}

const hits = (g: Goal, s: Segment) =>
  'km' in g ? Math.abs(s.distanceKm - g.km) <= g.km * DIST_TOL
  : 'sec' in g ? Math.abs(s.timeSec - g.sec) <= TIME_TOL
  : true
const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }

/** Effort per block step position: the plan's target pace, else the median pace actually run there. */
function efforts(rec: Segment[], steps: Planned[]): Map<string, Effort> {
  const ran = new Map<string, number[]>()
  rec.forEach((s, i) => {
    const p = steps[i].pos
    if (p && s.distanceKm > 0) ran.set(p, [...(ran.get(p) ?? []), s.timeSec / s.distanceKm])
  })
  const pos = new Map<string, { kind: Kind; pace: number | null }>()
  for (const p of steps) if (p.pos && !pos.has(p.pos)) {
    const r = ran.get(p.pos)
    pos.set(p.pos, { kind: p.kind, pace: p.paceSec ?? (r ? median(r) : null) })
  }
  const wp = [...pos.values()].filter(x => x.kind === 'work' && x.pace != null).map(x => x.pace!).sort((a, b) => a - b)
  let cut = Infinity, gap = STEP_GAP
  for (let i = 1; i < wp.length; i++) if (wp[i] - wp[i - 1] > gap) { gap = wp[i] - wp[i - 1]; cut = wp[i - 1] }
  const fast = wp.filter(p => p <= cut)
  const fastPace = fast.length ? median(fast) : null
  const single = steps.filter(p => p.kind === 'work').length === 1
  const out = new Map<string, Effort>()
  for (const [k, x] of pos) out.set(k, x.kind === 'work'
    ? (single ? 'steady' : x.pace != null && x.pace > cut ? 'easy' : 'fast')
    : x.pace != null && fastPace != null && x.pace - fastPace < FLOAT ? 'easy' : 'rest')
  return out
}

function toSegment(s: Segment, p: Planned, effort: Effort, withGoal: boolean): Segment {
  if (p.kind === 'warmup' || p.kind === 'cooldown')
    return { ...s, type: p.kind, label: p.kind === 'warmup' ? 'Warm-up' : 'Cool-down' }
  const type: Segment['type'] = effort === 'rest' ? 'rest' : effort === 'steady' ? 'main' : 'rep'
  if ('open' in p.goal) return { ...s, type, label: p.kind === 'work' ? 'Work' : 'Recovery' }
  // subProblem() allows km to 2 decimals and whole seconds only
  const amt = 'km' in p.goal ? { km: Math.round(p.goal.km * 100) / 100 } : { sec: Math.round(p.goal.sec) }
  const pace = p.paceSec && effort !== 'rest' ? { paceSec: Math.round(p.paceSec) } : {}
  return { ...s, type, label: amount({ ...amt, effort }), ...(withGoal ? { goal: { ...amt, ...pace, effort, block: p.block! } } : {}) }
}

/** Lay the plan over the recorded steps. Doesn't fit (more steps than planned, or 2+ finished steps
 *  missing their goal; the last recorded step is never checked) → the same array back, so RA-42 guesses. */
export function applyPlan(segs: Segment[] | null, plan: Plan | null): Segment[] | null {
  if (!segs || !plan) return segs
  // "Open" = time after the last step (stepSegments); it isn't a plan step
  const tail = segs.length > 0 && segs[segs.length - 1].label === 'Open' ? 1 : 0
  const rec = segs.slice(0, segs.length - tail)
  const steps = unroll(plan)
  if (rec.length === 0 || rec.length > steps.length) return segs
  let misses = 0
  for (let i = 0; i < rec.length - 1; i++) if (!hits(steps[i].goal, rec[i])) misses++
  if (misses > 1) return segs
  const eff = efforts(rec, steps)
  // an open step inside a block has no amount → no goals at all, so the sub-type is guessed
  const withGoal = plan.blocks.every(b => b.steps.every(s => !('open' in s.goal)))
  return [...rec.map((s, i) => toSegment(s, steps[i], eff.get(steps[i].pos ?? '') ?? 'rest', withGoal)), ...segs.slice(rec.length)]
}
```

- [ ] **Step 5: Run the self-check and tsc**

Run: `node src/healthkit/plan.check.ts`
Expected: `plan.check: all passed`

Run: `npx tsc --noEmit -p .`
Expected: no output.

---

### Task 2: RA-42 sub-type from goals

**Files:**
- Modify: `src/subtypes/subtypes.ts` (add `fromGoals` above `detect`, line ~183; first line of `detect`)
- Test: `src/subtypes/subtypes.check.ts`

- [ ] **Step 1: Write the failing checks**

In `src/subtypes/subtypes.check.ts`, add `fromGoals` to the import list from `./subtypes.ts`, then append before the final `console.log`:

```ts
// ─── RA-40: sub-type from plan goals ───
type G = NonNullable<Segment['goal']>
const gseg = (goal: G, km = 0.8, sec = 180): Segment => ({ type: goal.effort === 'rest' ? 'rest' : 'rep', label: 'x', distanceKm: km, timeSec: sec, avgHr: null, goal })
const warm: Segment = { type: 'warmup', label: 'Warm-up', distanceKm: 2, timeSec: 600, avgHr: null }
const plan800 = (its: number, done = its) => [warm, ...Array.from({ length: done }, (_, it) => [
  gseg({ km: 0.8, paceSec: 225, effort: 'fast', block: [0, it, its, 2] }),
  gseg({ sec: 90, effort: 'rest', block: [0, it, its, 2] }, 0.2, 90)]).flat()]
eq(label(detect(run({ segments: plan800(6) }), null)), '6 × 800 m @ 3:45 / 90 s', 'goals: distance reps with pace')
eq(label(detect(run({ segments: plan800(6, 2) }), null)), '6 × 800 m @ 3:45 / 90 s', 'goals: stopped early keeps planned reps')
const plan41 = Array.from({ length: 5 }, (_, it) => [
  gseg({ sec: 240, effort: 'fast', block: [0, it, 5, 2] }, 0.75, 240),
  gseg({ sec: 60, effort: 'rest', block: [0, it, 5, 2] }, 0.15, 60)]).flat()
eq(label(detect(run({ segments: plan41 }), null)), '5 × 4′ / 1′', 'goals: time reps')
eq(label(fromGoals([gseg({ km: 0.25, effort: 'fast', block: [0, 0, 2, 1] }), gseg({ km: 0.25, effort: 'fast', block: [0, 1, 2, 1] })])),
  '2 × 250 m', 'goals: 250 m not rounded')
eq(detect(run({ segments: [warm, gseg({ km: 6, effort: 'steady', block: [0, 0, 1, 1] }, 6, 1500)] }), null),
  singleSub({ km: 6 }), 'goals: single steady step')
eq(label(fromGoals([0, 1, 2].flatMap(it => [
  gseg({ km: 1, effort: 'fast', block: [0, it, 3, 2] }), gseg({ km: 1, effort: 'easy', block: [0, it, 3, 2] })]))),
  '3 × (1 km F / 1 km E)', 'goals: fast / easy block')
eq(fromGoals([gseg({ km: 0.8, effort: 'fast', block: [0, 0, 6, 2] })]), null, 'goals: incomplete first iteration → guess')
eq(fromGoals(null), null, 'no segments')
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node src/subtypes/subtypes.check.ts`
Expected: FAIL, `fromGoals` is not exported (SyntaxError on the import).

- [ ] **Step 3: Implement `fromGoals` and use it in `detect`**

In `src/subtypes/subtypes.ts`, add above `export function detect`:

```ts
/** RA-40: segments carrying plan goals → the planned sub-type, exact (no rounding). One block per plan block,
 *  steps = its first iteration, reps = the planned iterations (a run stopped early still groups with its workout).
 *  null = no goals, or the first iteration is incomplete → detect() guesses.
 *  ponytail: a run stopped before a later block starts loses that block; store the whole plan if that matters. */
export function fromGoals(segs: Segment[] | null): SubType | null {
  const gs = (segs ?? []).flatMap(s => (s.goal ? [s.goal] : []))
  if (gs.length === 0) return null
  const blocks: SubBlock[] = []
  for (const b of [...new Set(gs.map(g => g.block[0]))]) {
    const first = gs.filter(g => g.block[0] === b && g.block[1] === 0)
    if (first.length === 0 || first.length !== first[0].block[3]) return null
    blocks.push({
      reps: first[0].block[2],
      steps: first.map(g => ({ ...(g.km != null ? { km: g.km } : { sec: g.sec }), effort: g.effort, ...(g.paceSec ? { paceSec: g.paceSec } : {}) })),
    })
  }
  return { blocks }
}
```

and in `detect`, right after `if (!run.typeId || run.distanceKm < 1) return null`:

```ts
  const planned = fromGoals(run.segments)
  if (planned) return planned
```

- [ ] **Step 4: Run the checks**

Run: `node src/subtypes/subtypes.check.ts`
Expected: passes (prints its success line).

Run: `node src/healthkit/plan.check.ts`, `node src/healthkit/import.check.ts`, `node src/db/sync.check.ts`, `npx tsc --noEmit -p .`
Expected: all pass, tsc no output.

---

### Task 3: Native module `modules/workout-plan/`

**Files:**
- Create: `modules/workout-plan/expo-module.config.json`
- Create: `modules/workout-plan/ios/WorkoutPlan.podspec`
- Create: `modules/workout-plan/ios/WorkoutPlanModule.swift`

No local test is possible (Windows, no Xcode). The EAS build compiles it, and Task 5 tests it on the device.

- [ ] **Step 1: Autolinking config**

`modules/workout-plan/expo-module.config.json`:

```json
{
  "platforms": ["apple"],
  "apple": { "modules": ["WorkoutPlanModule"] }
}
```

Expo autolinking picks up local modules from `modules/` by default (`nativeModulesDir`), so no `package.json` dependency is needed.

- [ ] **Step 2: Podspec**

`modules/workout-plan/ios/WorkoutPlan.podspec`:

```ruby
Pod::Spec.new do |s|
  s.name           = 'WorkoutPlan'
  s.version        = '1.0.0'
  s.summary        = 'RA-40: reads the WorkoutKit plan of a HealthKit workout'
  s.author         = 'Chronodrom'
  s.homepage       = 'https://github.com/baranchel'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'HealthKit'
  s.weak_frameworks = 'WorkoutKit'   # iOS 17+; the code checks #available
  s.swift_version  = '5.9'           # Swift 5 mode: no strict-concurrency errors for [String: Any]
  s.source_files   = '**/*.swift'
end
```

- [ ] **Step 3: The module**

`modules/workout-plan/ios/WorkoutPlanModule.swift`:

```swift
// RA-40: the WorkoutKit plan a Watch workout was started from, as plain JSON for JS.
// getPlan(uuid) → { warmup?, blocks: [{ iterations, steps: [{ purpose, goal, paceSec? }] }], cooldown? } | nil
// goal = { km } | { sec } | { open: true }; paceSec = target pace s/km (middle of a speed-range alert).
// Read-only: HealthKit is never written.
import ExpoModulesCore
import HealthKit
import WorkoutKit

public class WorkoutPlanModule: Module {
  private let store = HKHealthStore()

  public func definition() -> ModuleDefinition {
    Name("WorkoutPlan")

    AsyncFunction("getPlan") { (uuid: String) async -> [String: Any]? in
      guard #available(iOS 17.0, *) else { return nil }
      guard let id = UUID(uuidString: uuid), let workout = await self.workout(id) else { return nil }
      // WorkoutKit throws (a private ImportError) when the workout has no plan → nil
      guard let plan = try? await workout.workoutPlan, case .custom(let custom) = plan.workout else { return nil }
      return serialize(custom)
    }
  }

  private func workout(_ id: UUID) async -> HKWorkout? {
    await withCheckedContinuation { cont in
      let q = HKSampleQuery(sampleType: .workoutType(), predicate: HKQuery.predicateForObject(with: id),
                            limit: 1, sortDescriptors: nil) { _, samples, _ in
        cont.resume(returning: samples?.first as? HKWorkout)
      }
      store.execute(q)
    }
  }
}

@available(iOS 17.0, *)
private func goal(_ g: WorkoutGoal) -> [String: Any] {
  switch g {
  case .distance(let v, let unit): return ["km": Measurement(value: v, unit: unit).converted(to: .kilometers).value]
  case .time(let v, let unit): return ["sec": Measurement(value: v, unit: unit).converted(to: .seconds).value]
  default: return ["open": true]  // open, energy, pool swim
  }
}

/// s/km from a speed; nil for 0.
private func pace(_ s: Measurement<UnitSpeed>) -> Double? {
  let mps = s.converted(to: .metersPerSecond).value
  return mps > 0 ? 1000 / mps : nil
}

/// Target pace: a range → the middle of the two paces (not of the speeds), a threshold → that pace.
@available(iOS 17.0, *)
private func targetPace(_ alert: (any WorkoutAlert)?) -> Double? {
  if let r = alert as? SpeedRangeAlert, let lo = pace(r.target.lowerBound), let hi = pace(r.target.upperBound) {
    return ((lo + hi) / 2).rounded()
  }
  if let t = alert as? SpeedThresholdAlert, let p = pace(t.target) { return p.rounded() }
  return nil  // HR / cadence / power alerts aren't used
}

@available(iOS 17.0, *)
private func step(_ s: WorkoutStep) -> [String: Any] {
  var o: [String: Any] = ["goal": goal(s.goal)]
  if let p = targetPace(s.alert) { o["paceSec"] = p }
  return o
}

@available(iOS 17.0, *)
private func serialize(_ w: CustomWorkout) -> [String: Any] {
  var o: [String: Any] = [
    "blocks": w.blocks.map { b -> [String: Any] in
      ["iterations": b.iterations,
       "steps": b.steps.map { s -> [String: Any] in
         var x = step(s.step)
         x["purpose"] = s.purpose == .work ? "work" : "recovery"
         return x
       }]
    },
  ]
  if let wu = w.warmup { o["warmup"] = step(wu) }
  if let cd = w.cooldown { o["cooldown"] = step(cd) }
  return o
}
```

If the EAS build fails on a WorkoutKit name (`SpeedRangeAlert.target`, `SpeedThresholdAlert.target`, `WorkoutGoal` cases), check the exact signature on developer.apple.com/documentation/workoutkit and fix only that line. The rest of the plan doesn't depend on it.

---

### Task 4: JS loader, import and backfill

**Files:**
- Modify: `src/healthkit/native.ts`
- Modify: `src/healthkit/importRuns.ts`

- [ ] **Step 1: `getPlan` in `src/healthkit/native.ts`**

Append:

```ts
import { requireOptionalNativeModule } from 'expo'
import type { Plan } from './plan'

// RA-40: local module modules/workout-plan. null in Expo Go / before the dev build that includes it.
const planModule = requireOptionalNativeModule<{ getPlan(uuid: string): Promise<Plan | null> }>('WorkoutPlan')

/** The WorkoutKit plan a workout was started from, or null (no plan, no module, any error). */
export const getPlan = (uuid: string): Promise<Plan | null> =>
  planModule ? planModule.getPlan(uuid).catch(() => null) : Promise.resolve(null)

/** False in Expo Go and in builds made before modules/workout-plan existed. */
export const hasPlanModule = () => planModule != null
```

(Move the two `import` lines to the top of the file, under the existing comment.)

- [ ] **Step 2: Apply the plan on import**

In `src/healthkit/importRuns.ts`:

Imports: change `import { hk } from './native'` to `import { getPlan, hasPlanModule, hk } from './native'` and add `import { applyPlan } from './plan'`.

Replace the line `writeChange('runs', 'insert', { ...runToRow({ ...mapped, needsType: needsType(mapped.startedAt, createdAt) }) })` with:

```ts
    // RA-40: real step names / goals from the Watch workout's plan (unchanged when it doesn't fit)
    const plan = (w.activities?.length ?? 0) >= 2 ? await getPlan(w.uuid) : null
    if (stale()) return 0
    const segments = applyPlan(mapped.segments, plan)
    writeChange('runs', 'insert', { ...runToRow({ ...mapped, segments, needsType: needsType(mapped.startedAt, createdAt) }) })
```

- [ ] **Step 3: One-off backfill**

In `src/healthkit/importRuns.ts`, add next to `const ANCHOR = 'healthkit_anchor'`:

```ts
const PLAN_BACKFILL = 'plan_backfill'  // RA-40: saved runs got their plans once
```

Add at the end of `run()`, just before `return todo.length`:

```ts
  if (!getMeta(PLAN_BACKFILL)) await backfillPlans(stale)
```

and add below `run()`:

```ts
/** RA-40, once per device: plans for runs saved before this feature. Only segments change (HealthKit-derived);
 *  type, notes, shoe, edits and the saved sub-type aren't written. Interrupted → runs again next start.
 *  ponytail: the flag is per device, not per account; a second account on the same phone keeps the guesses. */
async function backfillPlans(stale: () => boolean) {
  // Expo Go / a build without the module: every plan would be null. Don't set the flag, so the real build still runs it.
  if (!hasPlanModule()) return
  const todo = useRunStore.getState().runs.filter(r =>
    r.source === 'apple_health' && (r.segments?.length ?? 0) >= 2 && !r.segments!.some(s => s.goal))
  let changed = 0
  for (const r of todo) {
    const segments = applyPlan(r.segments, await getPlan(r.healthkitUuid))
    if (stale()) return
    if (segments !== r.segments) { writeChange('runs', 'update', { id: r.id, segments }); changed++ }
  }
  setMeta(PLAN_BACKFILL, '1')
  if (changed > 0) { useRunStore.getState().load(); syncNow() }
}
```

`hasPlanModule` comes from `native.ts` (Step 1). Import it together with `getPlan`: `import { getPlan, hasPlanModule, hk } from './native'`.

- [ ] **Step 4: Verify**

Run: `npx tsc --noEmit -p .`
Expected: no output.

Run: `node src/healthkit/plan.check.ts`, `node src/subtypes/subtypes.check.ts`, `node src/healthkit/import.check.ts`, `node src/db/sync.check.ts`, `node src/facts/facts.check.ts`
Expected: all pass.

---

### Task 5: Docs, build, device test, Jira

**Files:**
- Modify: `architecture.md` (HealthKit import section and Run sub-types section)
- Modify: `CLAUDE.md` (Stack list)
- Modify: `docs/HANDOFF.md`

- [ ] **Step 1: Docs**
  - `architecture.md` → HealthKit import: "Watch custom workouts: `modules/workout-plan` (local Expo module, Swift, WorkoutKit) returns the plan (`getPlan`, `src/healthkit/native.ts`); `applyPlan` (`src/healthkit/plan.ts`, self-check `node src/healthkit/plan.check.ts`) sets segment type, label and `goal` when it fits (≤ 1 missed goal, the last step unchecked), else the segments stay guessed. One-off backfill (meta `plan_backfill`)." → Run sub-types: "`detect()` uses `fromGoals()` first (exact planned goals, planned reps); guessing only without a plan."
  - `CLAUDE.md` → Stack: add a bullet "**Workout plans (RA-40)** — `modules/workout-plan/` (Swift Expo module, needs the dev build) → `getPlan` in `src/healthkit/native.ts`; pure logic `src/healthkit/plan.ts` (self-check `node src/healthkit/plan.check.ts`). Segments get `goal` from the plan; RA-42 `fromGoals()` uses it."
  - `docs/HANDOFF.md` → RA-40 line: implemented, not device-tested, needs a new dev build.

- [ ] **Step 2: Bar: new dev build**

```powershell
eas build --profile development --platform ios
```

Install it, then `npx expo start --dev-client`. On the first start the backfill runs once.

- [ ] **Step 3: Bar: device test**
  1. The 4′/1′ run: steps read "4′" / "1′", the sub-type is "5 × 4′ / 1′" (detected, if it was never saved).
  2. The 2026-11-09 run (22 steps) and the 2026-11-24 run (9 steps), same plan id: real names on both, or one stays "Step N". The latter means `workoutPlan` gives the saved workout's current version and the fit check rejected it; note which.
  3. A run with a pace-range alert shows "@ pace" in its sub-type and target vs actual rows on Run detail.
  4. A run with a float recovery: the float shows as a work-coloured step, and the sub-type shows "E".
  5. A plain run with no Watch workout: unchanged.
  6. A new interval run after this build: names right away.

- [ ] **Step 4: Jira RA-40 comment draft** (post only after Bar approves): what shipped, the result of device test step 2 (snapshot vs current), and that guessing remains for runs without a plan.

- [ ] **Step 5: Files ready for Bar's commits** (Bar runs git):
  1. types + logic: `src/types/index.ts`, `src/healthkit/plan.ts`, `src/healthkit/plan.check.ts`, `src/subtypes/subtypes.ts`, `src/subtypes/subtypes.check.ts`
  2. native module: `modules/workout-plan/expo-module.config.json`, `modules/workout-plan/ios/WorkoutPlan.podspec`, `modules/workout-plan/ios/WorkoutPlanModule.swift`
  3. import + backfill: `src/healthkit/native.ts`, `src/healthkit/importRuns.ts`
  4. docs: `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`, `docs/superpowers/specs/2026-11-28-workout-plan-design.md`, `docs/superpowers/plans/2026-11-28-workout-plan.md`, `docs/superpowers/specs/2026-11-28-step-names-spike.md`
