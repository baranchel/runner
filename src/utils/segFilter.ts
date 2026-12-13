// RA-47: filter a run's segments by step kind, and Work steps by planned amount / effort. Display only.
// Pure — `node src/utils/segFilter.check.ts` imports it.
import type { Effort, Segment, SubType } from '../types/index.ts'
import { amount } from '../subtypes/subtypes.ts'
import { shownStep } from './step.ts'
import type { DistUnit } from './units.ts'

export type Kind = 'work' | 'recovery' | 'warmup' | 'cooldown'
export const KINDS: Kind[] = ['work', 'recovery', 'warmup', 'cooldown']
export const KIND_LABEL: Record<Kind, string> = { work: 'Work', recovery: 'Recovery', warmup: 'Warm-up', cooldown: 'Cool-down' }
export interface SegFilter { kind: Kind | null; amount: string | null; effort: Effort | null }
export const NO_FILTER: SegFilter = { kind: null, amount: null, effort: null }

// The plan's purpose wins: a recovery with a float pace is stored as type 'main' (plan.ts)
export const kindOf = (s: Segment): Kind =>
  s.type === 'warmup' || s.type === 'cooldown' ? s.type
  : s.goal?.kind ? s.goal.kind
  : s.type === 'rest' ? 'recovery' : 'work'

// the pill text; a step the Watch plan set in metres keeps "800 m" in mi mode (goal.planned), others follow the user's unit
const amountOf = (s: Segment, u: DistUnit) => (s.goal && (s.goal.km != null || s.goal.sec != null) ? amount({ ...s.goal }, u) : null)
const distinct = <T,>(xs: (T | null)[]) => [...new Set(xs.filter((x): x is T => x != null))]
const twoPlus = <T,>(xs: T[]) => (xs.length >= 2 ? xs : [])

/** Effort per segment, only from the sub-type the user saved (Bar: the app's own Fast / Steady guess doesn't count).
 *  Its non-rest steps, reps expanded, pair with the Work segments in order; counts differ → none. */
export function userEfforts(segs: Segment[], saved: SubType | null): (Effort | null)[] {
  const none = segs.map(() => null)
  const planned = (saved?.blocks ?? []).flatMap(b => Array.from({ length: b.reps }, () => b.steps).flat()).filter(s => s.effort !== 'rest')
  const workIdx = segs.flatMap((s, i) => (kindOf(s) === 'work' ? [i] : []))
  if (planned.length === 0 || planned.length !== workIdx.length) return none
  const out: (Effort | null)[] = none
  workIdx.forEach((i, j) => { out[i] = planned[j].effort })
  return out
}

/** Kind pills to offer, fixed order; none when the run has only one kind. */
export const kindsIn = (segs: Segment[]): Kind[] => twoPlus(KINDS.filter(k => segs.some(s => kindOf(s) === k)))

/** Work sub-filter pills: planned amounts (first-seen order) and efforts; a group needs 2+ values. */
export function workOptions(segs: Segment[], efforts: (Effort | null)[], u: DistUnit = 'km'): { amounts: string[]; efforts: Effort[] } {
  const isWork = (i: number) => kindOf(segs[i]) === 'work'
  const used: Effort[] = distinct(efforts.filter((_, i) => isWork(i)))
  return {
    amounts: twoPlus(distinct(segs.filter((_, i) => isWork(i)).map(s => amountOf(s, u)))),
    efforts: twoPlus((['fast', 'steady', 'easy'] as Effort[]).filter(e => used.includes(e))),
  }
}

/** The steps the filter keeps, each with its original 1-based number. */
export const applyFilter = (segs: Segment[], f: SegFilter, efforts: (Effort | null)[], u: DistUnit = 'km'): { seg: Segment; n: number }[] =>
  segs.map((seg, i) => ({ seg, n: i + 1, e: efforts[i] })).filter(({ seg, e }) =>
    (f.kind == null || kindOf(seg) === f.kind)
    && (f.amount == null || amountOf(seg, u) === f.amount)
    && (f.effort == null || e === f.effort)).map(({ seg, n }) => ({ seg, n }))

/** Totals of shown steps: distance + time summed, pace from them, HR weighted by time. */
export function totals(segs: Segment[]): { km: number; sec: number; pace: number; avgHr: number | null } {
  let km = 0, sec = 0, hrSec = 0, hrSum = 0
  for (const s of segs) {
    const x = shownStep(s)
    km += x.km; sec += x.sec
    if (s.avgHr != null) { hrSum += s.avgHr * x.sec; hrSec += x.sec }
  }
  return { km, sec, pace: km > 0 ? sec / km : 0, avgHr: hrSec > 0 ? Math.round(hrSum / hrSec) : null }
}
