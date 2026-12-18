// What a Watch plan step shows, as the Fitness app does: a step that reached its planned goal shows the goal
// (200 m, 2:30), not HealthKit's stored figure (209 m, 2:29 — distance chunks run past the step's end).
// Display only: stored segments stay as imported. Pure — `node src/utils/step.check.ts` imports it.
import type { Segment } from '../types/index.ts'
import { amount, amountWords } from '../subtypes/subtypes.ts'   // import cycle with subtypes.ts (it imports shownPace): fine, both only call at runtime
import type { DistUnit } from './units.ts'

export const TIME_TOL = 5      // s: a time goal counts as reached within ±5 s
export const DIST_TOL = 0.1    // a distance goal within ±10 % (step distance = the Watch's own, withStepKm; sample-based
                               // distance smears across steps and mostly fails this, so those runs stay guessed)
export const DIST_MIN = 0.025  // km: or ±25 m. Short sprints overshoot by 10–20 m (still moving when the step ends)

/** The step reached its planned distance or time (tolerances above). */
export const hitsGoal = (g: { km?: number; sec?: number }, s: Pick<Segment, 'distanceKm' | 'timeSec'>): boolean =>
  g.km != null ? Math.abs(s.distanceKm - g.km) <= Math.max(g.km * DIST_TOL, DIST_MIN)
  : g.sec != null ? Math.abs(s.timeSec - g.sec) <= TIME_TOL
  : false

/** Distance + time to show for a step: the goal for a reached distance / time goal, else what was recorded. */
export function shownStep(s: Segment): { km: number; sec: number } {
  const g = s.goal
  if (g && hitsGoal(g, s)) return g.km != null ? { km: g.km, sec: s.timeSec } : { km: s.distanceKm, sec: g.sec! }
  return { km: s.distanceKm, sec: s.timeSec }
}

/** Pace (s/km) of shownStep; 0 when there's no distance. */
export const shownPace = (s: Segment): number => {
  const x = shownStep(s)
  return x.km > 0 ? x.sec / x.km : 0
}

/** RA-6: step names keep the plan's unit; figures use the user's. Warm-up, "Recovery · 90 s", Step N... stay as stored. */
export function stepName(s: Segment, u: DistUnit = 'km'): string {
  const g = s.goal
  const i = s.label.indexOf(' · ')
  if (!g || g.km == null || i < 0) return s.label
  return `${s.label.slice(0, i)} · ${amount({ km: g.km, effort: g.effort, planned: g.planned }, u)}`
}

/** stepName on two lines for the Structure tables: "Work · 800 m" → Work / 800 meters; amount null = one line.
 *  The amount comes from the goal, with the unit as a word, whatever the stored label looks like. */
export function stepLines(s: Segment, u: DistUnit = 'km'): { name: string; amount: string | null } {
  const full = stepName(s, u)
  const i = full.indexOf(' · ')
  if (i < 0) return { name: full, amount: null }
  return { name: full.slice(0, i), amount: s.goal && (s.goal.km != null || s.goal.sec != null) ? amountWords(s.goal, u) : full.slice(i + 3) }
}
