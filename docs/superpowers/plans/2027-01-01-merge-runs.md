# Merge runs (RA-66) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Join runs recorded in several parts into one run with everything worked out together, and take them apart again.

**Architecture:** The first run's row becomes the merged run (`runs.merge` holds the parts and its own values from before); the other rows get `runs.merged_into` and are left out by `loadRuns()` and by the Supabase functions. The numbers come from Apple Health again: `joinParts()` chains the workouts, with each break as a pause. Undo writes the old values back.

**Tech Stack:** Expo / React Native, TypeScript, expo-sqlite, Supabase Postgres, HealthKit (Nitro). Self-checks are plain `node file.check.ts`.

**Spec:** `docs/superpowers/specs/2027-01-01-merge-runs-design.md`

**Changed while building (after the review):** the cloud gets one update per merge and a trigger hides the parts (`merge_changed`), in place of one update per run; `mergeRows()` / `undoRows()` return `Writes`; `timeForKm()` looks inside one stretch only. `architecture.md` → Merged runs is right where this plan differs.

**Commits:** Bar approves files and messages before any commit, so the tasks have no commit step. The split is in Task 9. No `Co-Authored-By` line.

---

## Files

| File | What |
|---|---|
| `src/healthkit/joinParts.ts` (new) | Pure: several workouts → one `Run` |
| `src/healthkit/joinParts.check.ts` (new) | Its self-check |
| `src/merge/merge.ts` (new) | Pure: which runs fit, the user's fields, rows to write for merge and undo, labels |
| `src/merge/merge.check.ts` (new) | Its self-check |
| `src/merge/actions.ts` (new) | Read, save, undo, label: the only file that writes a merge |
| `app/merge.tsx` (new) | Preview page |
| `src/healthkit/mapWorkout.ts`, `bests.ts` | Export what `joinParts` reuses |
| `src/types/index.ts`, `src/db/merge.ts`, `schema.ts`, `queries.ts` | Two columns, hidden parts, several writes in one transaction |
| `src/healthkit/importRuns.ts` | Hidden parts count as saved; second read and backfills |
| `src/routes/readRoutes.ts`, `uploadRoutes.ts`, `useRoute.ts`, `app/run/[id]/map.tsx`, `share.tsx` | Several Health ids per run |
| `src/notify/remind.ts` | A part's reminder moves to the merged run |
| `app/(tabs)/runs/index.tsx`, `app/run/[id].tsx`, `app/run/[id]/segments.tsx`, `src/components/SegmentsTable.tsx`, `app/_layout.tsx` | Screens |
| `supabase/schema.sql`, `supabase/migrations/2027-01-01-merge-runs.sql`, `supabase/tests/*.sql` | Server |

---

### Task 1: Join the workouts

**Files:** Create `src/healthkit/joinParts.ts`, `src/healthkit/joinParts.check.ts`. Modify `src/healthkit/mapWorkout.ts`, `src/healthkit/bests.ts`, `src/types/index.ts`.

- [ ] **Step 1: Export what is reused.** In `bests.ts` put `export` before `function secAt`. In `mapWorkout.ts` put `export` before `round2`, `meanHr`, `form`, `KM_PER_MI` and the line `const PAUSE = 1, …`. Take the line out of `bests()` so both use it:

```ts
/** RA-37 / RA-66: distance over active time, bent through Apple's km marks (without them: through the run's total). null = no distance samples. */
export function kmLine(w: WorkoutInput, dist: Sample[], distanceKm: number, paused: [number, number][]): Pt[] | null {
  if (dist.length === 0 || distanceKm <= 0) return null
  const start = ms(w.start)
  const active = (t: number) => Math.max(0, (t - start - pausedIn(paused, start, t)) / 1000)
  const line: Pt[] = [[0, 0]]
  let km = 0, sec = 0
  for (const s of dist) {
    sec = Math.max(sec, active(ms(s.start))); line.push([km, sec])   // a gap between samples = standing still
    km += s.value / 1000
    sec = Math.max(sec, active(ms(s.end))); line.push([km, sec])
  }
  const chain = appleChain(w, distanceKm)
  const marks: Pt[] = chain
    ? chain.map((e, i) => [i < chain.length - 1 ? i + 1 : distanceKm, active(ms(e.end))])
    : [[distanceKm, sec]]
  return throughMarks(line, marks)
}

/** RA-37: fastest stretch per badge distance. null = nothing was measured. */
function bests(w: WorkoutInput, dist: Sample[], distanceKm: number, timeSec: number, paused: [number, number][]): Bests | null {
  const line = kmLine(w, dist, distanceKm, paused)
  return line && bestsOf(line, distanceKm, timeSec)
}
```

In `src/types/index.ts` add to `Segment`:

```ts
  part?: number   // RA-66: this step is a whole run of a merged one (its place, from 1); the user can label it
```

- [ ] **Step 2: Write the failing check** `src/healthkit/joinParts.check.ts`:

```ts
// Run: node src/healthkit/joinParts.check.ts
import { joinParts, type Part } from './joinParts.ts'
import { mapWorkout, type Sample, type WorkoutInput } from './mapWorkout.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const T0 = Date.parse('2026-12-28T06:00:00Z')
const at = (sec: number) => new Date(T0 + sec * 1000)

/** An even run of `km` at `pace` s/km from second `from`, heart rate `bpm`; one distance sample per 100 m. */
function part(from: number, km: number, pace: number, bpm: number, more: Partial<WorkoutInput> = {}): Part {
  const sec = km * pace, n = Math.round(km * 10)
  const dist: Sample[] = Array.from({ length: n }, (_, i) => ({ start: at(from + i * pace / 10), end: at(from + (i + 1) * pace / 10), value: 100 }))
  const hr: Sample[] = Array.from({ length: Math.floor(sec / 5) }, (_, i) => ({ start: at(from + i * 5), end: at(from + i * 5), value: bpm }))
  const steps: Sample[] = [{ start: at(from), end: at(from + sec), value: sec / 60 * 170 }]
  const w: WorkoutInput = {
    uuid: `P${from}`, start: at(from), end: at(from + sec), duration: { unit: 's', quantity: sec },
    totalDistance: { unit: 'km', quantity: km }, totalEnergyBurned: { unit: 'kcal', quantity: km * 60 },
    metadata: { HKElevationAscended: { unit: 'm', quantity: 10 }, HKIndoorWorkout: false }, ...more,
  }
  return { w, hr, dist, steps, stride: [], run: mapWorkout(w, hr, dist, steps) }
}

// 2.4 km at 6:30, 5 minutes' break, 1.6 km at 5:00
const a = part(0, 2.4, 390, 130), b = part(936 + 300, 1.6, 300, 160)
const two = joinParts([a, b])
eq([two.id, two.healthkitUuid], ['p0', 'p0'], 'the first run keeps its id')
eq([two.distanceKm, two.timeSec], [4, 1416], 'distance and time added up, without the break')
eq(two.splits.map(s => [s.km, s.timeSec]), [[1, 390], [2, 390], [3, 336], [4, 300]], 'km 3 = 400 m at 6:30 + 600 m at 5:00, without the break')
eq(two.splits.map(s => s.avgHr), [130, 130, two.splits[2].avgHr, 160], 'heart rate per split')
eq(two.splits[3].cadence, 170, 'cadence per split')
eq([two.avgHr, two.minHr, two.maxHr], [Math.round((130 * 936 + 160 * 480) / 1416), 130, 160], 'heart rate weighted by time')
eq([two.elevGain, two.calories, two.cadence], [20, 240, 170], 'climb and calories added up, cadence over the whole run')
eq(two.splitsMi!.map(s => s.km), [1.61, 3.22, 4], 'mile splits go on across the runs')
eq(two.splitsMi!.reduce((n, s) => n + s.timeSec, 0), 1416, 'mile splits add up to the run')
eq(two.hrCurve!.length, 80, 'one heart rate line')
eq(two.segments!.map(s => [s.type, s.label, s.part, s.distanceKm, s.timeSec, s.avgHr]), [['main', 'Run 1', 1, 2.4, 936, 130], ['main', 'Run 2', 2, 1.6, 480, 160]], 'the structure is the runs')
eq(two.name, 'Run: 4.0km', 'default name')
eq(two.indoor, false, 'outdoor')

// A run with its own steps brings them, and its plan blocks don't mix with another run's
const goal = (block: [number, number, number, number]) => ({ km: 0.4, effort: 'work' as const, block })
const steps = [{ type: 'rep' as const, label: 'Work', distanceKm: 0.4, timeSec: 96, avgHr: 168, goal: goal([0, 0, 1, 1]) }, { type: 'rest' as const, label: 'Recovery', distanceKm: 0.2, timeSec: 80, avgHr: 150 }]
const wa = { ...a, run: { ...a.run, segments: steps } }, wb = { ...b, run: { ...b.run, segments: steps } }
const c = part(3000, 1, 400, 120)
eq(joinParts([wa, c]).segments!.map(s => [s.label, s.part]), [['Work', undefined], ['Recovery', undefined], ['Run 2', 2]], 'steps stay, the plain run is one')
eq(joinParts([wa, wb]).segments!.flatMap(s => (s.goal ? [s.goal.block[0]] : [])), [0, 1], 'plan blocks are numbered on')

// Best times cross a break only when it is under a minute
const best = (gap: number) => joinParts([part(0, 3, 300, 150), part(900 + gap, 3, 300, 150)]).bests
eq(best(59), { '5': 1500 }, 'an accidental stop counts as running on')
eq(best(60), {}, 'a longer rest: no 5K that wasn\'t run in one go')
eq(joinParts([part(0, 1, 400, 120), part(1000, 5, 290, 160)]).bests, { '5': 1450 }, 'a 5K inside one run always counts')

// Three runs; one without distance samples → no splits made up
const three = joinParts([part(0, 2, 495, 128), part(1000, 5, 360, 158), part(2900, 1.5, 460, 135)])
eq([three.distanceKm, three.timeSec, three.splits.length], [8.5, 990 + 1800 + 690, 9], 'three runs')
eq(three.splits.reduce((n, s) => n + s.timeSec, 0), three.timeSec, 'splits add up to the run')
const bare = { ...b, dist: [] }
eq([joinParts([a, bare]).splits, joinParts([a, bare]).splitsMi, joinParts([a, bare]).bests], [[], null, {}], 'a part without samples: no splits, no best time')
// A run that ended while paused: the pause and the break are one
const open = part(0, 1, 360, 130, { events: [{ type: 1, start: at(360), end: at(360) }] })
eq(joinParts([open, part(500, 1, 360, 130)]).splits.map(s => s.timeSec), [360, 360], 'an open pause closes when the next run starts')

console.log('joinParts.check: all passed')
```

- [ ] **Step 3: Run it.** `node src/healthkit/joinParts.check.ts` → fails: cannot find module `./joinParts.ts`.

- [ ] **Step 4: Write** `src/healthkit/joinParts.ts`:

```ts
// RA-66: several workouts → one Run. A break between two of them is a pause. Pure. Check: node src/healthkit/joinParts.check.ts
import type { Run, Segment, Split } from '../types/index.ts'
import { BEST_KEYS, bestsOf, secAt, type Bests, type Pt } from './bests.ts'
import { form, KM_PER_MI, kmLine, mapWorkout, meanHr, PAUSE, pauses, RESUME, round2, SEGMENT, type Sample, type WorkoutInput } from './mapWorkout.ts'

/** One workout as read from Health, and what the import makes of it (steps and plan included). */
export interface Part { w: WorkoutInput; hr: Sample[]; dist: Sample[]; steps: Sample[]; stride: Sample[]; run: Run }

const SAME_RUN = 60   // s: a shorter break is an accidental stop, so a best time may cross it
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
/** null only when no part has it */
const total = (v: (number | null)[]) => (v.some(x => x != null) ? sum(v.map(x => x ?? 0)) : null)
const have = (v: (number | null)[]) => v.filter((x): x is number => x != null)

export const breakSec = (a: Part, b: Part) => (b.w.start.getTime() - a.w.end.getTime()) / 1000

/** parts: two or more, oldest first, not overlapping. */
export function joinParts(parts: Part[]): Run {
  const runs = parts.map(p => p.run), first = parts[0].w, last = parts[parts.length - 1].w
  const distanceKm = round2(sum(runs.map(r => r.distanceKm))), timeSec = sum(runs.map(r => r.timeSec))
  const all = (k: 'hr' | 'dist' | 'steps' | 'stride') => parts.flatMap(p => p[k])
  const events = parts.flatMap((p, i) => [
    ...(p.w.events ?? []).filter(e => e.type !== SEGMENT),
    ...(i < parts.length - 1 ? [{ type: PAUSE, start: p.w.end, end: p.w.end }, { type: RESUME, start: parts[i + 1].w.start, end: parts[i + 1].w.start }] : []),
  ])
  const w: WorkoutInput = {
    uuid: first.uuid, start: first.start, end: last.end, duration: { unit: 's', quantity: timeSec },
    totalDistance: { unit: 'km', quantity: distanceKm }, events, metadata: first.metadata,
  }
  const base = mapWorkout(w, all('hr'), all('dist'), all('steps'), all('stride'))
  const withHr = runs.filter(r => r.avgHr != null), mins = have(runs.map(r => r.minHr)), maxs = have(runs.map(r => r.maxHr))

  // each part's own line, one after the other
  const lines = parts.map(p => kmLine(p.w, p.dist, p.run.distanceKm, pauses(p.w.events ?? [], p.w.end.getTime())))
  const paused = pauses(events, last.end.getTime())
  const line = lines.every(l => l != null) ? chain(lines as Pt[][], runs) : null
  const splits = (link: number): Split[] => (line ? splitsOf(line, link, distanceKm, timeSec, first.start.getTime(), paused, all('hr'), all('steps'), all('stride')) : [])

  return {
    ...base, distanceKm, timeSec,
    avgHr: withHr.length ? Math.round(sum(withHr.map(r => r.avgHr! * r.timeSec)) / sum(withHr.map(r => r.timeSec))) : null,
    minHr: mins.length ? Math.min(...mins) : null,
    maxHr: maxs.length ? Math.max(...maxs) : null,
    elevGain: total(runs.map(r => r.elevGain)),
    calories: total(runs.map(r => r.calories)),
    weather: runs.find(r => r.weather)?.weather ?? null,
    indoor: runs.every(r => r.indoor === true) ? true : runs.some(r => r.indoor === false) ? false : null,
    splits: splits(1),
    splitsMi: line ? splits(KM_PER_MI) : null,
    bests: bestsAcross(parts, lines),
    segments: segmentsOf(runs),
  }
}

function chain(lines: Pt[][], runs: Run[]): Pt[] {
  const out: Pt[] = []
  let km = 0, sec = 0
  lines.forEach((l, i) => {
    const { distanceKm: d, timeSec: t } = runs[i]
    for (const [k, s] of l) out.push([km + Math.min(k, d), sec + Math.min(s, t)])
    km += d; sec += t
    out.push([km, sec])   // the line may end a second early
  })
  return out
}

function splitsOf(line: Pt[], link: number, distanceKm: number, timeSec: number, start: number, paused: [number, number][], hr: Sample[], steps: Sample[], stride: Sample[]): Split[] {
  /** Active second → clock time; on the edge of a pause: before it, or after it. */
  const clock = (sec: number, after: boolean) => paused.reduce((t, [a, b]) => (t > a || (after && t >= a) ? t + b - a : t), start + sec * 1000)
  const n = Math.ceil(distanceKm / link - 0.005)   // as in appleChain()
  const out: Split[] = []
  let before = 0
  for (let i = 1; i <= n; i++) {
    const sec = i < n ? secAt(line, i * link, 'first') : timeSec
    const from = clock(before, true), to = clock(sec, false), time = Math.round(sec) - Math.round(before)
    out.push({ km: i < n ? round2(i * link) : distanceKm, timeSec: time, avgHr: meanHr(hr, from, to), ...form(steps, stride, paused, from, to, time) })
    before = sec
  }
  return out
}

/** Parts with less than a minute between them count as one stretch. */
function bestsAcross(parts: Part[], lines: (Pt[] | null)[]): Bests {
  const out: Bests = {}
  for (let i = 0; i < parts.length;) {
    let j = i + 1
    while (j < parts.length && breakSec(parts[j - 1], parts[j]) < SAME_RUN) j++
    const ls = lines.slice(i, j), runs = parts.slice(i, j).map(p => p.run)
    if (ls.every(l => l != null)) {
      const got = bestsOf(chain(ls as Pt[][], runs), round2(sum(runs.map(r => r.distanceKm))), sum(runs.map(r => r.timeSec)))
      for (const k of BEST_KEYS) if (got[k] != null) out[k] = Math.min(out[k] ?? Infinity, got[k])
    }
    i = j
  }
  return out   // never null: null would make the app take a best time from the splits
}

function segmentsOf(runs: Run[]): Segment[] {
  let blocks = 0
  return runs.flatMap((r, i): Segment[] => {
    if (!r.segments?.length) return [{ type: 'main', label: `Run ${i + 1}`, distanceKm: r.distanceKm, timeSec: r.timeSec, avgHr: r.avgHr, part: i + 1 }]
    const from = blocks
    blocks += 1 + Math.max(-1, ...r.segments.map(s => s.goal?.block[0] ?? -1))
    return r.segments.map(s => (s.goal ? { ...s, goal: { ...s.goal, block: [s.goal.block[0] + from, s.goal.block[1], s.goal.block[2], s.goal.block[3]] } } : s))
  })
}
```

- [ ] **Step 5: Run** `node src/healthkit/joinParts.check.ts`, `node src/healthkit/import.check.ts`, `node src/achievements/achievements.check.ts`, `npx tsc --noEmit`. All pass.

---

### Task 2: Which runs fit, and what is written

**Files:** Create `src/merge/merge.ts`, `src/merge/merge.check.ts`. Modify `src/types/index.ts`, `src/db/merge.ts`.

- [ ] **Step 1: Types.** In `src/types/index.ts` add to `Run`:

```ts
  merge?: Merge | null      // RA-66: this run was made from several; null / absent = a normal run
```

and above it:

```ts
/** RA-66: what a merged run was made from, oldest first (the first one is the run itself), and its own row from before. */
export interface Merge { parts: { id: string; uuid: string; km: number }[]; before: Record<string, unknown> }
```

In `src/db/merge.ts`: add `'merge'` to `JSON_COLS`; add `merge?: Merge | null` and `merged_into?: string | null` to `RunRow` (import `Merge`); add `merge: r.merge ?? null,` to `rowToRun`. Leave both out of `runToRow`, so an import never writes them.

- [ ] **Step 2: Write the failing check** `src/merge/merge.check.ts`:

```ts
// Run: node src/merge/merge.check.ts
import { rowToRun, runToRow, type RunRow } from '../db/merge.ts'
import type { Run } from '../types/index.ts'
import { labelled, LABELS, mergeRows, problem, sameLabels, tooLong, undoRows, userFields } from './merge.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const run = (id: string, min: number, km: number, sec: number, more: Partial<Run> = {}): Run => ({
  id, healthkitUuid: id, typeId: null, name: `Run: ${km.toFixed(1)}km`, date: '2026-12-28', startedAt: new Date(Date.parse('2026-12-28T06:00:00Z') + min * 60_000).toISOString(),
  distanceKm: km, timeSec: sec, avgHr: 140, maxHr: 160, minHr: 120, elevGain: 10, cadence: 170, strideM: null, calories: 100, source: 'apple_health', notes: null,
  segments: null, splits: [], splitsMi: null, weather: null, hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...more,
})
const row = (r: Run, more: Partial<RunRow> = {}): RunRow => ({ ...runToRow(r), notes: r.notes, rpe: null, sub_type: null, shoe_id: null, ...more })
const a = run('a', 0, 2, 990), b = run('b', 17, 5.05, 1801), c = run('c', 48, 1.51, 697), far = run('d', 600, 5, 1500)
const list = [far, c, b, a], none = () => null

// which runs
eq(problem(['a'], list, none), 'Select two or more runs.', 'one run')
eq(problem(['c', 'a', 'b'], list, none), null, 'three in a row, in any order')
eq(problem(['a', 'c'], list, none), "There's another run between these. Select it too.", 'one skipped')
eq(problem(['c', 'd'], list, none), 'These runs are more than 30 minutes apart.', 'hours apart')
eq(problem(['a', 'b'], [b, { ...a, merge: { parts: [], before: {} } }], none), 'One of these is already merged. Undo that first, then merge them all.', 'merged already')
eq(problem(['a', 'b'], list, id => (id === 'b' ? 'Tel Aviv 10K' : null)), 'This run is your result for Tel Aviv 10K. Merging would change your race time.', 'race result')
eq(problem(['a', 'b'], [{ ...b, source: 'strava' }, a], none) != null, true, 'only runs from Apple Health')
eq([tooLong([1800]), tooLong([5, 1801])], [false, true], 'the real breaks: up to 30 minutes each')

// the user's own fields
const easy = row(a, { type_id: 'easy', shoe_id: 's1', notes: 'Legs heavy', rpe: 6 }), tempo = row(b, { type_id: 'tempo', shoe_id: 's2', notes: 'Flew' }), cool = row(c, { needs_type: true })
const f = userFields([easy, tempo, cool])
eq([f.type_id, f.shoe_id, f.rpe, f.notes, f.needs_type, f.sub_type], ['tempo', 's2', 6, 'Legs heavy\n\nFlew', false, null], 'from the longest, one effort, all notes')
eq(userFields([easy, { ...tempo, rpe: 8 }]).rpe, null, 'two different efforts')
eq(userFields([easy, { ...tempo, rpe: 6 }]).rpe, 6, 'the same effort twice')
eq(userFields([row(a), { ...row(b), needs_type: true }]).needs_type, true, 'no type and one was waiting')
eq(f.edits, {}, 'nothing corrected')
eq(userFields([{ ...easy, edits: { distanceKm: 2.1 } }, tempo]).edits, { distanceKm: 7.15 }, 'a corrected distance goes into the total')
eq(userFields([{ ...easy, edits: { avgHr: 150, maxHr: 150 } }, tempo]).edits, { avgHr: Math.round((150 * 990 + 140 * 1801) / 2791), maxHr: 160 }, 'corrected heart rate')
eq(userFields([easy, { ...tempo, edits: { name: 'Park loop' } }]).edits, { name: 'Park loop' }, "the longest run's own name")
eq(userFields([{ ...easy, edits: { name: 'Warm-up' } }, tempo]).edits, {}, "a shorter run's name is not taken")

// merge → undo gives back the same rows
const joined = run('a', 0, 7.05, 2791, { segments: [{ type: 'main', label: 'Run 1', distanceKm: 2, timeSec: 990, avgHr: 128, part: 1 }, { type: 'main', label: 'Run 2', distanceKm: 5.05, timeSec: 1801, avgHr: 158, part: 2 }] })
const sqlite = { ...easy, needs_type: 0 as unknown as boolean, indoor: 1 as unknown as boolean }
const ops = mergeRows([sqlite, tempo], joined, { type_id: 'tempo', shoe_id: null })
eq(ops.map(o => o.id), ['b', 'a'], 'the part is hidden first, so nothing counts twice')
eq(ops[0], { id: 'b', merged_into: 'a' }, 'a part only points at the merged run')
const main = { ...sqlite, ...ops[1] } as RunRow
eq([rowToRun(main).distanceKm, main.type_id, main.shoe_id, main.photo], [7.05, 'tempo', null, undefined], 'the merged run, with the choices of the preview')
eq(rowToRun(main).merge!.parts, [{ id: 'a', uuid: 'a', km: 2 }, { id: 'b', uuid: 'b', km: 5.05 }], 'its parts')
const back = undoRows(main)
eq(back.map(o => o.id), ['a', 'b'], 'undo: the run itself, then the part')
const restored = { ...main, ...back[0] } as RunRow
for (const k of Object.keys(easy) as (keyof RunRow)[]) if (k !== 'indoor') eq(restored[k] ?? null, easy[k] ?? null, `undo brings back ${k}`)
eq([restored.merge, restored.indoor, restored.needs_type], [null, true, false], 'real booleans: the cloud refuses 0 and 1')
eq(back[1], { id: 'b', merged_into: null }, 'the part shows again')
eq('photo' in back[0], false, "a photo is never put back: its file may be gone")

// labels
eq(LABELS.map(l => l.name), ['Work', 'Warm-up', 'Recovery', 'Cool-down'], 'the labels')
const warm = labelled(joined.segments!, 1, 'warmup')
eq(warm.map(s => [s.type, s.label]), [['warmup', 'Warm-up'], ['main', 'Run 2']], 'a warm-up')
eq(labelled(warm, 1, null)[0].label, 'Run 1', 'no label again')
eq(labelled(warm, 2, 'rest')[1].type, 'rest', 'a recovery')
eq(sameLabels(joined.segments, warm)!.map(s => s.label), ['Warm-up', 'Run 2'], 'a second read keeps the labels')

console.log('merge.check: all passed')
```

- [ ] **Step 3: Run** `node src/merge/merge.check.ts` → fails: cannot find module `./merge.ts`.

- [ ] **Step 4: Write** `src/merge/merge.ts`:

```ts
// RA-66: joining runs that were recorded in parts. Pure. Check: node src/merge/merge.check.ts. The numbers: src/healthkit/joinParts.ts.
import { rowToRun, runToRow, type RunRow } from '../db/merge.ts'
import type { Merge, Run, RunEdits, Segment } from '../types/index.ts'

const MAX_BREAK = 30 * 60       // s
const MAX_UNSURE = 2 * 3600     // s: a saved run has no end time, and pauses make it look shorter than it was. The real breaks are checked once Health was read
export const FAR = 'These runs are more than 30 minutes apart.'
export const UNREAD = "Couldn't read these runs from Apple Health. Nothing was changed."

const startOf = (r: Run) => (r.startedAt ? Date.parse(r.startedAt.replace(/(\.\d{3})\d+/, '$1')) : NaN)
const byStart = (a: Run, b: Run) => startOf(a) - startOf(b)

/** Why these runs can't be merged, or null. raceOf = the race whose result a run is. */
export function problem(ids: string[], runs: Run[], raceOf: (id: string) => string | null): string | null {
  const all = runs.filter(r => r.startedAt).sort(byStart), on = new Set(ids), mine = all.filter(r => on.has(r.id))
  if (ids.length < 2) return 'Select two or more runs.'
  if (mine.length < ids.length || mine.some(r => r.source !== 'apple_health' || !r.healthkitUuid)) return UNREAD
  if (mine.some(r => r.merge)) return 'One of these is already merged. Undo that first, then merge them all.'
  const race = mine.map(r => raceOf(r.id)).find(Boolean)
  if (race) return `This run is your result for ${race}. Merging would change your race time.`
  if (mine.some((r, i) => i > 0 && (startOf(r) - startOf(mine[i - 1])) / 1000 - mine[i - 1].timeSec > MAX_UNSURE)) return FAR
  const from = all.indexOf(mine[0])
  if (mine.some((r, i) => all[from + i] !== r)) return "There's another run between these. Select it too."
  return null
}
export const tooLong = (breaks: number[]) => breaks.some(s => s > MAX_BREAK)

const sum = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100

/** What the user set on the parts, for the merged run. rows: oldest first. */
export function userFields(rows: RunRow[]): Pick<RunRow, 'type_id' | 'shoe_id' | 'rpe' | 'notes' | 'needs_type' | 'sub_type' | 'edits'> {
  const shown = rows.map(rowToRun)
  const longest = shown.reduce((a, b) => (b.distanceKm > a.distanceKm ? b : a))
  const efforts = [...new Set(shown.flatMap(r => (r.rpe != null ? [r.rpe] : [])))]
  const edited = (k: keyof RunEdits) => rows.some(r => k in r.edits)
  const values = (k: 'distanceKm' | 'timeSec' | 'elevGain' | 'minHr' | 'maxHr') => shown.flatMap(r => (r[k] != null ? [r[k] as number] : []))
  const edits: RunEdits = {}
  for (const k of ['distanceKm', 'timeSec'] as const) if (edited(k)) edits[k] = sum(values(k))
  if (edited('elevGain')) edits.elevGain = values('elevGain').length ? sum(values('elevGain')) : null
  if (edited('avgHr')) {
    const hr = shown.filter(r => r.avgHr != null)
    edits.avgHr = hr.length ? Math.round(hr.reduce((n, r) => n + r.avgHr! * r.timeSec, 0) / hr.reduce((n, r) => n + r.timeSec, 0)) : null
  }
  if (edited('minHr')) edits.minHr = values('minHr').length ? Math.min(...values('minHr')) : null
  if (edited('maxHr')) edits.maxHr = values('maxHr').length ? Math.max(...values('maxHr')) : null
  if (longest.edits?.name) edits.name = longest.edits.name
  return {
    type_id: longest.typeId, shoe_id: longest.shoeId, sub_type: null,
    rpe: efforts.length === 1 ? efforts[0] : null,
    notes: shown.flatMap(r => (r.notes?.trim() ? [r.notes.trim()] : [])).join('\n\n') || null,
    needs_type: !longest.typeId && shown.some(r => r.needsType),
    edits,
  }
}

type Patch = { id: string } & Partial<RunRow>
// never touched by a merge: who the run is, and the photo (a changed photo's old file is gone, so undo must not bring it back)
const KEEP = new Set(['id', 'healthkit_uuid', 'date', 'started_at', 'source', 'photo', 'updated_at', 'merge', 'merged_into'])
const BOOL = new Set(['needs_type', 'indoor'])   // SQLite gives 1 / 0

/** The writes of a merge, in order. rows: the parts as stored, oldest first; chosen = type and shoe from the preview. */
export function mergeRows(rows: RunRow[], joined: Run, chosen: Pick<RunRow, 'type_id' | 'shoe_id'>): Patch[] {
  const [main, ...rest] = rows, fields = userFields(rows)
  const next = Object.fromEntries(Object.entries({ ...runToRow(joined), ...fields, ...chosen }).filter(([k]) => !KEEP.has(k)))
  if (chosen.type_id) next.needs_type = false
  const before = Object.fromEntries(Object.keys(next).map(k => {
    const v = (main as unknown as Record<string, unknown>)[k] ?? null
    return [k, BOOL.has(k) && v != null ? Boolean(v) : v]
  }))
  const merge: Merge = { parts: rows.map(r => ({ id: r.id, uuid: r.healthkit_uuid ?? r.id, km: rowToRun(r).distanceKm })), before }
  return [...rest.map(r => ({ id: r.id, merged_into: main.id })), { id: main.id, ...next, merge } as Patch]
}

/** The writes of an undo: the run as it was, then the parts show again. */
export const undoRows = (main: RunRow): Patch[] => [
  { id: main.id, ...main.merge!.before, merge: null } as Patch,
  ...main.merge!.parts.slice(1).map(p => ({ id: p.id, merged_into: null })),
]

/** What the user can call a part. */
export const LABELS: { type: Segment['type']; name: string }[] = [
  { type: 'main', name: 'Work' }, { type: 'warmup', name: 'Warm-up' }, { type: 'rest', name: 'Recovery' }, { type: 'cooldown', name: 'Cool-down' },
]
/** type null = no label: "Run 1" again. */
export const labelled = (segs: Segment[], part: number, type: Segment['type'] | null): Segment[] =>
  segs.map(s => (s.part !== part ? s : { ...s, type: type ?? 'main', label: LABELS.find(l => l.type === type)?.name ?? `Run ${part}` }))

/** Fresh segments with the labels the user gave the saved ones. */
export const sameLabels = (fresh: Segment[] | null, saved: Segment[] | null): Segment[] | null =>
  fresh && fresh.map(s => { const old = s.part && saved?.find(x => x.part === s.part); return old ? { ...s, type: old.type, label: old.label } : s })
```

- [ ] **Step 5: Run** `node src/merge/merge.check.ts`, `node src/db/sync.check.ts`, `npx tsc --noEmit`. All pass.

---

### Task 3: The phone's database

**Files:** Modify `src/db/schema.ts`, `src/db/queries.ts`, `src/db/sync.check.ts`.

- [ ] **Step 1: Add to `sync.check.ts`** (before the last `console.log`), then run it: it fails on the first new line.

```ts
// RA-66: merged runs. An import never writes these two, and a part stays out of every list
eq(['merge', 'merged_into'].some(k => k in runToRow(raw)), false, 'merge columns left out of the insert')
eq(src('./queries.ts').includes("'photo', 'merge', 'merged_into', 'edits'"), true, 'merge columns are synced')
eq(src('./queries.ts').includes('merged_into IS NULL'), true, 'loadRuns leaves the parts out')
eq(src('./schema.ts').includes("ADD COLUMN merged_into TEXT; DELETE FROM sync_state WHERE key = 'pulled:runs'"), true, 'runs are pulled again: an older app version may have dropped the two columns')
```

Change the existing line that looks for `"'weather', 'photo', 'edits'"` to `"'weather', 'photo', 'merge', 'merged_into', 'edits'"`.

- [ ] **Step 2: `schema.ts`**, after the run photo line:

```ts
// RA-66: a merged run's parts (JSON text); merged_into = this run is a part and is hidden. Both or neither: one transaction.
if (!hasColumn('runs', 'merged_into')) db.withTransactionSync(() => db.execSync("ALTER TABLE runs ADD COLUMN merge TEXT; ALTER TABLE runs ADD COLUMN merged_into TEXT; DELETE FROM sync_state WHERE key = 'pulled:runs';"))
```

- [ ] **Step 3: `queries.ts`.**
  1. `COLS.runs`: `'weather', 'photo', 'merge', 'merged_into', 'edits', 'updated_at'`.
  2. In `loadRuns()`: `const shown = "FROM runs WHERE merged_into IS NULL AND date >= COALESCE((SELECT runs_from FROM profiles LIMIT 1), '')"`.
  3. Under `getRunRow`:

```ts
/** RA-66: runs that are part of a merged one. Only the import needs them: they are saved already. */
export const hiddenRuns = () =>
  db.getAllSync<{ id: string; started_at: string | null; time_sec: number }>('SELECT id, started_at, time_sec FROM runs WHERE merged_into IS NOT NULL')
```

  4. Split `writeChange` so that several rows can go in one transaction:

```ts
type Change = { id: string } & Record<string, unknown>
export function writeChange(tbl: Table, kind: OpKind, row: Change) {
  db.withTransactionSync(() => write(tbl, kind, row))
}
/** RA-66: all or nothing. */
export function writeChanges(tbl: Table, rows: Change[]) {
  db.withTransactionSync(() => rows.forEach(r => write(tbl, 'update', r)))
}
function write(tbl: Table, kind: OpKind, row: Change) {
  forget(tbl, row.id)
  if (tbl === 'runs' && 'merge' in row) forgetRoute(row.id)
  // … the body of writeChange's transaction, unchanged
}
```

  (Keep the comment that stands above `writeChange`.)
  5. In `applyPulled`, before `upsertLocal(tbl, r)`:

```ts
      if (tbl === 'runs' && canon(r.merge ?? null) !== canon(getRunRow(r.id)?.merge ?? null)) forgetRoute(r.id)   // merged or undone on another phone
```

  with `import { canon } from '../healthkit/late'` (pure, imports only a type).
  6. In the Routes part:

```ts
let routesDropped = 0
/** Changes when a saved route was dropped: useRoute() then reads again. */
export const routeEpoch = () => routesDropped
/** RA-66: merged or undone, so this run's route is another one. readRoutes() makes it again. */
function forgetRoute(runId: string) {
  routesDropped++
  db.runSync('DELETE FROM routes WHERE run_id = ?', [runId])
  forgetPicture(runId)
}
```

- [ ] **Step 4: `src/routes/picture.ts`**, after `forgetPictures`, and import it in `queries.ts`. Names start with the run's id (`RouteMap.tsx`):

```ts
/** One own run got another route (RA-66). */
export function forgetPicture(run: string) {
  try {
    const dir = new Directory(Paths.cache, 'route-maps')
    if (dir.exists) for (const f of dir.list()) if (f.name.startsWith(`${run}-`)) f.delete()
  } catch { /* they go at logout, or when iOS clears the cache */ }
}
```

- [ ] **Step 5: `src/routes/useRoute.ts`:** make the cache follow both counters: `const stamp = () => `${getEpoch()}:${routeEpoch()}``, and use `stamp()` where `getEpoch()` is used for `cacheEpoch`.

- [ ] **Step 6: Run** `node src/db/sync.check.ts` and `npx tsc --noEmit`. Both pass.

---

### Task 4: Import, second read, backfills

**Files:** Modify `src/healthkit/importRuns.ts`.

- [ ] **Step 1: Hidden parts count as saved.** In `run()`, replace `const saved = …` by:

```ts
  const saved = [
    ...useRunStore.getState().runs.map(r => ({ id: r.id, startedAt: r.startedAt, sec: r.timeSec })),
    ...hiddenRuns().map(r => ({ id: r.id, startedAt: r.started_at, sec: r.time_sec })),   // RA-66: parts of merged runs
  ].map(r => {
    const start = r.startedAt ? parseIso(r.startedAt) : null
    return { id: r.id.toLowerCase(), start, end: start == null ? null : start + r.sec * 1000 }
  })
```

- [ ] **Step 2: Split `readWorkout`** so the raw input is available. `readInput(m, w)` = today's body, but it returns `{ w: {…}, hr: toSamples(hr), dist: …, steps: …, stride: … }` instead of calling `mapWorkout`. Then:

```ts
async function readWorkout(m: HK, w: Workout) {
  const x = await readInput(m, w)
  return mapWorkout(x.w, x.hr, x.dist, x.steps, x.stride)
}

async function readWithPlan(m: HK, w: Workout, past: Parameters<typeof historyFor>[0]) {
  return (await readPart(m, w, past)).run
}

async function readPart(m: HK, w: Workout, past: Parameters<typeof historyFor>[0]): Promise<Part> {
  const x = await readInput(m, w)
  const mapped = mapWorkout(x.w, x.hr, x.dist, x.steps, x.stride)
  const [plan, kms] = (w.activities?.length ?? 0) >= 2 ? await Promise.all([getPlan(w.uuid), getStepKm(w.uuid)]) : [null, null]
  return { ...x, run: { ...mapped, segments: applyPlan(withStepKm(mapped.segments, kms), plan, historyFor(past, mapped.startedAt)) } }
}

/** RA-66: these workouts as parts, oldest first. null = Health can't be read, or one isn't on this phone. */
export async function readParts(uuids: string[]): Promise<Part[] | null> {
  try {
    const m = await hk()
    if (!m) return null
    const past = loadRuns().map(rowToRun), out: Part[] = []
    for (const u of uuids) {
      const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [u.toUpperCase()] } })
      if (!w) return null
      out.push(await readPart(m, w, past))
    }
    return out.sort((a, b) => a.w.start.getTime() - b.w.start.getTime())
  } catch (e) { console.warn('[merge] not read', e); return null }
}

/** RA-66, after an undo: read these once more at the next import, in case the Watch had sent more while they were merged. */
export const readAgainLater = (ids: string[]) =>
  setMeta(LATE, JSON.stringify([...lateRuns().filter(x => !ids.includes(x.id)), ...ids.map(id => ({ id, end: Date.now() }))]))
```

- [ ] **Step 3: The second read.** In `readAgain`, replace the start of the loop up to `const patch = …`:

```ts
  const seen = new Set<string>()
  for (const { id } of list) {
    const into = getRunRow(id)?.merged_into   // RA-66: a part → the merged run is read again as a whole
    const row = all.find(r => r.id === (into ?? id))
    if (!row || seen.has(row.id)) continue    // deleted, or done with another part
    seen.add(row.id)
    try {
      let patch: Partial<RunRow> = {}
      if (row.merge) {
        const parts = await readParts(row.merge.parts.map(p => p.uuid))
        if (!parts) throw new Error('merged run not readable')
        const fresh = joinParts(parts)
        patch = latePatch(row, runToRow({ ...fresh, segments: sameLabels(fresh.segments, row.segments) }))
        if (patch.distance_km != null) patch.time_sec = fresh.timeSec
      } else {
        const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [id.toUpperCase()] } })
        if (w) patch = latePatch(row, runToRow(await readWithPlan(m, w, all.map(rowToRun))))
      }
```

and write with `{ id: row.id, ...patch }`.

- [ ] **Step 4: Backfills skip merged runs**, which were read whole: add `&& !r.merge` to the `todo` filter of `backfillPlans`, `backfillStride`, `backfillMiles`, `backfillBests` and `backfillIndoor`.

- [ ] **Step 5: After a merge or an undo:**

```ts
/** RA-66: a merged or undone run needs its route again, here and where someone may see it. */
export function routesAgain() {
  const epoch = getEpoch()
  readRoutes(() => getEpoch() !== epoch).catch(e => console.warn('[routes] failed', e)).then(() => syncNow()).then(() => uploadRoutes())
}
```

- [ ] **Step 6: Tripwires** in `src/db/sync.check.ts`:

```ts
eq(src('../healthkit/importRuns.ts').includes('...hiddenRuns()'), true, 'parts of merged runs are never imported again')
eq(src('../healthkit/importRuns.ts').match(/!r\.merge\b/g)?.length, 5, 'no backfill overwrites a merged run')
```

- [ ] **Step 7: Run** `node src/db/sync.check.ts`, `node src/healthkit/import.check.ts`, `node src/healthkit/late.check.ts`, `npx tsc --noEmit`. All pass.

---

### Task 5: Routes of several workouts

**Files:** Modify `src/routes/readRoutes.ts`, `src/routes/uploadRoutes.ts`, `app/run/[id]/map.tsx`, `app/run/[id]/share.tsx`, `src/db/merge.ts`, `src/db/sync.check.ts`.

- [ ] **Step 1: The ids of a run.** In `src/db/merge.ts`:

```ts
/** The Apple Health workouts a run is made of, oldest first: one, or the parts of a merged run (RA-66). */
export const healthIds = (r: Pick<Run, 'healthkitUuid' | 'merge'>): string[] =>
  r.merge ? r.merge.parts.map(p => p.uuid) : r.healthkitUuid ? [r.healthkitUuid] : []
```

Check in `sync.check.ts`: `eq(healthIds({ healthkitUuid: 'a', merge: null }), ['a'], …)`, `eq(healthIds({ healthkitUuid: 'a', merge: { parts: [{ id: 'a', uuid: 'a', km: 1 }, { id: 'b', uuid: 'b', km: 1 }], before: {} } }), ['a', 'b'], …)`, `eq(healthIds({ healthkitUuid: '' }), [], …)`.

- [ ] **Step 2: `readRoutes.ts`.** `toRoute()` already puts the parts in time order.

```ts
/** null = none of them has a route; undefined = one is not on this phone. */
async function fetchRoute(m: Health, uuids: string[]) {
  const parts = []
  for (const u of uuids) {
    const w = await workout(m, u)
    if (!w) return undefined
    parts.push(...await w.getWorkoutRoutes())
  }
  return toRoute(parts)
}

export async function fineRoute(uuids: string[]): Promise<Timed | null | undefined> {
  try {
    const m = await hk()
    if (!m) return undefined
    const all = [], fixes: Fix[] = []
    let before = 0   // active seconds of the workouts before this one (RA-66)
    for (const u of uuids) {
      const w = await workout(m, u)
      if (!w) return null
      const parts = await w.getWorkoutRoutes()
      const start = w.startDate.getTime(), end = w.endDate.getTime()
      const paused = pauses((w.events ?? []).map(e => ({ type: e.type, start: e.startDate, end: e.endDate })), end)
      const active = (t: number) => (t - start - pausedIn(paused, start, t)) / 1000   // the same active time as the import
      accurate(parts).forEach((l, i, list) => {
        const [x, y] = project(l.latitude, l.longitude), t = l.date.getTime()
        fixes.push({ x, y, sec: before + active(t), gap: i > 0 ? pausedIn(paused, list[i - 1].date.getTime(), t) > 0 : fixes.length > 0 })
      })
      all.push(...parts)
      before += active(end)
    }
    const line = toRoute(all, FINE)
    return line ? { line, fixes, sec: before } : null
  } catch { return undefined }
}
```

In `readRoutes()` `read` takes `string[]`, and both callers pass `healthIds(run)`.

- [ ] **Step 3: Callers.** `uploadRoutes.ts`: `const uuids = new Map(loadRuns().map(rowToRun).map(r => [r.id, healthIds(r)]))`, and `timed && uuid?.length && …`. In `map.tsx` and `share.tsx`:

```ts
  const uuids = run ? healthIds(run).join() : ''   // text, so the effect runs only when they change
  useEffect(() => {
    if (!uuids) return            // share.tsx: { setTimed(null); return }
    let on = true
    fineRoute(uuids.split(',')).then(r => { if (on && r) setTimed(r) })   // share.tsx: if (on) setTimed(r ?? null)
    return () => { on = false }
  }, [uuids])
```

- [ ] **Step 4: Run** `node src/routes/route.check.ts`, `node src/routes/track.check.ts`, `node src/routes/timed.check.ts`, `node src/db/sync.check.ts`, `npx tsc --noEmit`. All pass.

---

### Task 6: Supabase

**Files:** Modify `supabase/schema.sql`, `supabase/tests/{friends,coach,comments,routes,notifications}.sql`. Create `supabase/migrations/2027-01-01-merge-runs.sql`.

- [ ] **Step 1: `schema.sql`.** In `create table public.runs`, after `photo`:

```sql
  merge          jsonb,            -- RA-66: made from several runs: the parts, and this run's own values from before; null = a normal run
  merged_into    uuid,             -- RA-66: part of that run: hidden everywhere, never deleted
```

Add one condition to each of these:
  - view `private.friend_runs`: `and r.merged_into is null`
  - `private.trainee_runs()`: `and r.merged_into is null`
  - `private.sees_run()`, the own-run part: `… where r.user_id = owner_id and r.id = sees_run.run and r.merged_into is null`
  - the function with `'kudos'` and `'comments'` for the bell (around line 728), in both lists:
    `and not exists (select 1 from public.runs r where r.user_id = k.owner and r.id = k.run_id and r.merged_into is not null)` (for comments `c.owner`, `c.run_id`)

After the routes functions:

```sql
-- RA-66: a run that was merged or undone has another route: the phone sends it again (routes_missing).
create function private.merged_route() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_routes(new.user_id);
  delete from public.routes x where x.user_id = new.user_id and x.run_id = new.id;
  return null;
end $$;
create trigger merged_route after update on public.runs for each row
  when (old.merge is distinct from new.merge or old.merged_into is distinct from new.merged_into)
  execute function private.merged_route();
```

The daily review needs no change: it counts trainees, not runs.

- [ ] **Step 2: The migration:** header `-- RA-66: merged runs. Run once, BEFORE the eas update.`, then `alter table public.runs add column merge jsonb, add column merged_into uuid;`, then the changed view and functions copied whole from `schema.sql` with `create or replace`, then the trigger. Grants of replaced functions stay.

- [ ] **Step 3: Tests.** In each of the five files, before the final `rollback`, add a block that makes a second run `rh` of the same owner with a kudo and a comment (both `seen = false`), runs `update public.runs set merged_into = r1 where id = rh`, and asserts as each person:
  - `friends.sql`: `public.friend_run(owner, rh) is null`, and `rh` isn't in `friend_feed()`.
  - `coach.sql`: `rh` isn't among the runs of `trainee_data()`.
  - `comments.sql`: `run_comments(owner, rh)` is null for the friend, the coach and the owner; `add_comment(...)` returns `'gone'`; the bell's `comments` and `kudos` don't hold `rh`. After `merged_into = null` all of them are back.
  - `routes.sql`: with a saved route for `r1`, `update public.runs set merge = '{"parts": [], "before": {}}' where id = r1` removes it and `routes_missing()` asks for `r1` again, never for `rh`.
  - `notifications.sql`: merging adds no row to the messages waiting to be sent.

  Use each file's own helper (`as_user`) and its existing people.

- [ ] **Step 4:** Ask Bar for the OK, then run the migration through the Supabase connector (`apply_migration`) and all eight test files (`execute_sql`; each rolls back). Each ends without an error.

---

### Task 7: Saving, undo, labels, reminders

**Files:** Create `src/merge/actions.ts`. Modify `src/notify/remind.ts`.

- [ ] **Step 1: `remind.ts`**, after `remindLater`:

```ts
/** RA-66: what was waiting for a part is now asked for the merged run, once. */
export function moveReminders(parts: string[], main: string) {
  const list = waiting(), mine = list.filter(x => parts.includes(x.id))
  if (mine.length) setMeta(WAITING, JSON.stringify([...list.filter(x => !parts.includes(x.id)), { id: main, at: Math.max(...mine.map(x => x.at)) }]))
}
```

- [ ] **Step 2: `src/merge/actions.ts`:**

```ts
// RA-66: everything that reads or writes a merge. The rules: merge.ts; the numbers: ../healthkit/joinParts.ts.
import { create } from 'zustand'
import { useNews } from '../achievements/useAchievements'
import type { RunRow } from '../db/merge'
import { getRunRow, writeChange, writeChanges } from '../db/queries'
import { syncNow } from '../db/sync'
import { readAgainLater, readParts, routesAgain } from '../healthkit/importRuns'
import { breakSec, joinParts } from '../healthkit/joinParts'
import { moveReminders } from '../notify/remind'
import { checkShoeAlerts } from '../shoes/alerts'
import { useRunStore } from '../store/useRunStore'
import type { Run, Segment } from '../types'
import { FAR, labelled, mergeRows, tooLong, undoRows, UNREAD } from './merge'

/** What the preview shows. Not saved. */
export interface Draft { rows: RunRow[]; run: Run; breakSec: number }
export const useDraft = create<{ draft: Draft | null }>(() => ({ draft: null }))

/** Reads the parts and fills the draft. Returns why not, or null. */
export async function prepare(ids: string[]): Promise<string | null> {
  const rows = ids.map(getRunRow).filter((r): r is RunRow => r != null)
  const parts = rows.length === ids.length ? await readParts(rows.map(r => r.healthkit_uuid ?? '')) : null
  if (!parts) return UNREAD
  const breaks = parts.slice(1).map((p, i) => breakSec(parts[i], p))
  if (tooLong(breaks)) return FAR
  const ordered = parts.map(p => rows.find(r => r.healthkit_uuid?.toLowerCase() === p.run.healthkitUuid)!)
  useDraft.setState({ draft: { rows: ordered, run: joinParts(parts), breakSec: breaks.reduce((a, b) => a + Math.max(0, b), 0) } })
  return null
}

function saved(again: boolean) {
  useRunStore.getState().load()
  syncNow()
  routesAgain()
  checkShoeAlerts()
  if (again) useNews.getState().check()
}

/** The id of the merged run, or null when a part changed or went away while the preview was open. */
export function saveMerge(d: Draft, run: Run, chosen: Pick<RunRow, 'type_id' | 'shoe_id'>): string | null {
  const rows = d.rows.map(r => getRunRow(r.id))
  if (rows.some(r => !r || r.merge || r.merged_into)) return null
  const now = rows as RunRow[]
  writeChanges('runs', mergeRows(now, run, chosen))
  moveReminders(now.map(r => r.id), now[0].id)
  saved(true)
  return now[0].id
}

export function undoMerge(id: string) {
  const row = getRunRow(id)
  if (!row?.merge) return
  const ops = undoRows(row)
  writeChanges('runs', ops)
  readAgainLater(ops.map(o => o.id))
  saved(false)
}

/** What a part is called (null = "Run 1" again). */
export function setLabel(id: string, part: number, type: Segment['type'] | null) {
  const row = getRunRow(id)
  if (!row?.merge || !row.segments) return
  writeChange('runs', 'update', { id, segments: labelled(row.segments, part, type) })
  useRunStore.getState().load()
  syncNow()
}
```

- [ ] **Step 3: Run** `npx tsc --noEmit` and `node src/notify/notify.check.ts`. Both pass.

---

### Task 8: Screens

**Files:** Modify `src/components/SegmentsTable.tsx`, `app/(tabs)/runs/index.tsx`, `app/run/[id].tsx`, `app/run/[id]/segments.tsx`, `app/_layout.tsx`. Create `app/merge.tsx`.

- [ ] **Step 1: `SegmentsTable.tsx`.** New prop `onLabel?: (seg: Segment) => void`; the name cell of a row with `seg.part && onLabel` becomes tappable. Export the menu, so three screens share it:

```tsx
/** RA-66: what a whole run inside a merged one is called. */
export function askLabel(seg: Segment, onPick: (type: Segment['type'] | null) => void) {
  const names = [`Run ${seg.part}`, ...LABELS.map(l => l.name)]
  pick(`Run ${seg.part}`, names.map(n => (n === seg.label ? `✓ ${n}` : n)), i => onPick(i === 0 ? null : LABELS[i - 1].type))
}

export function PartName({ seg, children, onLabel }: { seg: Segment; children: ReactNode; onLabel?: (seg: Segment) => void }) {
  if (!seg.part || !onLabel) return <>{children}</>
  return (
    <TouchableOpacity style={sg.nameRow} hitSlop={10} onPress={() => onLabel(seg)} accessibilityRole="button" accessibilityLabel={`${seg.label}, change what this run is`}>
      {children}
      <Icon name="chevron.up.chevron.down" size={11} color={palette.runningStrong} />
    </TouchableOpacity>
  )
}
```

Wrap dot + `StepLabel` in `<PartName seg={seg} onLabel={onLabel}>`. If `Icon` doesn't know `chevron.up.chevron.down`, add it to its list.

- [ ] **Step 2: `segments.tsx`:** read `readOnly` from `useRunSource()`, wrap the pinned dot + `StepLabel` in `PartName` with `onLabel={readOnly ? undefined : seg => askLabel(seg, t => setLabel(run.id, seg.part!, t))}`.

- [ ] **Step 3: `app/merge.tsx`** and in `app/_layout.tsx` next to the run pages `<Stack.Screen name="merge" options={{ ...solidHeader, presentation: 'fullScreenModal', title: 'Merge runs' }} />`:

```tsx
// RA-66: what the merged run will look like. Nothing is saved before Merge.
import { useEffect, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { pick, pickRunType } from '../src/components/RunPickerList'
import { askLabel, SegmentsTable } from '../src/components/SegmentsTable'
import { SplitsTable } from '../src/components/SplitsTable'
import { Group, Row, Section } from '../src/components/ui'
import { rowToRun } from '../src/db/merge'
import { saveMerge, useDraft } from '../src/merge/actions'
import { labelled, userFields } from '../src/merge/merge'
import { activeShoes, useShoeStore } from '../src/store/useShoeStore'
import { useTypeMap } from '../src/store/useRunTypeStore'
import { useUnits } from '../src/store/useProfileStore'
import { displayName } from '../src/shoes/shoes'
import { fmtDistance, fmtMMSS, fmtPace } from '../src/utils/format'
import { font, palette, runTypeColor, shape } from '../src/utils/tokens'

export default function MergePreview() {
  const router = useRouter(), { dist } = useUnits(), typeMap = useTypeMap(), shoes = useShoeStore(s => s.shoes)
  const [draft] = useState(() => useDraft.getState().draft)
  const own = draft && userFields(draft.rows)
  const [typeId, setType] = useState(own?.type_id ?? null), [shoeId, setShoe] = useState(own?.shoe_id ?? null)
  const [segments, setSegments] = useState(draft?.run.segments ?? null)
  useEffect(() => () => useDraft.setState({ draft: null }), [])
  if (!draft || !own) return <View style={shape.screen} />

  const run = { ...draft.run, segments }
  const shown = rowToRun({ ...draft.rows[0], distance_km: run.distanceKm, time_sec: run.timeSec, avg_hr: run.avgHr, edits: own.edits })   // with corrected values
  const color = typeId && typeMap[typeId] ? runTypeColor(typeMap[typeId].hue) : palette.inkQuaternary
  const shoe = shoes.find(s => s.id === shoeId)
  const save = () => {
    const id = saveMerge(draft, run, { type_id: typeId, shoe_id: shoeId })
    if (!id) return Alert.alert("Couldn't merge these runs", 'One of them was changed meanwhile. Nothing was merged.')
    router.back()
    router.push(`/run/${id}`)
  }
  const askShoe = () => {
    const list = activeShoes(shoes)
    pick('Shoe', ['No shoe', ...list.map(x => (x.id === shoeId ? `✓ ${displayName(x, shoes)}` : displayName(x, shoes)))], i => setShoe(i === 0 ? null : list[i - 1].id))
  }

  return (
    <>
      <Stack.Screen options={{ title: `Merge ${draft.rows.length} runs` }} />
      <Stack.Toolbar placement="left"><Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button></Stack.Toolbar>
      <Stack.Toolbar placement="right"><Stack.Toolbar.Button variant="done" onPress={save}>Merge</Stack.Toolbar.Button></Stack.Toolbar>
      <ScrollView style={shape.screen} contentContainerStyle={[shape.content, { paddingTop: 12 }]}>
        <View style={shape.card}>
          <Text style={font.hero}>{fmtDistance(shown.distanceKm, dist)}</Text>
          <View style={s.stats}>
            {[['Time', fmtMMSS(shown.timeSec)], ['Avg pace', fmtPace(shown.timeSec / shown.distanceKm, dist)], ['Avg HR', shown.avgHr != null ? `${shown.avgHr} bpm` : '—']].map(([k, v]) => (
              <View key={k} style={s.stat}>
                <Text style={font.caption}>{k}</Text>
                <Text style={font.stat} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{v}</Text>
              </View>
            ))}
          </View>
        </View>
        <Group>
          <Row label="Type" value={typeId ? typeMap[typeId]?.name ?? 'Unclassified' : 'Unclassified'} chevron onPress={() => pickRunType('Run type', typeId, setType)} />
          <Row label="Shoe" value={shoe ? displayName(shoe, shoes) : 'No shoe'} chevron onPress={askShoe} />
          <Row label="Breaks" value={`${fmtMMSS(draft.breakSec)}, not counted`} />
        </Group>
        <Section title="Structure" />
        <SegmentsTable run={run} typeColor={color} unit={dist} onLabel={seg => askLabel(seg, t => setSegments(x => x && labelled(x, seg.part!, t)))} />
        {run.splits.length > 0 && <><Section title="Splits" /><SplitsTable run={run} unit={dist} /></>}
        <Text style={font.caption}>Apple Health stays as it is. You can undo this later.</Text>
      </ScrollView>
    </>
  )
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', marginTop: 16, gap: 8 },
  stat:  { flex: 1, gap: 4 },
})
```

- [ ] **Step 4: Runs tab.** In `app/(tabs)/runs/index.tsx`:

```tsx
  const races = useMine()
  const [reading, setReading] = useState(false)   // RA-66: Apple Health is being read
  const why = mode === 'bulk' ? problem(chosen, runs, id => races.find(m => m.row.run_id === id)?.name ?? null) : null
  const merge = async () => {
    if (why) return Alert.alert("Can't merge", why)
    setReading(true)
    const failed = await prepare(chosen)
    setReading(false)
    if (failed) return Alert.alert("Can't merge", failed)
    exitSelection()
    router.push('/merge')
  }
```

and before the "Set type" button, still tappable while grey, so it can say why:

```tsx
                  <TouchableOpacity style={[buttons.link, (!!why || reading) && { opacity: 0.4 }]} hitSlop={8} disabled={reading} onPress={merge}
                    accessibilityRole="button" accessibilityLabel="Merge runs" accessibilityHint={why ?? undefined}>
                    <Text style={s.barLink}>{reading ? 'Reading…' : 'Merge'}</Text>
                  </TouchableOpacity>
```

The bar is full on a 375 pt phone: the ✕ goes (the bar at the top already has Done), and "Select all" / "Deselect all" become "All" / "None" with the full words as accessibility label.

- [ ] **Step 5: Run screen**, `app/run/[id].tsx`:
  1. `const run = runs.find(r => r.id === id) ?? runs.find(r => r.merge?.parts.some(p => p.id === id))   // RA-66: an old link to a part`. Use `run.id`, not `id`, for badges: `achievements.byRun[run?.id ?? '']`.
  2. `SegmentsSection`: pass `onLabel={readOnly ? undefined : seg => askLabel(seg, t => setLabel(run.id, seg.part!, t))}` to the table, `readOnly` from `useRunSource()`.
  3. After `FeelCard`:

```tsx
        {run.merge && !readOnly && (
          <Group>
            <Row label="Merged from" value={run.merge.parts.map(p => fmtDistance(p.km, units.dist)).join(' + ')} />
            <Row label="Undo merge" onPress={() => Alert.alert('Undo merge?', `The ${run.merge!.parts.length} runs come back as they were. Type, shoe, effort and notes you changed on the merged run are lost.`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Undo merge', style: 'destructive', onPress: () => { router.dismissTo('/runs'); undoMerge(run.id) } },
            ])} />
          </Group>
        )}
```

- [ ] **Step 6: Run** `npx tsc --noEmit`, every `*.check.ts`, and the bundle:

```bash
for f in $(git ls-files -co --exclude-standard 'src/**/*.check.ts'); do node "$f" || echo "FAILED $f"; done
npx expo export --platform ios --output-dir "$TEMP/merge-bundle"
```

No `FAILED`, and the bundle is written.

---

### Task 9: Review, docs, publish

- [ ] **Step 1: Review** by a fresh reader (`superpowers:requesting-code-review`), with these questions: can a merge or undo lose or double a run (offline, two phones, killed app, rejected upload)? Does anything still read a hidden part? Can a backfill or second read overwrite a merged run? Does a friend or coach see more than before?
- [ ] **Step 2: Docs.** `architecture.md`: new section "Merged runs" (columns, `joinParts`, hidden parts, routes, undo, limits). `CLAUDE.md`: one bullet under Stack, and under Data Rules that `merged_into` rows are hidden and only `src/merge/actions.ts` writes a merge. `FRONTEND_SPEC.md`: preview, labels, the two rows. `docs/HANDOFF.md`: state, setup, phone list from the spec.
- [ ] **Step 3: Commits**, after Bar's OK on files and messages:
  1. `docs: merge runs, plan (RA-66)`
  2. `feat: merged runs and hidden parts in the database (RA-66)`: `supabase/`
  3. `feat: join several workouts into one run (RA-66)`: Tasks 1 to 5 and 7
  4. `feat: merge preview, labels and undo (RA-66)`: Task 8
  5. `docs: merged runs in the architecture, UI spec, guide and handoff (RA-66)`
- [ ] **Step 4: Publish**, migration first, on Bar's word: `eas update --branch preview --environment preview`.
- [ ] **Step 5: Real data.** Bar merges the three runs of 28 December: 8.56 km, 58:08, and the km times against Apple Fitness. Then the phone list of the spec.
