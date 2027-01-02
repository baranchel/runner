import type { FriendRun, Person } from '../friends/friends'
import type { Run } from '../types'
import { fmtDate, fmtDistance, fmtMMSS, fmtPace, fmtTemp } from './format.ts'
import { primaryZone, zoneTimes, type Starts, type ZoneSeconds } from './zones.ts'
import { distIn, type DistUnit, type TempUnit } from './units.ts'

export type Better = 'higher' | 'lower' | 'none'

/** One run of a comparison. Run A is always my own; `person` = whose Run B is (RA-53), absent for my own. */
export interface CompareSide {
  run: Run
  zones: ZoneSeconds | null   // by the runner's own zones
  person?: Person
  hidden?: Hidden[]           // what a friend doesn't share
}
export type Hidden = 'splits' | 'heart rate' | 'elevation' | 'cadence'

export interface CompareMetric {
  label: string
  get: (s: CompareSide) => number | null
  fmt: (value: number, u: { dist: DistUnit; temp: TempUnit }) => string
  better: Better
  /** Between two people: 'better' = can be highlighted, 'plain' = only shown, 'out' = left out. */
  people: 'better' | 'plain' | 'out'
}

// "Better" is judged per row only — there is no overall verdict on which run is better.
// ponytail: placeholder rule; redefine by editing `better` per row (or replacing betterValue)
export const COMPARE_METRICS: CompareMetric[] = [
  { label: 'Distance',     get: ({ run: r }) => r.distanceKm,                                  fmt: (v, u) => fmtDistance(v, u.dist), better: 'higher', people: 'better' },
  { label: 'Time',         get: ({ run: r }) => r.timeSec,                                     fmt: v => fmtMMSS(v),                better: 'lower', people: 'better' },
  { label: 'Avg pace',     get: ({ run: r }) => (r.distanceKm > 0 ? r.timeSec / r.distanceKm : null), fmt: (v, u) => fmtPace(v, u.dist), better: 'lower', people: 'better' },
  { label: 'Avg HR',       get: ({ run: r }) => r.avgHr,                                       fmt: v => `${Math.round(v)} bpm`,    better: 'lower', people: 'plain' },
  { label: 'Max HR',       get: ({ run: r }) => r.maxHr,                                       fmt: v => `${Math.round(v)} bpm`,    better: 'lower', people: 'plain' },
  { label: 'Elevation',    get: ({ run: r }) => r.elevGain,                                    fmt: v => `${Math.round(v)} m`,      better: 'higher', people: 'plain' },
  { label: 'Cadence',      get: ({ run: r }) => r.cadence,                                     fmt: v => `${Math.round(v)} spm`,    better: 'higher', people: 'plain' },
  { label: 'Calories',     get: ({ run: r }) => r.calories,                                    fmt: v => `${Math.round(v)} kcal`,               better: 'none', people: 'out' },
  { label: 'Primary zone', get: x => primaryZone(x.zones), fmt: v => `Zone ${v}`,               better: 'none', people: 'plain' },
  { label: 'Weather',      get: ({ run: r }) => r.weather?.tempC ?? null,                      fmt: (v, u) => fmtTemp(v, u.temp),    better: 'none', people: 'out' },
]

export const metricsFor = (b: CompareSide): CompareMetric[] => COMPARE_METRICS.filter(m => !b.person || m.people !== 'out')

// Which side has the better value in this one row. null = no highlight
// (rule is 'none', a value is missing, the values are equal, or the row says nothing between two people).
export function betterValue(m: CompareMetric, a: CompareSide, b: CompareSide): 'a' | 'b' | null {
  if (m.better === 'none' || (b.person && m.people !== 'better')) return null
  const va = m.get(a)
  const vb = m.get(b)
  if (va == null || vb == null || va === vb) return null
  return (va > vb) === (m.better === 'higher') ? 'a' : 'b'
}

export const paceOf = (r: Run) => r.timeSec / r.distanceKm

// "same" only when the displayed distances match; within 10% is just "similar"
export function distanceLabel(a: Run, b: Run): string {
  if (Math.round(a.distanceKm * 10) === Math.round(b.distanceKm * 10)) return 'Same distance, a fair comparison'
  if (Math.abs(a.distanceKm - b.distanceKm) / Math.max(a.distanceKm, b.distanceKm) <= 0.1) return 'Similar distance'
  return 'Different distances'
}

export const firstName = (p: Person) => p.name.split(' ')[0]

// Fact only, no verdict (compare spec): how A's average pace differs from B's. null = a run without distance has no pace.
export function paceTakeaway(a: CompareSide, b: CompareSide, u: DistUnit = 'km'): string | null {
  if (!(a.run.distanceKm > 0 && b.run.distanceKm > 0)) return null
  const diff = Math.round((paceOf(b.run) - paceOf(a.run)) / distIn(1, u))
  if (diff === 0) return 'Same average pace'
  const by = `${Math.abs(diff)} sec/${u} ${diff > 0 ? 'faster' : 'slower'}`
  return b.person ? `You were ${by} than ${firstName(b.person)}` : `${fmtDate(a.run.date)} was ${by}`
}

// ─── Someone else's run (RA-53) ──────────────────────────────────────────────

export const ownSide = (run: Run, starts: Starts): CompareSide => ({ run, zones: zoneTimes(run.hrHist, starts) })

/** A field that isn't shared is missing; null = shared, but the run has no value. */
export function hiddenOf(f: FriendRun): Hidden[] {
  const all: [Hidden, unknown][] = [['splits', f.splits], ['heart rate', f.avgHr], ['elevation', f.elevGain], ['cadence', f.cadence]]
  return all.filter(([, v]) => v === undefined).map(([k]) => k)
}

/** Under the table: why there are dashes. Splits are said where the chart would be. */
export function hiddenText(b: CompareSide): string | null {
  const list = (b.hidden ?? []).filter(h => h !== 'splits')
  if (!b.person || !list.length) return null
  const last = list[list.length - 1], rest = list.slice(0, -1)
  return `${firstName(b.person)} doesn't share ${rest.length ? `${rest.join(', ')} or ` : ''}${last}.`
}

/** In place of the pace chart; null = show the chart. */
export function noChart(a: CompareSide, b: CompareSide, u: DistUnit): string | null {
  if (!b.person) return null
  if (b.run.splits.length) return a.run.splits.length ? null : 'Your run has no splits.'
  return b.hidden?.includes('splits')
    ? `${firstName(b.person)} doesn't share splits, so there is no pace by ${u === 'mi' ? 'mile' : 'kilometer'}.`
    : `${firstName(b.person)}'s run has no splits.`
}

/** The runs nearest in distance, the newer one first when equal. */
export const nearest = (runs: readonly Run[], km: number, n = 3): Run[] =>
  [...runs].sort((x, y) => Math.abs(x.distanceKm - km) - Math.abs(y.distanceKm - km) || y.date.localeCompare(x.date)).slice(0, n)
