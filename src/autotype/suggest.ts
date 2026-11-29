// RA-15 auto run type: suggest a type for a new run. Pure — `node src/autotype/suggest.check.ts` imports it.
// Order: learned from the user's typed runs → Watch plan shape → run vs the user's history → null (no guess).
// Nothing is stored; the New run card recomputes it. Spec: docs/superpowers/specs/2026-11-29-auto-type-design.md
import type { Run, RunType, Segment } from '../types/index.ts'
import { median } from '../facts/facts.ts'
import { addDays } from '../insights/summary.ts'

// Starting values — tune on device.
const MIN_SIMILAR = 3          // typed runs needed before the learned step answers
const SIMILAR_KM = 0.25        // ±25 % distance
const SIMILAR_PACE = 20        // ±20 s/km
const HILL_M_PER_KM = 10       // climbing that makes short reps Hills
const SHORT_SEC = 120, SHORT_KM = 0.5
const HISTORY_DAYS = 56, MIN_HISTORY = 3
const LONG_X = 1.5
const RACE_KM = [5, 10, 21.0975, 42.195], RACE_TOL = 0.02, RACE_FASTER = 15
const EASY_FASTER = 10, EASY_HR = 5
const TEMPO_FASTER = 15     // a steady plan's work this much faster than usual (s/km) = Tempo

export type Shape = 'interval' | 'mixed' | 'steady' | 'none'
export interface Suggestion { typeId: string; reason: string }

const workSteps = (r: Run) => (r.segments ?? []).filter(s => s.goal?.kind === 'work')
const paceOf = (r: Run) => (r.distanceKm > 0 ? r.timeSec / r.distanceKm : null)

/** Shape of the Watch plan. A plan of only easy work steps counts as 'none' (an easy run with a one-step plan). */
export function shape(r: Run): Shape {
  const work = workSteps(r)
  if (work.length === 0) return 'none'
  const rest = (r.segments ?? []).some(s => s.goal?.kind === 'recovery')
  if (work.length >= 2 && rest) return 'interval'
  const efforts = new Set(work.map(s => s.goal!.effort))
  if (efforts.size > 1) return 'mixed'
  return efforts.has('easy') ? 'none' : 'steady'
}

/** ≤ 2 min or ≤ 500 m, by the plan goal when there is one, else measured. */
function isShort(s: Segment): boolean {
  const g = s.goal!
  if (g.sec != null) return g.sec <= SHORT_SEC
  if (g.km != null) return g.km <= SHORT_KM
  return s.timeSec <= SHORT_SEC || s.distanceKm <= SHORT_KM
}

function byName(types: readonly RunType[], name: string, reason: string): Suggestion | null {
  const t = types.find(x => x.name.trim().toLowerCase() === name.toLowerCase())
  return t ? { typeId: t.id, reason } : null
}

/** 1. ≥ 3 typed runs of the same shape, similar distance + pace, ≥ ⅔ of them one type. */
function learned(run: Run, runs: readonly Run[], types: readonly RunType[]): Suggestion | null {
  const pace = paceOf(run)
  if (pace == null) return null
  const sh = shape(run), ids = new Set(types.map(t => t.id))
  const similar = runs.filter(r => {
    const p = paceOf(r)
    return r.id !== run.id && r.typeId != null && ids.has(r.typeId) && p != null && shape(r) === sh
      && Math.abs(r.distanceKm - run.distanceKm) <= SIMILAR_KM * run.distanceKm && Math.abs(p - pace) <= SIMILAR_PACE
  })
  if (similar.length < MIN_SIMILAR) return null
  const count = new Map<string, number>()
  for (const r of similar) count.set(r.typeId!, (count.get(r.typeId!) ?? 0) + 1)
  const [typeId, n] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a))
  if (n * 3 < similar.length * 2) return null
  return { typeId, reason: `Like your last ${n} ${types.find(t => t.id === typeId)!.name} runs` }
}

/** The user's usual run: medians of the runs in the 56 days before this one; < 3 runs → null. */
function usual(run: Run, runs: readonly Run[]): { km: number; pace: number; hr: number | null } | null {
  const from = addDays(run.date, -HISTORY_DAYS)
  const past = runs.filter(r => r.id !== run.id && r.date >= from && r.date < run.date && r.distanceKm > 0 && r.timeSec > 0)
  if (past.length < MIN_HISTORY) return null
  return {
    km: median(past.map(r => r.distanceKm))!,
    pace: median(past.map(r => r.timeSec / r.distanceKm))!,
    hr: median(past.flatMap(r => (r.avgHr != null ? [r.avgHr] : []))),
  }
}

/** A steady plan is Tempo only when its work is clearly faster than usual: plan.ts marks every
 *  single work step 'steady', so an easy "warm-up + 8 km" plan must not read Tempo. */
function isTempo(run: Run, runs: readonly Run[]): boolean {
  const u = usual(run, runs), work = workSteps(run)
  const km = work.reduce((a, s) => a + s.distanceKm, 0), sec = work.reduce((a, s) => a + s.timeSec, 0)
  return u != null && km > 0 && sec / km <= u.pace - TEMPO_FASTER
}

/** 2. Watch plan shape. A steady plan that isn't Tempo goes on to the history rules. */
function planRule(run: Run, runs: readonly Run[], types: readonly RunType[]): Suggestion | null {
  const sh = shape(run)
  if (sh === 'interval') {
    const climbing = run.elevGain != null && run.distanceKm > 0 && run.elevGain / run.distanceKm >= HILL_M_PER_KM
    return (climbing && workSteps(run).every(isShort) ? byName(types, 'Hills', 'Short repeats with climbing') : null)
      ?? byName(types, 'Interval', 'Repeats with recoveries')
  }
  if (sh === 'mixed') return byName(types, 'Fartlek', 'Changing efforts, no rest')
  if (sh === 'steady' && isTempo(run, runs)) {
    const warm = (run.segments ?? []).some(s => s.type === 'warmup')
    return byName(types, 'Tempo', warm ? 'Steady block after a warm-up' : 'One steady block')
  }
  return null
}

/** 3. No plan (or a steady plan that isn't Tempo): the run vs the user's usual. */
function historyRule(run: Run, runs: readonly Run[], types: readonly RunType[]): Suggestion | null {
  const pace = paceOf(run), sh = shape(run), u = usual(run, runs)
  if ((sh !== 'none' && sh !== 'steady') || pace == null || u == null) return null
  const d = run.distanceKm

  const race = RACE_KM.some(x => Math.abs(d - x) <= x * RACE_TOL) && pace <= u.pace - RACE_FASTER
  const easy = run.avgHr != null && u.hr != null && pace >= u.pace - EASY_FASTER && run.avgHr <= u.hr + EASY_HR
  return (race ? byName(types, 'Race', 'Race distance, faster than usual') : null)
    ?? (d >= LONG_X * u.km ? byName(types, 'Long', `${(d / u.km).toFixed(1)}× your usual distance`) : null)
    ?? (easy ? byName(types, 'Easy', 'Your usual pace and heart rate') : null)
}

/** The type to suggest for a new run, or null (no good guess → the plain picker). `types` = non-deleted types. */
export function suggestType(run: Run, runs: readonly Run[], types: readonly RunType[]): Suggestion | null {
  return learned(run, runs, types) ?? planRule(run, runs, types) ?? historyRule(run, runs, types)
}
