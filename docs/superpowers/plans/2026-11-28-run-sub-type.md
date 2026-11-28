# RA-42 Run Sub-Type Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A typed run can carry its structure ("6 × 800 m / 90 s", "5 × (2′ F / 1′ S / 1′ E)", "10 km"), detected from the run, confirmed or edited by the user, and used by All runs and Compare.

**Architecture:** One pure module `src/subtypes/subtypes.ts` (blocks-of-steps model, label, match key, detection, presets) with a node self-check. The run row gets one nullable JSON column `sub_type` that syncs like `shoe_id`. Screens show the *effective* sub-type = saved ?? detected; only Confirm / Save writes.

**Tech Stack:** Expo / React Native, expo-router, Zustand, expo-sqlite, Supabase. Spec: `docs/superpowers/specs/2026-11-28-run-sub-type-design.md`.

**Rules for the implementer (from CLAUDE.md):** never run git (Bar commits; each task ends with a "files ready" list instead of a commit). Branch is `feature/run-sub-type`. Self-checks run with plain `node <file>.ts`. Type check: `npx tsc --noEmit`. km only (`UNIT = 'km'`).

---

## File map

| File | Change |
|---|---|
| `src/types/index.ts` | `Effort`, `SubStep`, `SubBlock`, `SubType`; `Run.subType` |
| `src/subtypes/subtypes.ts` | **new** — all pure logic + `PRESETS` |
| `src/subtypes/subtypes.check.ts` | **new** — self-check |
| `src/subtypes/useSubTypes.ts` | **new** — `useEffectiveSubTypes()` (one compute per store change) |
| `src/db/merge.ts`, `src/db/queries.ts`, `src/db/schema.ts`, `src/db/sync.check.ts` | `sub_type` column, SQLite v10, tripwire |
| `supabase/schema.sql`, `supabase/migrations/2026-11-28-sub-type.sql` | cloud column |
| `src/healthkit/mapWorkout.ts`, `src/facts/facts.check.ts`, `src/utils/compare.check.ts` | `subType: null` on Run literals |
| `src/store/useRunStore.ts` | `setSubType`; `setType` clears it on type change |
| `app/run/[id]/sub-type.tsx`, `app/_layout.tsx` | **new** sheet + route |
| `app/run/[id].tsx` | chip, target pace section, Compare order |
| `app/(tabs)/dashboard.tsx` | New run card step 2 |
| `app/(tabs)/runs.tsx`, `src/components/RunCard.tsx` | Sub-type filter, label on rows |
| `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md` | docs |

---

### Task 1: Types + pure sub-type logic

**Files:**
- Modify: `src/types/index.ts`
- Create: `src/subtypes/subtypes.check.ts`, `src/subtypes/subtypes.ts`

- [ ] **Step 1: Add the types**

In `src/types/index.ts`, after the `Split` interface add:

```ts
/** RA-42: run structure. A sub-type is blocks; a block is reps × steps. Label + match key are computed. */
export type Effort = 'fast' | 'steady' | 'easy' | 'rest'
export interface SubStep { km?: number; sec?: number; effort: Effort; paceSec?: number }  // exactly one of km / sec; paceSec = target s/km
export interface SubBlock { reps: number; steps: SubStep[] }
export interface SubType { blocks: SubBlock[] }  // blocks: [] = the user chose "None"
```

In `interface Run`, after `shoeId`:

```ts
  subType: SubType | null // RA-42: saved sub-type; null = not set (screens show the detected one)
```

- [ ] **Step 2: Write the failing self-check**

Create `src/subtypes/subtypes.check.ts`:

```ts
// Run: node src/subtypes/subtypes.check.ts
import type { Run, Segment, SubType } from '../types/index.ts'
import {
  NONE, PRESETS, compress, defaultFor, detect, effectiveAll, inUse, key, label, repsSub, roundKm,
  singleSub, stepsFromSegments, subProblem, tabFor, targetVsActual,
} from './subtypes.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const base: Run = {
  id: 'r1', healthkitUuid: 'r1', typeId: 't1', name: 'x', date: '2026-11-01', startedAt: null,
  distanceKm: 10.2, timeSec: 2900, avgHr: null, maxHr: null, minHr: null, elevGain: null, cadence: null,
  calories: null, source: 'apple_health', notes: null, segments: null, splits: [], weather: null,
  hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null,
}
const run = (o: Partial<Run>): Run => ({ ...base, ...o })
const seg = (type: Segment['type'], km: number, sec: number): Segment => ({ type, label: 'Step', distanceKm: km, timeSec: sec, avgHr: null })
const f = (km: number) => ({ km, effort: 'fast' as const })
const r = (sec: number) => ({ sec, effort: 'rest' as const })

// ─── labels ───
eq(label(repsSub(6, { km: 0.8 }, 225, 90)), '6 × 800 m @ 3:45 / 90 s', 'classic with pace')
eq(label(repsSub(5, { km: 1 }, undefined, 120)), '5 × 1 km / 2′', 'whole minutes')
eq(label(singleSub({ km: 10 }, 270)), '10 km @ 4:30', 'single with pace')
eq(label(singleSub({ sec: 3600 })), '60′', 'single time')
eq(label(singleSub({ km: 21.1 })), '21.1 km', 'half')
eq(label({ blocks: [{ reps: 1, steps: [f(0.4), r(90), f(0.8), r(90), f(1.2), r(90), f(0.8), r(90), f(0.4)] }] }),
  '400–800–1200–800–400 m / 90 s', 'pyramid')
eq(label({ blocks: [{ reps: 2, steps: [f(0.4), f(0.8), f(1.2)] }] }), '2 × (400–800–1200 m)', 'ladder in sets')
const fartlek: SubType = { blocks: [{ reps: 5, steps: [{ sec: 120, effort: 'fast' }, { sec: 60, effort: 'steady' }, { sec: 60, effort: 'easy' }] }] }
eq(label(fartlek), '5 × (2′ F / 1′ S / 1′ E)', 'fartlek')
eq(label({ blocks: [{ reps: 1, steps: [{ sec: 150, effort: 'fast' }, r(45)] }] }), '2′30″ / 45 s', 'minutes + seconds')
eq(label({ blocks: [...repsSub(4, { km: 0.4 }, undefined, 60).blocks, ...singleSub({ km: 2 }).blocks] }),
  '4 × 400 m / 1′ + 2 km', 'two blocks')
eq(label(NONE), null, 'none has no label')
eq(label(null), null, 'null has no label')

// ─── key: pace is not part of "same sub-type" ───
eq(key(repsSub(6, { km: 0.8 }, 225, 90)) === key(repsSub(6, { km: 0.8 }, 235, 90)), true, 'key ignores pace')
eq(key(repsSub(6, { km: 0.8 }, undefined, 90)) === key(repsSub(5, { km: 0.8 }, undefined, 90)), false, 'reps matter')
eq(key(NONE), null, 'none has no key')

// ─── rounding ───
eq([roundKm(10.2), roundKm(9.8), roundKm(21.3), roundKm(7.6), roundKm(0.6)], [10, 10, 21.1, 8, 1], 'roundKm')

// ─── Watch steps → steps → blocks ───
const watch6x800: Segment[] = [seg('rest', 1.8, 600)]
for (let i = 0; i < 6; i++) watch6x800.push(seg('rep', 0.812, 180), seg('rest', 0.2, 92))
watch6x800.push(seg('rest', 1.5, 540))  // cool-down
eq(stepsFromSegments(watch6x800).length, 11, 'warm-up, last rest and cool-down dropped')
eq(compress(stepsFromSegments(watch6x800)), { reps: 6, steps: [{ km: 0.8, effort: 'fast' }, { sec: 90, effort: 'rest' }] }, 'steady 6 × 800')
const pyr = [f(0.4), r(90), f(0.8), r(90), f(1.2)]
eq(compress(pyr), { reps: 1, steps: pyr }, 'no repeat → one block')
eq(stepsFromSegments([seg('main', 3, 900), seg('main', 5, 1500)]).map(s => s.effort), ['steady', 'steady'], 'main → steady')

// ─── detect ───
eq(label(detect(run({ segments: watch6x800 }), null)), '6 × 800 m / 90 s', 'detect from Watch steps')
eq(detect(run({}), null), singleSub({ km: 10 }), 'no steps → rounded distance')
eq(detect(run({ typeId: null }), null), null, 'unclassified → none')
eq(detect(run({ distanceKm: 0.8 }), null), null, 'under 1 km → none')
const def6 = repsSub(6, { km: 0.8 }, undefined, 90)
eq(detect(run({}), def6), def6, 'no steps + multi-step type default → default')
eq(detect(run({}), singleSub({ km: 5 })), singleSub({ km: 10 }), 'single default ignored → own distance')

// ─── effective / defaults / in use ───
const runs = [
  run({ id: 'a', subType: def6 }),
  run({ id: 'b', subType: repsSub(6, { km: 0.8 }, 220, 90) }),
  run({ id: 'c', subType: repsSub(5, { km: 1 }, undefined, 120) }),
  run({ id: 'd' }),
  run({ id: 'e', subType: NONE }),
  run({ id: 'u', typeId: null, subType: def6 }),
]
const eff = effectiveAll(runs)
eq(eff.a, def6, 'saved wins')
eq(eff.d, def6, 'detected: no steps → most-used type default')
eq(eff.e, NONE, 'None stays None')
eq(eff.u, null, 'unclassified run has none')
eq(key(defaultFor(runs, 't1')), key(def6), 'most used')
eq(inUse(runs, eff, 't1').map(label), ['6 × 800 m / 90 s', '5 × 1 km / 2′'], 'distinct, newest first, None skipped')

// ─── sheet tab ───
eq([tabFor(null), tabFor(NONE), tabFor(singleSub({ km: 10 })), tabFor(def6), tabFor(fartlek)],
  ['single', 'single', 'single', 'reps', 'builder'], 'tabFor')

// ─── validation ───
eq(subProblem(def6), null, 'valid')
eq(subProblem({ blocks: [{ reps: 0, steps: [f(1)] }] }) !== null, true, 'reps 0')
eq(subProblem({ blocks: [{ reps: 1, steps: [] }] }) !== null, true, 'empty block')
eq(subProblem({ blocks: [{ reps: 1, steps: [{ km: 1, sec: 60, effort: 'fast' }] }] }) !== null, true, 'both km and sec')
eq(subProblem(repsSub(6, { km: 0.8 }, -1, 90)) !== null, true, 'bad pace')
eq(PRESETS.every(p => subProblem(p) === null && label(p) !== null), true, 'presets valid')

// ─── target vs actual ───
const paced = repsSub(2, { km: 0.8 }, 225, 90)
const done = [seg('rest', 1, 400), seg('rep', 0.8, 176), seg('rest', 0.2, 90), seg('rep', 0.8, 184)]
eq(targetVsActual(paced, done), [{ n: 1, target: 225, actual: 220 }, { n: 2, target: 225, actual: 230 }], 'reps matched in order')
eq(targetVsActual(def6, done), [], 'no pace set → no rows')
eq(targetVsActual(paced, null), [], 'no Watch steps → no rows')

console.log('subtypes.check: all passed')
```

- [ ] **Step 3: Run it to see it fail**

Run: `node src/subtypes/subtypes.check.ts`
Expected: FAIL — `Cannot find module …/subtypes.ts`.

- [ ] **Step 4: Write the module**

Create `src/subtypes/subtypes.ts`:

```ts
// Pure sub-type logic (RA-42). No React Native imports: `node src/subtypes/subtypes.check.ts` runs it.
// Label and match key are computed, never stored. Detected sub-types are shown but never saved
// (saved = Confirm on the New run card or Save in the sheet).
import type { Effort, Run, Segment, SubBlock, SubStep, SubType } from '../types/index.ts'

export type Amount = { km: number } | { sec: number }
export type Tab = 'reps' | 'single' | 'builder'
export const NONE: SubType = { blocks: [] }
export const EFFORTS: Effort[] = ['fast', 'steady', 'easy', 'rest']
export const EFFORT_LABEL: Record<Effort, string> = { fast: 'Fast', steady: 'Steady', easy: 'Easy', rest: 'Rest' }
const INITIAL: Record<Effort, string> = { fast: 'F', steady: 'S', easy: 'E', rest: '' }

// ─── Builders ────────────────────────────────────────────────────────────────

export const singleSub = (amt: Amount, paceSec?: number): SubType =>
  ({ blocks: [{ reps: 1, steps: [{ ...amt, effort: 'steady', ...(paceSec ? { paceSec } : {}) }] }] })

export const repsSub = (reps: number, amt: Amount, paceSec?: number, recoverySec?: number): SubType => ({
  blocks: [{
    reps,
    steps: [
      { ...amt, effort: 'fast', ...(paceSec ? { paceSec } : {}) },
      ...(recoverySec ? [{ sec: recoverySec, effort: 'rest' as const }] : []),
    ],
  }],
})

const fartlek = (reps: number, ...steps: [number, Effort][]): SubType =>
  ({ blocks: [{ reps, steps: steps.map(([sec, effort]) => ({ sec, effort })) }] })

/** Built-in presets (code, not data). */
export const PRESETS: SubType[] = [
  repsSub(8, { km: 0.4 }, undefined, 90),
  repsSub(6, { km: 0.8 }, undefined, 90),
  repsSub(5, { km: 1 }, undefined, 120),
  fartlek(6, [60, 'fast'], [60, 'easy']),
  fartlek(4, [180, 'fast'], [120, 'steady'], [60, 'easy']),
  fartlek(10, [30, 'fast'], [90, 'easy']),
  singleSub({ km: 5 }), singleSub({ km: 10 }), singleSub({ km: 21.1 }), singleSub({ sec: 3600 }),
]

// ─── Label + key ─────────────────────────────────────────────────────────────

const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${+km.toFixed(2)} km`)
// 60 → 1′, 90 → 90 s, 150 → 2′30″
export const fmtSec = (sec: number) =>
  sec >= 60 && sec % 60 === 0 ? `${sec / 60}′` : sec < 120 ? `${sec} s` : `${Math.floor(sec / 60)}′${String(sec % 60).padStart(2, '0')}″`
const fmtPaceS = (p: number) => `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')}`
export const amount = (s: SubStep) => (s.km != null ? fmtKm(s.km) : fmtSec(s.sec ?? 0))
const pace = (s: SubStep) => (s.paceSec ? ` @ ${fmtPaceS(s.paceSec)}` : '')
// any step under 1 km → all in metres ("400–800–1200 m"), else km ("1–2–3 km")
const joinKm = (steps: SubStep[]) =>
  steps.some(s => s.km! < 1) ? `${steps.map(s => Math.round(s.km! * 1000)).join('–')} m` : `${steps.map(s => +s.km!.toFixed(2)).join('–')} km`

function blockLabel(b: SubBlock): string {
  const works = b.steps.filter(s => s.effort !== 'rest')
  const rests = b.steps.filter(s => s.effort === 'rest')
  const alternating = b.steps.every((s, i) => (s.effort !== 'rest') === (i % 2 === 0))
  // "6 × 800 m / 90 s", "400–800–1200 m / 90 s", "10 km": one effort, equal rests between work steps
  const simple = works.length > 0
    && new Set(works.map(s => s.effort)).size === 1
    && new Set(rests.map(amount)).size <= 1
    && (works.length === 1 || works.every(s => s.km != null))
    && (rests.length === 0 || alternating)
  const n = b.reps > 1 ? `${b.reps} × ` : ''
  if (simple) {
    const w = works.length === 1 ? amount(works[0]) + pace(works[0]) : joinKm(works)
    const body = rests.length ? `${w} / ${amount(rests[0])}` : w
    return works.length > 1 && b.reps > 1 ? `${n}(${body})` : n + body
  }
  return `${n}(${b.steps.map(s => (s.effort === 'rest' ? amount(s) : `${amount(s)} ${INITIAL[s.effort]}`)).join(' / ')})`
}

/** Short label; null for no sub-type or "None". */
export const label = (sub: SubType | null): string | null =>
  !sub || sub.blocks.length === 0 ? null : sub.blocks.map(blockLabel).join(' + ')

/** "Same sub-type" key: the structure without target paces. */
export const key = (sub: SubType | null): string | null =>
  !sub || sub.blocks.length === 0 ? null
    : JSON.stringify(sub.blocks.map(b => [b.reps, b.steps.map(s => [s.km ?? null, s.sec ?? null, s.effort])]))

// ─── Detection ───────────────────────────────────────────────────────────────

const RACES = [5, 10, 21.1, 42.2]
/** 10.2 → 10, 21.3 → 21.1 (race distance within 3 %), else the nearest whole km (≥ 1). */
export const roundKm = (km: number) => RACES.find(r => Math.abs(km - r) / r <= 0.03) ?? Math.max(1, Math.round(km))
const round100 = (km: number) => Math.max(0.1, Math.round(km * 10) / 10)
const round15 = (sec: number) => Math.max(15, Math.round(sec / 15) * 15)

/** Watch steps → sub-type steps. Leading/trailing slow steps (warm-up, cool-down, last rest) are dropped. */
export function stepsFromSegments(segs: Segment[]): SubStep[] {
  let a = 0, z = segs.length
  while (a < z && segs[a].type === 'rest') a++
  while (z > a && segs[z - 1].type === 'rest') z--
  return segs.slice(a, z).map(g => g.type === 'rest'
    ? { sec: round15(g.timeSec), effort: 'rest' as const }
    : { km: round100(g.distanceKm), effort: g.type === 'main' ? 'steady' as const : 'fast' as const })
}

const stepKey = (s: SubStep) => `${s.km}|${s.sec}|${s.effort}`
function repsOf(steps: SubStep[], len: number): number {
  const unit = steps.slice(0, len)
  // the last rep's rest was dropped with the cool-down: add it back before comparing
  const full = unit[len - 1].effort === 'rest' && steps.length % len === len - 1 ? [...steps, unit[len - 1]] : steps
  if (full.length % len) return 0
  return full.every((s, i) => stepKey(s) === stepKey(unit[i % len])) ? full.length / len : 0
}

/** Shortest repeating unit → N × unit; no repeat → one block with every step. */
export function compress(steps: SubStep[]): SubBlock {
  for (let len = 1; len < steps.length; len++) {
    const reps = repsOf(steps, len)
    if (reps >= 2) return { reps, steps: steps.slice(0, len) }
  }
  return { reps: 1, steps }
}

const stepCount = (sub: SubType) => sub.blocks.reduce((n, b) => n + b.reps * b.steps.length, 0)

/** What the app guesses for a run (never saved by itself). typeDefault = defaultFor(runs, run.typeId). */
export function detect(run: Run, typeDefault: SubType | null): SubType | null {
  if (!run.typeId || run.distanceKm < 1) return null
  const steps = run.segments ? stepsFromSegments(run.segments) : []
  if (steps.length >= 2) return { blocks: [compress(steps)] }
  // an Intervals run done without a Watch workout shouldn't become "8 km"
  if (typeDefault && stepCount(typeDefault) > 1) return typeDefault
  return singleSub({ km: roundKm(run.distanceKm) })
}

/** A type's most-used saved sub-type (ties → newest; runs are newest first). */
export function defaultFor(runs: Run[], typeId: string): SubType | null {
  const count = new Map<string, { sub: SubType; n: number }>()
  for (const r of runs) {
    const k = r.typeId === typeId ? key(r.subType) : null
    if (!k) continue
    const c = count.get(k) ?? { sub: r.subType!, n: 0 }
    c.n++
    count.set(k, c)
  }
  let best: { sub: SubType; n: number } | null = null
  for (const c of count.values()) if (!best || c.n > best.n) best = c
  return best?.sub ?? null
}

/** Effective sub-type of every run (saved ?? detected), by id. Unclassified runs → null. */
export function effectiveAll(runs: Run[]): Record<string, SubType | null> {
  const defaults: Record<string, SubType | null> = {}
  const out: Record<string, SubType | null> = {}
  for (const r of runs) {
    if (!r.typeId) { out[r.id] = null; continue }
    if (!(r.typeId in defaults)) defaults[r.typeId] = defaultFor(runs, r.typeId)
    out[r.id] = r.subType ?? detect(r, defaults[r.typeId])
  }
  return out
}

/** Distinct effective sub-types (by key) of a type's runs, newest first; "None" skipped. */
export function inUse(runs: Run[], eff: Record<string, SubType | null>, typeId: string): SubType[] {
  const seen = new Set<string>()
  const out: SubType[] = []
  for (const r of runs) {
    const sub = r.typeId === typeId ? eff[r.id] ?? null : null
    const k = key(sub)
    if (k && !seen.has(k)) { seen.add(k); out.push(sub!) }
  }
  return out
}

// ─── Sheet helpers ───────────────────────────────────────────────────────────

/** Which sheet tab fits a sub-type. */
export function tabFor(sub: SubType | null): Tab {
  const b = sub?.blocks
  if (!b || b.length === 0 || (b.length === 1 && b[0].reps === 1 && b[0].steps.length === 1)) return 'single'
  const st = b[0].steps
  if (b.length === 1 && st[0].effort !== 'rest' && (st.length === 1 || (st.length === 2 && st[1].effort === 'rest'))) return 'reps'
  return 'builder'
}

/** The store refuses a bad sub-type: a rejected push would be marked failed for good. */
export function subProblem(sub: SubType): string | null {
  for (const b of sub.blocks) {
    if (!Number.isInteger(b.reps) || b.reps < 1 || b.reps > 50) return 'Reps must be 1–50'
    if (b.steps.length === 0) return 'Every block needs a step'
    for (const s of b.steps) {
      if ((s.km != null) === (s.sec != null)) return 'Each step needs a distance or a time'
      if (!((s.km ?? s.sec)! > 0)) return 'Distance and time must be above 0'
      if (s.paceSec != null && !(s.paceSec > 0)) return 'Pace must be m:ss'
    }
  }
  return null
}

/** Target pace vs what was run, per work step that has a target. Work steps matched to Watch steps in order. */
export function targetVsActual(sub: SubType | null, segs: Segment[] | null): { n: number; target: number; actual: number }[] {
  if (!sub || !segs) return []
  const planned = sub.blocks.flatMap(b => Array.from({ length: b.reps }, () => b.steps).flat()).filter(s => s.effort !== 'rest')
  const done = segs.filter(g => g.type !== 'rest' && g.distanceKm > 0)
  return planned.flatMap((p, i) => (p.paceSec && done[i]
    ? [{ n: i + 1, target: p.paceSec, actual: Math.round(done[i].timeSec / done[i].distanceKm) }]
    : []))
}
```

- [ ] **Step 5: Run it to see it pass**

Run: `node src/subtypes/subtypes.check.ts`
Expected: `subtypes.check: all passed`. If a label test fails, fix the module, not the test — the expected strings are the agreed design.

- [ ] **Step 6: Files ready** — `src/types/index.ts`, `src/subtypes/subtypes.ts`, `src/subtypes/subtypes.check.ts`. (`npx tsc --noEmit` will still report missing `subType` on Run literals until Task 2.)

---

### Task 2: Storage and sync (`sub_type` column)

**Files:**
- Modify: `src/db/merge.ts`, `src/db/queries.ts`, `src/db/schema.ts`, `src/db/sync.check.ts`, `src/healthkit/mapWorkout.ts`, `src/facts/facts.check.ts`, `src/utils/compare.check.ts`, `supabase/schema.sql`
- Create: `supabase/migrations/2026-11-28-sub-type.sql`

- [ ] **Step 1: Write the failing tripwire**

In `src/db/sync.check.ts`, add `subType: null,` after `shoeId: null,` in `raw`, and before the `// Tripwire` block add:

```ts
// RA-42: sub_type round-trips and is never part of a HealthKit insert (a re-import can't overwrite it)
eq('sub_type' in runToRow({ ...raw, subType: { blocks: [] } }), false, 'sub-type left out of the insert')
eq(rowToRun({ ...runToRow(raw), sub_type: { blocks: [] } }).subType, { blocks: [] }, 'sub_type → subType')
eq(rowToRun(runToRow(raw)).subType, null, 'missing sub_type → null')
```

Run: `node src/db/sync.check.ts`
Expected: FAIL at `sub_type → subType` (`got undefined`).

- [ ] **Step 2: merge.ts**

```ts
import type { Run, RunEdits, SubType } from '../types/index.ts'
```
```ts
export const JSON_COLS = ['splits', 'segments', 'hr_hist', 'hr_curve', 'weather', 'edits', 'sub_type'] as const
```
In `RunRow`, after `shoe_id?`:
```ts
  sub_type?: SubType | null  // RA-42: never in HealthKit inserts
```
In `rowToRun`, after `shoeId: r.shoe_id ?? null,`:
```ts
    subType: r.sub_type ?? null,
```
`runToRow` stays as it is (it must never contain `sub_type`).

- [ ] **Step 3: queries.ts** — in `COLS.runs` change `'shoe_id', 'weather'` to `'shoe_id', 'sub_type', 'weather'`.

- [ ] **Step 4: schema.ts** — `const VERSION = 10`, and replace the last line `if (v < 9) db.execSync(...)` with:

```ts
// RA-42: the run's sub-type (JSON text).
if (!hasColumn('runs', 'sub_type')) db.execSync('ALTER TABLE runs ADD COLUMN sub_type TEXT;')
if (v < 10) db.execSync(`PRAGMA user_version = ${VERSION};`)
```

- [ ] **Step 5: Run literals** — add `subType: null,` next to `shoeId: null` in `src/healthkit/mapWorkout.ts` (with comment `// RA-42: the user confirms it`), `src/facts/facts.check.ts` and `src/utils/compare.check.ts`.

- [ ] **Step 6: Cloud** — in `supabase/schema.sql` after the `shoe_id` line:

```sql
  sub_type       jsonb,            -- RA-42: run structure (blocks of steps); null = not set (detected on screen)
```

Create `supabase/migrations/2026-11-28-sub-type.sql`:

```sql
-- RA-42: run sub-type (blocks of steps, JSON). null = not set; the app shows a detected one.
-- Run once in the Supabase SQL Editor BEFORE opening the new app code
-- (a push rejected for the unknown column is marked failed for good).
alter table public.runs add column sub_type jsonb;
```

- [ ] **Step 7: Verify**

Run: `node src/db/sync.check.ts` → `sync.check: all passed`
Run: `node src/subtypes/subtypes.check.ts` → passes
Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 8: Files ready** — the files above.

---

### Task 3: Store + hook

**Files:**
- Modify: `src/store/useRunStore.ts`
- Create: `src/subtypes/useSubTypes.ts`

- [ ] **Step 1: Store**

Imports:
```ts
import { subProblem } from '../subtypes/subtypes'
import type { Run, RunEdits, SubType } from '../types'
```
In `State`:
```ts
  /** RA-42: save a run's sub-type (NONE = "None"; null = back to detected). Refuses an invalid one. */
  setSubType: (id: string, sub: SubType | null) => void
```
Replace the loop body of `setType` with:
```ts
    for (const id of ids) {
      const row = getRunRow(id)  // SQLite, not memory: an existing shoe must never be replaced
      const current = row?.shoe_id ?? null
      const shoe = defaultFill(current, def, active)
      // RA-42: a new type makes the old sub-type meaningless → back to detected
      const clearSub = row != null && row.type_id !== typeId && row.sub_type != null
      writeChange('runs', 'update', { id, type_id: typeId, needs_type: false, ...(clearSub ? { sub_type: null } : {}) })
      // own op: if the shoe's push ever fails, the type change still reaches the cloud
      if (shoe !== current) writeChange('runs', 'update', { id, shoe_id: shoe })
    }
```
Add after `setShoe`:
```ts
  setSubType: (id, sub) => {
    if (sub && subProblem(sub)) return
    writeChange('runs', 'update', { id, sub_type: sub })
    get().load()
    syncNow()
  },
```

- [ ] **Step 2: Hook** — create `src/subtypes/useSubTypes.ts`:

```ts
import { useRunStore } from '../store/useRunStore'
import type { Run, SubType } from '../types'
import { effectiveAll } from './subtypes'

// One compute per store change, shared by every caller (RunCard rows call it too).
let cache: { runs: Run[]; eff: Record<string, SubType | null> } | null = null

/** Effective sub-type (saved ?? detected) of every run, by id. */
export function useEffectiveSubTypes(): Record<string, SubType | null> {
  const runs = useRunStore(s => s.runs)
  if (cache?.runs !== runs) cache = { runs, eff: effectiveAll(runs) }
  return cache.eff
}
```

- [ ] **Step 3: Verify** — `npx tsc --noEmit` → no errors.

- [ ] **Step 4: Files ready** — `src/store/useRunStore.ts`, `src/subtypes/useSubTypes.ts`.

---

### Task 4: Sub-type sheet

**Files:**
- Create: `app/run/[id]/sub-type.tsx`
- Modify: `app/_layout.tsx`

- [ ] **Step 1: Route** — in `app/_layout.tsx` after the `run/[id]/zones` line:

```tsx
          <Stack.Screen name="run/[id]/sub-type" options={{ presentation: 'modal' }} />
```

- [ ] **Step 2: Screen** — create `app/run/[id]/sub-type.tsx`:

```tsx
// RA-42: pick or build a run's sub-type. Opens on the effective one (saved or detected).
// Reps and Single are quick forms; Builder edits blocks of steps. All three save the same SubType.
import { useState, type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRunStore } from '../../../src/store/useRunStore'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import {
  EFFORTS, EFFORT_LABEL, NONE, PRESETS, inUse, key, label, repsSub, roundKm, singleSub, subProblem, tabFor,
  type Amount, type Tab,
} from '../../../src/subtypes/subtypes'
import type { Effort, SubStep, SubType } from '../../../src/types'
import { fmtMMSS, parseMMSS } from '../../../src/utils/format'
import { buttons, colors, fonts } from '../../../src/utils/tokens'

type Unit = 'm' | 'km' | 'time'
interface AmtField { text: string; unit: Unit }
interface FStep { amt: AmtField; effort: Effort; pace: string }
interface FBlock { reps: string; steps: FStep[] }

const toField = (s: { km?: number; sec?: number }): AmtField =>
  s.sec != null ? { text: fmtMMSS(s.sec), unit: 'time' }
    : s.km != null && s.km < 1 ? { text: String(Math.round(s.km * 1000)), unit: 'm' }
    : { text: s.km != null ? String(s.km) : '', unit: 'km' }
const parseAmt = (f: AmtField): Amount | null => {
  if (f.unit === 'time') { const sec = parseMMSS(f.text); return sec ? { sec } : null }
  const n = Number(f.text.replace(',', '.'))
  return n > 0 ? { km: f.unit === 'm' ? n / 1000 : n } : null
}
// '' = no target; unparsable → -1 so subProblem() shows "Pace must be m:ss"
const parseOpt = (t: string) => (t.trim() ? parseMMSS(t) ?? -1 : undefined)
const paceText = (s?: SubStep) => (s?.paceSec ? fmtMMSS(s.paceSec) : '')
const toFStep = (s: SubStep): FStep => ({ amt: toField(s), effort: s.effort, pace: paceText(s) })

function formsFrom(sub: SubType | null, runKm: number) {
  const tab = tabFor(sub)
  const b = sub?.blocks[0]
  return {
    tab,
    reps: tab === 'reps' && b
      ? { reps: String(b.reps), amt: toField(b.steps[0]), pace: paceText(b.steps[0]), rec: b.steps[1]?.sec ? fmtMMSS(b.steps[1].sec) : '' }
      : { reps: '6', amt: { text: '800', unit: 'm' as Unit }, pace: '', rec: '1:30' },
    single: tab === 'single' && b
      ? { amt: toField(b.steps[0]), pace: paceText(b.steps[0]) }
      : { amt: toField({ km: roundKm(runKm) }), pace: '' },
    builder: sub?.blocks.length
      ? sub.blocks.map(x => ({ reps: String(x.reps), steps: x.steps.map(toFStep) }))
      : [{ reps: '1', steps: [toFStep({ km: 1, effort: 'fast' })] }],
  }
}

function fromBuilder(bs: FBlock[]): SubType | null {
  const blocks: SubType['blocks'] = []
  for (const b of bs) {
    const steps: SubStep[] = []
    for (const s of b.steps) {
      const a = parseAmt(s.amt)
      if (!a) return null
      const p = parseOpt(s.pace)
      steps.push({ ...a, effort: s.effort, ...(p !== undefined ? { paceSec: p } : {}) })
    }
    blocks.push({ reps: Number(b.reps), steps })
  }
  return { blocks }
}

export default function SubTypeSheet() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const runs = useRunStore(s => s.runs)
  const setSubType = useRunStore(s => s.setSubType)
  const eff = useEffectiveSubTypes()
  const run = runs.find(r => r.id === id)
  const [forms, setForms] = useState(() => formsFrom(run ? eff[run.id] ?? null : null, run?.distanceKm ?? 1))

  if (!run || !run.typeId) {
    return <View style={[s.screen, s.center]}><Text style={s.dim}>Set a run type first</Text></View>
  }

  const { tab, reps, single, builder } = forms
  const set = (patch: Partial<typeof forms>) => setForms(f => ({ ...f, ...patch }))
  const recent = inUse(runs, eff, run.typeId).slice(0, 6)
  const presets = PRESETS.filter(p => !recent.some(r => key(r) === key(p)))

  const result: SubType | null = (() => {
    if (tab === 'single') { const a = parseAmt(single.amt); return a ? singleSub(a, parseOpt(single.pace)) : null }
    if (tab === 'reps') { const a = parseAmt(reps.amt); return a ? repsSub(Number(reps.reps), a, parseOpt(reps.pace), parseOpt(reps.rec)) : null }
    return fromBuilder(builder)
  })()
  const problem = result ? subProblem(result) : 'Fill in a distance or a time'
  const save = (sub: SubType) => { setSubType(run.id, sub); router.back() }

  const editStep = (bi: number, si: number, patch: Partial<FStep>) =>
    set({ builder: builder.map((b, i) => (i !== bi ? b : { ...b, steps: b.steps.map((st, j) => (j === si ? { ...st, ...patch } : st)) })) })

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={8}><Text style={s.close}>✕</Text></TouchableOpacity>
        <Text style={s.title}>Sub-type</Text>
        <TouchableOpacity onPress={() => save(NONE)} hitSlop={8}><Text style={s.none}>None</Text></TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {recent.length > 0 && <Chips title="Recent" subs={recent} onPick={sub => setForms(formsFrom(sub, run.distanceKm))} />}
        <Chips title="Presets" subs={presets} onPick={sub => setForms(formsFrom(sub, run.distanceKm))} />

        <View style={s.seg}>
          {(['reps', 'single', 'builder'] as Tab[]).map(t => (
            <TouchableOpacity key={t} style={[s.segItem, tab === t && s.segOn]} onPress={() => set({ tab: t })}>
              <Text style={[s.segText, tab === t && s.segTextOn]}>{t === 'reps' ? 'Reps' : t === 'single' ? 'Single' : 'Builder'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'reps' && (
          <View style={s.card}>
            <Field label="Reps"><Input value={reps.reps} onChange={v => set({ reps: { ...reps, reps: v } })} placeholder="6" /></Field>
            <Field label="Each"><AmtInput f={reps.amt} onChange={amt => set({ reps: { ...reps, amt } })} /></Field>
            <Field label="Pace" hint="optional"><Input value={reps.pace} onChange={v => set({ reps: { ...reps, pace: v } })} placeholder="3:45" suffix="/km" /></Field>
            <Field label="Recovery"><Input value={reps.rec} onChange={v => set({ reps: { ...reps, rec: v } })} placeholder="1:30" /></Field>
          </View>
        )}

        {tab === 'single' && (
          <View style={s.card}>
            <Field label="Distance / time"><AmtInput f={single.amt} onChange={amt => set({ single: { ...single, amt } })} /></Field>
            <Field label="Pace" hint="optional"><Input value={single.pace} onChange={v => set({ single: { ...single, pace: v } })} placeholder="4:30" suffix="/km" /></Field>
          </View>
        )}

        {tab === 'builder' && builder.map((b, bi) => (
          <View key={bi} style={s.card}>
            <View style={s.blockHead}>
              <Text style={s.blockTitle}>Block {bi + 1}</Text>
              <Input value={b.reps} onChange={v => set({ builder: builder.map((x, i) => (i === bi ? { ...x, reps: v } : x)) })} placeholder="1" suffix="×" />
              {builder.length > 1 && (
                <TouchableOpacity hitSlop={8} onPress={() => set({ builder: builder.filter((_, i) => i !== bi) })}><Text style={s.remove}>Remove</Text></TouchableOpacity>
              )}
            </View>
            {b.steps.map((st, si) => (
              <View key={si} style={s.step}>
                <View style={s.stepRow}>
                  <AmtInput f={st.amt} onChange={amt => editStep(bi, si, { amt })} />
                  {b.steps.length > 1 && (
                    <TouchableOpacity hitSlop={8} onPress={() => set({ builder: builder.map((x, i) => (i === bi ? { ...x, steps: x.steps.filter((_, j) => j !== si) } : x)) })}>
                      <Text style={s.remove}>✕</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={s.stepRow}>
                  {EFFORTS.map(e => (
                    <TouchableOpacity key={e} style={[s.effort, st.effort === e && s.effortOn]} onPress={() => editStep(bi, si, { effort: e })}>
                      <Text style={[s.effortText, st.effort === e && s.effortTextOn]}>{EFFORT_LABEL[e]}</Text>
                    </TouchableOpacity>
                  ))}
                  {st.effort !== 'rest' && <Input value={st.pace} onChange={v => editStep(bi, si, { pace: v })} placeholder="pace" />}
                </View>
              </View>
            ))}
            <TouchableOpacity onPress={() => set({ builder: builder.map((x, i) => (i === bi ? { ...x, steps: [...x.steps, toFStep({ sec: 90, effort: 'rest' })] } : x)) })}>
              <Text style={s.add}>+ Step</Text>
            </TouchableOpacity>
          </View>
        ))}
        {tab === 'builder' && (
          <TouchableOpacity onPress={() => set({ builder: [...builder, { reps: '1', steps: [toFStep({ km: 1, effort: 'fast' })] }] })}>
            <Text style={s.add}>+ Block</Text>
          </TouchableOpacity>
        )}

        <Text style={s.dim}>Label</Text>
        <Text style={s.preview}>{(!problem && label(result)) || '—'}</Text>
        {problem && <Text style={s.problem}>{problem}</Text>}

        <TouchableOpacity style={[buttons.primary, problem && { opacity: 0.4 }]} disabled={!!problem} onPress={() => result && save(result)}>
          <Text style={buttons.primaryText}>Save</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function Chips({ title, subs, onPick }: { title: string; subs: SubType[]; onPick: (sub: SubType) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.dim}>{title}</Text>
      <View style={s.chips}>
        {subs.map(sub => (
          <TouchableOpacity key={key(sub)} style={s.chip} onPress={() => onPick(sub)}>
            <Text style={s.chipText}>{label(sub)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  )
}

function Field({ label: l, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{l}{hint ? <Text style={s.dim}>  {hint}</Text> : null}</Text>
      {children}
    </View>
  )
}

function Input({ value, onChange, placeholder, suffix }: { value: string; onChange: (v: string) => void; placeholder: string; suffix?: string }) {
  return (
    <View style={s.inputWrap}>
      <TextInput
        style={s.input} value={value} onChangeText={onChange} placeholder={placeholder}
        placeholderTextColor={colors.textGhost} keyboardType="numbers-and-punctuation"
      />
      {suffix && <Text style={s.dim}>{suffix}</Text>}
    </View>
  )
}

function AmtInput({ f, onChange }: { f: AmtField; onChange: (f: AmtField) => void }) {
  return (
    <View style={s.inputWrap}>
      <TextInput
        style={s.input} value={f.text} onChangeText={text => onChange({ ...f, text })}
        placeholder={f.unit === 'time' ? '2:00' : f.unit === 'm' ? '800' : '10'}
        placeholderTextColor={colors.textGhost} keyboardType="numbers-and-punctuation"
      />
      {(['m', 'km', 'time'] as Unit[]).map(u => (
        <TouchableOpacity key={u} onPress={() => onChange({ text: '', unit: u })} hitSlop={4}>
          <Text style={[s.unit, f.unit === u && s.unitOn]}>{u === 'time' ? 'm:ss' : u}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgApp },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 },
  close:  { fontFamily: fonts.body, fontSize: 18, color: colors.textPrimary },
  title:  { fontFamily: fonts.body, fontSize: 17, fontWeight: '600', color: colors.textPrimary },
  none:   { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  body:   { paddingHorizontal: 20, gap: 14 },
  dim:    { fontFamily: fonts.body, fontSize: 12, color: colors.textDim },
  chips:  { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip:   { backgroundColor: colors.bgElevated, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontFamily: fonts.mono, fontSize: 12, color: colors.textPrimary },
  seg:    { flexDirection: 'row', backgroundColor: colors.bgSurface, borderRadius: 12, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9 },
  segOn:  { backgroundColor: colors.accent },
  segText: { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },
  segTextOn: { color: colors.ink, fontWeight: '600' },
  card:   { backgroundColor: colors.bgSurface, borderRadius: 16, padding: 12, gap: 10 },
  field:  { gap: 6 },
  fieldLabel: { fontFamily: fonts.body, fontSize: 13, color: colors.textPrimary },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input:  { minWidth: 70, backgroundColor: colors.bgElevated, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, fontFamily: fonts.mono, fontSize: 14, color: colors.textPrimary },
  unit:   { fontFamily: fonts.body, fontSize: 12, color: colors.textGhost },
  unitOn: { color: colors.lime, fontWeight: '700' },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  blockTitle: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  step:   { gap: 6, borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: 8 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  effort: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.bgElevated },
  effortOn: { backgroundColor: colors.accent },
  effortText: { fontFamily: fonts.body, fontSize: 11, color: colors.textSecondary },
  effortTextOn: { color: colors.ink, fontWeight: '600' },
  remove: { fontFamily: fonts.body, fontSize: 12, color: colors.textGhost },
  add:    { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.lime },
  preview: { fontFamily: fonts.mono, fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  problem: { fontFamily: fonts.body, fontSize: 12, color: colors.danger },
})
```

- [ ] **Step 3: Verify** — `npx tsc --noEmit` → no errors.

- [ ] **Step 4: Files ready** — `app/run/[id]/sub-type.tsx`, `app/_layout.tsx`.

---

### Task 5: Run Detail — chip, target pace, Compare order

**Files:** Modify `app/run/[id].tsx`

- [ ] **Step 1: Imports**

```tsx
import { useEffectiveSubTypes } from '../../src/subtypes/useSubTypes'
import { key, label, targetVsActual } from '../../src/subtypes/subtypes'
```

- [ ] **Step 2: Chip** — in `RunDetail`, add with the other hooks (before `if (!run)`):

```tsx
  const eff = useEffectiveSubTypes()
```

Right after the type pill's closing `</TouchableOpacity>` inside `kickerRow`:

```tsx
            {/* RA-42: saved or detected sub-type; tap to confirm / edit */}
            {run.typeId && (
              <TouchableOpacity style={s.subPill} activeOpacity={0.7} onPress={() => router.push(`/run/${run.id}/sub-type`)}>
                <Text style={s.subPillText}>{label(eff[run.id] ?? null) ?? 'Add sub-type'} ▾</Text>
              </TouchableOpacity>
            )}
```

Styles: change `kickerRow` to `{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }` and add:

```tsx
  subPill:      { height: 28, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 14, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.bgSurface },
  subPillText:  { fontFamily: fonts.mono, fontSize: 11, color: colors.textPrimary },
  targetCard:   { backgroundColor: colors.bgSurface, borderRadius: 18, padding: 14, gap: 6 },
  targetRow:    { flexDirection: 'row', justifyContent: 'space-between' },
  targetCell:   { flex: 1, fontFamily: fonts.mono, fontSize: 12, color: colors.textSecondary },
```

- [ ] **Step 3: Target pace section** — add above `// ─── Segments Section`:

```tsx
// ─── Target pace (RA-42) ─────────────────────────────────────────────────────
// Only when the saved sub-type has target paces and the run has Watch steps to compare against.

function TargetSection({ run }: { run: Run }) {
  const rows = targetVsActual(run.subType, run.segments)
  if (rows.length === 0) return null
  return (
    <View>
      <SectionTitle title="Target pace" />
      <View style={s.targetCard}>
        <View style={s.targetRow}>
          <Text style={s.targetCell}>Rep</Text><Text style={s.targetCell}>Target</Text><Text style={s.targetCell}>Ran</Text>
        </View>
        {rows.map(r => (
          <View key={r.n} style={s.targetRow}>
            <Text style={s.targetCell}>{r.n}</Text>
            <Text style={s.targetCell}>{fmtPace(r.target, UNIT)}</Text>
            <Text style={[s.targetCell, r.actual <= r.target && { color: colors.lime }]}>{fmtPace(r.actual, UNIT)}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}
```

and render it just before `{run.segments && <SegmentsSection … />}`:

```tsx
        <TargetSection run={run} />
```

- [ ] **Step 4: Compare order** — in `CompareSheet`, replace the `others` computation:

```tsx
  const eff = useEffectiveSubTypes()
  const k = key(eff[run.id] ?? null)
  const sameType = runs
    .filter(r => r.id !== run.id && r.typeId === run.typeId)
    .sort((x, y) => y.date.localeCompare(x.date))
  // RA-42: same sub-type first, then the rest of the type
  const same = (r: Run) => k !== null && key(eff[r.id] ?? null) === k
  const others = [...sameType.filter(same), ...sameType.filter(r => !same(r))]
```

- [ ] **Step 5: Verify** — `npx tsc --noEmit` → no errors.

- [ ] **Step 6: Files ready** — `app/run/[id].tsx`.

---

### Task 6: New run card — step 2 (Confirm / Edit)

**Files:** Modify `app/(tabs)/dashboard.tsx`

- [ ] **Step 1: Imports**

```tsx
import { useEffectiveSubTypes } from '../../src/subtypes/useSubTypes'
import { label } from '../../src/subtypes/subtypes'
```

- [ ] **Step 2: Card** — replace the start of `NewRunCard` up to and including the `if (waiting.length === 0) return null` line with:

```tsx
function NewRunCard({ router }: { router: ReturnType<typeof useRouter> }) {
  const runs = useRunStore(s => s.runs)
  const setType = useRunStore(s => s.setType)
  const setSubType = useRunStore(s => s.setSubType)
  const eff = useEffectiveSubTypes()
  // RA-42 step 2: the run whose type was just chosen. Screen state only: leaving keeps the detected sub-type.
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const confirmRun = confirmId ? runs.find(r => r.id === confirmId) : undefined
  const sub = confirmRun ? eff[confirmRun.id] ?? null : null
  if (confirmRun && label(sub)) {
    return (
      <View style={s.newRun}>
        <Text style={s.newRunKicker}>NEW RUN · SUB-TYPE</Text>
        <Text style={s.newRunName} numberOfLines={1}>{confirmRun.name}</Text>
        <Text style={s.newRunSub}>{label(sub)}</Text>
        <View style={s.newRunActions}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={s.newRunBtn} onPress={() => { setSubType(confirmRun.id, sub); setConfirmId(null) }}>
              <Text style={s.newRunBtnText}>Confirm</Text>
            </TouchableOpacity>
            <TouchableOpacity style={buttons.outline} onPress={() => { setConfirmId(null); router.push(`/run/${confirmRun.id}/sub-type`) }}>
              <Text style={buttons.outlineText}>Edit</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    )
  }
  const waiting = runs.filter(r => r.needsType)  // store is newest first
  if (waiting.length === 0) return null
```

Change the Choose type handler:

```tsx
        <TouchableOpacity style={s.newRunBtn} onPress={() => pickRunType(run.name, undefined, typeId => {
          setType([run.id], typeId)
          if (typeId) setConfirmId(run.id)  // Unclassified has no sub-type → no step 2
        })}>
```

Add the style:

```tsx
  newRunSub:       { fontFamily: fonts.mono, fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginTop: 4 },
```

- [ ] **Step 3: Verify** — `npx tsc --noEmit` → no errors.

- [ ] **Step 4: Files ready** — `app/(tabs)/dashboard.tsx`.

---

### Task 7: All runs — Sub-type filter and row labels

**Files:** Modify `app/(tabs)/runs.tsx`, `src/components/RunCard.tsx`

- [ ] **Step 1: runs.tsx imports** — add `UNCLASSIFIED` to the `RunPickerList` import, and:

```tsx
import { useEffectiveSubTypes } from '../../src/subtypes/useSubTypes'
import { inUse, key, label } from '../../src/subtypes/subtypes'
```

- [ ] **Step 2: Filtered list** — replace `const sections = buildSections(runs, selectedTypeId, sort)` with:

```tsx
  // RA-42: Sub-type filter, shown once a real type is chosen
  const eff = useEffectiveSubTypes()
  const [subKey, setSubKey] = useState<string | null>(null)
  const realType = selectedTypeId && selectedTypeId !== UNCLASSIFIED ? selectedTypeId : null
  const subOptions = realType ? inUse(runs, eff, realType) : []
  const shown = realType && subKey ? runs.filter(r => key(eff[r.id] ?? null) === subKey) : runs
  const sections = buildSections(shown, selectedTypeId, sort)
```

In the `bulk` effect, after `setSelectedTypeId(null)` add `setSubKey(null)`.

- [ ] **Step 3: Filter pill** — replace the type `FilterPill` and add the sub-type one after it:

```tsx
          <FilterPill label={typeLabel(selectedTypeId)} onPress={() => pickType(t => { setSelectedTypeId(t); setSubKey(null) })} />
          {subOptions.length > 0 && (
            <FilterPill
              label={(subKey && label(subOptions.find(o => key(o) === subKey) ?? null)) || 'All sub-types'}
              onPress={() => pick('Sub-type', ['All sub-types', ...subOptions.map(o => label(o)!)], i => setSubKey(i === 0 ? null : key(subOptions[i - 1])))}
            />
          )}
```

- [ ] **Step 4: RunCard label** — in `src/components/RunCard.tsx`:

```tsx
import { useEffectiveSubTypes } from '../subtypes/useSubTypes'
import { label } from '../subtypes/subtypes'
```
In the component, after `typeColor`:
```tsx
  const sub = label(useEffectiveSubTypes()[run.id] ?? null)  // RA-42
```
Replace the `s.sub` line:
```tsx
        <Text style={s.sub} numberOfLines={1}>{fmtDate(run.date)} · {type?.name ?? 'Unclassified'}{sub ? ` · ${sub}` : ''}</Text>
```

- [ ] **Step 5: Verify** — `npx tsc --noEmit` → no errors; all self-checks still pass:

```
node src/subtypes/subtypes.check.ts
node src/db/sync.check.ts
node src/healthkit/import.check.ts
node src/facts/facts.check.ts
node src/utils/compare.check.ts
```

- [ ] **Step 6: Files ready** — `app/(tabs)/runs.tsx`, `src/components/RunCard.tsx`.

---

### Task 8: Docs

**Files:** Modify `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`

- [ ] **Step 1: architecture.md** — add after `### Run types (RA-39)`:

```markdown
### Run sub-types (RA-42)

Spec: `docs/superpowers/specs/2026-11-28-run-sub-type-design.md`. Plan: `docs/superpowers/plans/2026-11-28-run-sub-type.md`.
- **Model:** `runs.sub_type` (jsonb / SQLite TEXT, v10) = blocks; block = reps × steps; step = km or sec + effort (fast / steady / easy / rest) + optional target pace. `{ blocks: [] }` = "None". Label and match key (structure without pace) are computed (`src/subtypes/subtypes.ts`), never stored.
- **Effective = saved ?? detected.** Detection: Watch steps (warm-up / cool-down dropped, reps to 100 m, rests to 15 s, shortest repeating unit); no steps → the type's most-used sub-type if it has several steps, else the distance rounded to whole km / race distance (±3 %). Detected values are shown, never written; Confirm (New run card step 2) or Save (sheet `app/run/[id]/sub-type.tsx`) writes. `useEffectiveSubTypes()` computes all runs once per store change.
- **Writes:** `useRunStore.setSubType(id, sub)` (refuses invalid via `subProblem`). `setType` clears a saved sub-type when the type changes. HealthKit inserts never contain `sub_type`.
- **Used by:** Run Detail chip + target-vs-actual pace, All runs Sub-type filter + row label, Compare (same sub-type first). km only until RA-6.
```

- [ ] **Step 2: CLAUDE.md** — after the Shoes bullet in Stack:

```markdown
- **Sub-types (RA-42)** — `src/subtypes/` pure (self-check `node src/subtypes/subtypes.check.ts`); `runs.sub_type` = blocks of steps, label/key computed; screens show saved ?? detected and only Confirm / Save writes. See `architecture.md` → Run sub-types.
```

In Data Rules, change "nor `type_id` / `needs_type` / `notes` / `shoe_id`" to "nor `type_id` / `needs_type` / `notes` / `shoe_id` / `sub_type`".

- [ ] **Step 3: HANDOFF.md** — in "Current task: RA-42", replace **Next:** with the implementation state (what passed, what Bar must run: the migration, then `npx expo start --dev-client`; JS only, no rebuild) and the device test list from Task 9.

- [ ] **Step 4: Files ready** — the three docs.

---

### Task 9: Jira draft + Bar's device test

- [ ] **Step 1: Jira RA-42 draft** — write an updated description (user story + acceptance criteria matching the spec: blocks model, Reps / Single / Builder, optional pace not used for matching, detection + Confirm on new runs, rounding, filter + Compare, type change clears it). Show it to Bar; write it into RA-42 **only after he approves**.

- [ ] **Step 2: Bar's device test** (before: run `supabase/migrations/2026-11-28-sub-type.sql` in the SQL Editor; then `npx expo start --dev-client`, JS only):
  1. Real Watch interval run (custom workout): New run card → Choose type → step 2 shows e.g. `6 × 800 m / 90 s` → Confirm. Run Detail chip shows it.
  2. Run without steps of ~10.2 km, type Tempo: chip shows `10 km` (detected, not saved). Open the sheet → Single tab pre-filled.
  3. Builder: build `5 × (2′ F / 1′ S / 1′ E)` on a fartlek run, Save; it appears in Recent next time.
  4. Reps with pace `3:45` on a Watch interval run → Run Detail shows the Target pace table.
  5. Change that run's type → chip goes back to the detected value.
  6. All runs: pick the type → Sub-type filter lists the labels; picking one filters; rows show the label.
  7. Compare from Run Detail: same sub-type runs listed first.
  8. Airplane mode: edit a sub-type, restart, back online → it syncs (check in Supabase `runs.sub_type`).
```
