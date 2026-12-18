import type { Run } from '../types'
import { fmtDate, fmtDistance, fmtMMSS, fmtPace, fmtTemp } from './format.ts'
import { computePrimaryZone, type Starts } from './zones.ts'
import { distIn, type DistUnit, type TempUnit } from './units.ts'

export type Better = 'higher' | 'lower' | 'none'

export interface CompareMetric {
  label: string
  get: (run: Run, s: Starts) => number | null
  fmt: (value: number, u: { dist: DistUnit; temp: TempUnit }) => string
  better: Better
}

// "Better" is judged per row only — there is no overall verdict on which run is better.
// ponytail: placeholder rule; redefine by editing `better` per row (or replacing betterValue)
export const COMPARE_METRICS: CompareMetric[] = [
  { label: 'Distance',     get: r => r.distanceKm,                                  fmt: (v, u) => fmtDistance(v, u.dist), better: 'higher' },
  { label: 'Time',         get: r => r.timeSec,                                     fmt: v => fmtMMSS(v),                better: 'lower' },
  { label: 'Avg pace',     get: r => (r.distanceKm > 0 ? r.timeSec / r.distanceKm : null), fmt: (v, u) => fmtPace(v, u.dist), better: 'lower' },
  { label: 'Avg HR',       get: r => r.avgHr,                                       fmt: v => `${Math.round(v)} bpm`,    better: 'lower' },
  { label: 'Max HR',       get: r => r.maxHr,                                       fmt: v => `${Math.round(v)} bpm`,    better: 'lower' },
  { label: 'Elevation',    get: r => r.elevGain,                                    fmt: v => `${Math.round(v)} m`,      better: 'higher' },
  { label: 'Cadence',      get: r => r.cadence,                                     fmt: v => `${Math.round(v)} spm`,    better: 'higher' },
  { label: 'Calories',     get: r => r.calories,                                    fmt: v => `${Math.round(v)} kcal`,               better: 'none' },
  { label: 'Primary zone', get: (r, s) => computePrimaryZone(r.hrHist, s)?.zone ?? null, fmt: v => `Zone ${v}`,               better: 'none' },
  { label: 'Weather',      get: r => r.weather?.tempC ?? null,                      fmt: (v, u) => fmtTemp(v, u.temp),    better: 'none' },
]

// Which side has the better value in this one row. null = no highlight
// (rule is 'none', a value is missing, or the values are equal).
export function betterValue(m: CompareMetric, a: Run, b: Run, s: Starts): 'a' | 'b' | null {
  if (m.better === 'none') return null
  const va = m.get(a, s)
  const vb = m.get(b, s)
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

// Fact only, no verdict (compare spec): how A's average pace differs from B's
export function paceTakeaway(a: Run, b: Run, u: DistUnit = 'km'): string {
  const diff = Math.round((paceOf(b) - paceOf(a)) / distIn(1, u))
  if (diff === 0) return 'Same average pace'
  return `${fmtDate(a.date)} was ${Math.abs(diff)} sec/${u} ${diff > 0 ? 'faster' : 'slower'}`
}
