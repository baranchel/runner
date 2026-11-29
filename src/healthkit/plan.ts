// Pure (RA-40): a Watch workout's WorkoutKit plan → real step kinds, goals and efforts on the run's segments.
// No React Native imports: `node src/healthkit/plan.check.ts` runs it. The plan itself comes from
// modules/workout-plan (getPlan in native.ts).
import { amount } from '../subtypes/subtypes.ts'
import type { Effort, Segment } from '../types/index.ts'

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
const DIST_TOL = 0.1    // a distance goal within ±10 % (step distance = the Watch's own, withStepKm; sample-based
                        // distance smears across steps and mostly fails this, so those runs stay guessed)
const DIST_MIN = 0.025  // km: or ±25 m. Short sprints overshoot by 10–20 m (still moving when the step ends)
const STEP_GAP = 30     // s/km: work paces further apart than this are fast vs easy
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

/** Effort per block step position: the plan's target pace, else (work steps only) the median pace actually run there. */
function efforts(rec: Segment[], steps: Planned[]): Map<string, Effort> {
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

function toSegment(s: Segment, p: Planned, effort: Effort): Segment {
  if (p.kind === 'warmup' || p.kind === 'cooldown')
    return { ...s, type: p.kind, label: p.kind === 'warmup' ? 'Warm-up' : 'Cool-down' }
  const type: Segment['type'] = effort === 'rest' ? 'rest' : effort === 'steady' ? 'main' : 'rep'
  // the plan's step kind, then the planned amount: "Work · 800 m", "Recovery · 90 s" (open goal: just the kind)
  const kind = p.kind === 'work' ? 'Work' : 'Recovery'
  if ('open' in p.goal) return { ...s, type, label: kind }
  // subProblem() allows km to 2 decimals and whole seconds only
  const amt = 'km' in p.goal ? { km: Math.round(p.goal.km * 100) / 100 } : { sec: Math.round(p.goal.sec) }
  const pace = p.paceSec && effort !== 'rest' ? { paceSec: Math.round(p.paceSec) } : {}
  return { ...s, type, label: `${kind} · ${amount({ ...amt, effort })}`, goal: { ...amt, ...pace, effort, block: p.block! } }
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
  // an "Open" tail means the Watch finished every plan step: a shorter recording is a different plan
  if (tail && rec.length !== steps.length) return segs
  let misses = 0
  for (let i = 0; i < rec.length - 1; i++) if (!hits(steps[i].goal, rec[i])) misses++
  if (misses > 1) return segs
  const eff = efforts(rec, steps)
  return [...rec.map((s, i) => toSegment(s, steps[i], eff.get(steps[i].pos ?? '') ?? 'rest')), ...segs.slice(rec.length)]
}
