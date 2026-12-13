// Pure (RA-40): a Watch workout's WorkoutKit plan → real step kinds, goals and efforts on the run's segments.
// No React Native imports: `node src/healthkit/plan.check.ts` runs it. The plan itself comes from
// modules/workout-plan (getPlan in native.ts).
import { amount } from '../subtypes/subtypes.ts'
import { parseIso } from './mapWorkout.ts'
import { DIST_MIN, DIST_TOL, TIME_TOL } from '../utils/step.ts'
import type { Effort, PlanUnit, Segment } from '../types/index.ts'

export type Goal = { km: number; value?: number; unit?: string } | { sec: number } | { open: true }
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

const UNITS: readonly string[] = ['m', 'km', 'mi', 'yd', 'ft']  // RA-6: the unit the plan shows (old module builds send none)
const LEVEL_GAP = 20    // s/km: sorted work paces jumping by this much or more start a new effort group
const STEADY_MAX = 65   // s/km: with two groups, the slower is steady when within this of fast, else easy (Bar 2026-11-29)
const WINDOW_DAYS = 56  // history: work steps of plan runs in the 8 weeks before the run
const MIN_HISTORY = 10  // fewer history steps (or fewer than 3 groups) → the run's own paces decide
const FLOAT = 120       // s/km: a recovery whose PLANNED pace is less than this slower than the fast steps is an easy
                        // rep (float). Run pace isn't used: a jog sits right on this line, so one workout would flip
                        // between "/ 90 s" and "90 s E" from run to run and split in the filter (RA-42 key)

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
  'km' in g ? Math.abs(s.distanceKm - g.km) <= Math.max(g.km * DIST_TOL, DIST_MIN)
  : 'sec' in g ? Math.abs(s.timeSec - g.sec) <= TIME_TOL
  : true
const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
// a saved step reached its planned goal (same tolerances as hits())
const reached = (s: Segment) => hits(s.goal!.km != null ? { km: s.goal!.km } : { sec: s.goal!.sec ?? 0 }, s)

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

/** Work-step paces (s/km) of plan runs that started in the WINDOW_DAYS before `startedAt` (the run itself excluded).
 *  Only steps that reached their goal: a rep cut short (the run's last step, the one allowed miss) isn't a real pace.
 *  Only runs with 2+ work steps: a tempo / Z2 run done as a Watch workout isn't a workout pace.
 *  ponytail: scans every run per call (O(n²) on a first import); index by date if imports get slow. */
export function historyFor(runs: { startedAt: string | null; segments: Segment[] | null }[], startedAt: string | null): number[] {
  if (!startedAt) return []
  const end = parseIso(startedAt), start = end - WINDOW_DAYS * 86400e3
  return runs.flatMap(r => {
    const t = r.startedAt ? parseIso(r.startedAt) : NaN
    const work = (r.segments ?? []).filter(s => s.goal?.kind === 'work')
    return t >= start && t < end && work.length >= 2
      ? work.filter(s => s.distanceKm > 0 && reached(s)).map(s => s.timeSec / s.distanceKm)
      : []
  })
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
  const own = refs ? [] : namedGroups(work)
  const level = (p: number): Effort => refs
    ? refs.reduce((b, r) => (Math.abs(r.pace - p) < Math.abs(b.pace - p) ? r : b)).effort
    : own.find(g => g.members.includes(p))!.effort
  const fast = work.filter(p => level(p) === 'fast')
  const fastPace = fast.length ? median(fast) : null  // no fast step → no float: a recovery beside steady work is rest
  const single = steps.filter(p => p.kind === 'work').length === 1
  const out = new Map<string, Effort>()
  for (const [k, x] of pos) out.set(k, x.kind === 'work'
    ? (single ? 'steady' : x.pace == null ? 'fast' : level(x.pace))
    : x.pace != null && fastPace != null && x.pace - fastPace < FLOAT ? 'easy' : 'rest')
  return out
}

function toSegment(s: Segment, p: Planned, effort: Effort): Segment {
  if (p.kind === 'warmup' || p.kind === 'cooldown')
    return { ...s, type: p.kind, label: p.kind === 'warmup' ? 'Warm-up' : 'Cool-down' }
  const type: Segment['type'] = effort === 'rest' ? 'rest' : effort === 'steady' ? 'main' : 'rep'
  // the plan's step kind, then the planned amount: "Work · 800 m", "Recovery · 90 s" (open goal: just the kind)
  const kind = p.kind === 'work' ? 'Work' : 'Recovery'
  if ('open' in p.goal) return { ...s, type, label: kind, goal: undefined }  // a backfill re-run drops an older goal
  // subProblem() allows km to 2 decimals and whole seconds only
  const amt = 'km' in p.goal ? { km: Math.round(p.goal.km * 100) / 100 } : { sec: Math.round(p.goal.sec) }
  const pace = p.paceSec && effort !== 'rest' ? { paceSec: Math.round(p.paceSec) } : {}
  // RA-6: keep the plan's own figure + unit ("1 mi", "800 m") so the name doesn't turn into "1.61 km"
  const planned = 'km' in p.goal && p.goal.value != null && UNITS.includes(p.goal.unit ?? '')
    ? { planned: { value: Math.round(p.goal.value * 100) / 100, unit: p.goal.unit as PlanUnit } } : {}
  return { ...s, type, label: `${kind} · ${amount({ ...amt, ...planned, effort })}`,
    goal: { ...amt, ...planned, ...pace, effort, kind: p.kind === 'work' ? 'work' : 'recovery', block: p.block! } }
}

/** Lay the plan over the recorded steps. Doesn't fit (more steps than planned, or 2+ finished steps
 *  missing their goal; the last recorded step is never checked) → the same array back, so RA-42 guesses.
 *  history = historyFor(runs, this run's startedAt): the work-step paces its efforts are judged against. */
export function applyPlan(segs: Segment[] | null, plan: Plan | null, history: number[] = []): Segment[] | null {
  if (!segs || !plan) return segs
  // "Open" = time after the last step (stepSegments); it isn't a plan step
  const tail = segs.length > 0 && segs[segs.length - 1].label === 'Open' ? 1 : 0
  const rec = segs.slice(0, segs.length - tail)
  const steps = unroll(plan)
  if (rec.length === 0 || rec.length > steps.length) return segs
  // an "Open" tail means the Watch finished every plan step: a shorter recording is a different plan
  if (tail && rec.length !== steps.length) return segs
  let misses = 0
  for (let i = 0; i < rec.length - 1; i++) if (!hits(steps[i].goal, rec[i])) misses++
  if (misses > 1) return segs
  const eff = efforts(rec, steps, history)
  return [...rec.map((s, i) => toSegment(s, steps[i], eff.get(steps[i].pos ?? '') ?? 'rest')), ...segs.slice(rec.length)]
}
