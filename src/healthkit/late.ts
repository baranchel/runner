// RA-59: a run now loads right after it ends, but the Watch can send heart rate and distance later. Such a run is read again. Pure. Check: node src/healthkit/late.check.ts
import type { RunRow } from '../db/merge.ts'

const HOUR = 3_600_000
/** A phone app often saves its copy of a run before the Watch does, and the Watch's copy must win (dedupe.ts): the next wake or opening sees both.
 *  hasWatch: their last runs have heart rate, so a Watch copy is likely. */
export const waitsForWatch = (todo: readonly { isWatch: boolean; end: number }[], hasWatch: boolean, now: number) =>
  hasWatch && todo.some(c => !c.isWatch && isLate(c.end, now))

export interface Late { id: string; end: number }
/** Read less than an hour after the run ended: maybe not complete yet. */
export const isLate = (end: number, now: number) => now - end < HOUR

/** Postgres jsonb reorders object keys: compare with sorted keys, or every pulled run looks changed. */
export const canon = (v: unknown) => JSON.stringify(v, (_, x) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x)

// What mapWorkout() makes from samples. The rest comes with the workout itself; the user's own fields must never be here.
const FROM_SAMPLES = ['distance_km', 'avg_hr', 'max_hr', 'min_hr', 'cadence', 'stride_m', 'splits', 'splits_mi', 'bests', 'segments', 'hr_hist', 'hr_curve'] as const

/** What a second read changes: only values from samples, and never less than what is saved. */
export function latePatch(saved: RunRow, fresh: RunRow): Partial<RunRow> {
  return Object.fromEntries(FROM_SAMPLES.flatMap(c => {
    const now = fresh[c], old = saved[c]
    const less = now == null || (now === 0 && old != null) || (Array.isArray(now) && Array.isArray(old) && now.length < old.length)
    const lostPlan = c === 'segments' && saved.segments?.some(s => s.goal) && !fresh.segments?.some(s => s.goal)  // WorkoutKit didn't answer this time
    return less || lostPlan || canon(now) === canon(old) ? [] : [[c, now]]
  }))
}
