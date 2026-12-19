// RA-6 units. Pure — `node src/utils/units.check.ts` imports it. Storage is always km / °C / kg / cm;
// only display and input convert. Spec: docs/superpowers/specs/2026-12-13-units-design.md
import type { Run, Split } from '../types/index.ts'

export type DistUnit = 'km' | 'mi'
export type TempUnit = 'c' | 'f'
export type WeightUnit = 'kg' | 'lb'
export type HeightUnit = 'cm' | 'ftin'
export type WeekStart = 0 | 1  // 0 = Sunday, 1 = Monday
export interface Units { dist: DistUnit; temp: TempUnit; weight: WeightUnit; height: HeightUnit; weekStart: WeekStart }

const KM_PER_MI = 1.609344, KG_PER_LB = 0.45359237, CM_PER_IN = 2.54

export const kmToMi = (km: number) => km / KM_PER_MI
export const miToKm = (mi: number) => mi * KM_PER_MI
/** km → the number shown in `u` (km or mi). */
export const distIn = (km: number, u: DistUnit) => (u === 'mi' ? kmToMi(km) : km)
export const cToF = (c: number) => (c * 9) / 5 + 32
export const fToC = (f: number) => ((f - 32) * 5) / 9
export const kgToLb = (kg: number) => kg / KG_PER_LB
export const lbToKg = (lb: number) => lb * KG_PER_LB
export function cmToFtIn(cm: number): { ft: number; in: number } {
  const total = Math.round(cm / CM_PER_IN)        // round the inches first, or 182.88 cm reads 5′12″
  return { ft: Math.floor(total / 12), in: total % 12 }
}
export const ftInToCm = (ft: number, inch: number) => (ft * 12 + inch) * CM_PER_IN

/** The run's split rows for the user's unit: real mile splits when they exist, else the km rows (pace is shown per mile). */
export const splitsIn = (run: Pick<Run, 'splits' | 'splitsMi'>, u: DistUnit): Split[] =>
  u === 'mi' && run.splitsMi?.length ? run.splitsMi : run.splits

export interface FastSplit { n: number; from: number; to: number; pace: number; mile: boolean }
/** The fastest full km (or mile, when the run has mile splits), the first one on a tie. null = no full one. */
export function fastestSplit(run: Pick<Run, 'splits' | 'splitsMi'>, u: DistUnit): FastSplit | null {
  const mile = u === 'mi' && !!run.splitsMi?.length, link = mile ? KM_PER_MI : 1
  let best: FastSplit | null = null, from = 0
  for (const [i, sp] of splitsIn(run, u).entries()) {
    const len = sp.km - from, pace = sp.timeSec / len
    if (len >= 0.99 * link && (!best || pace < best.pace)) best = { n: i + 1, from, to: sp.km, pace, mile }   // not a partial last split
    from = sp.km
  }
  return best
}

/** A typed distance in the user's unit ("6,2") → km; empty / not positive → null. */
export function parseDist(text: string, u: DistUnit): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(t) || !(Number(t) > 0)) return null
  return u === 'mi' ? miToKm(Number(t)) : Number(t)
}
/** A temperature typed in the user's unit → °C. */
export const parseTempInput = (n: number, u: TempUnit) => (u === 'f' ? fToC(n) : n)

// ─── Region defaults ─────────────────────────────────────────────────────────

const MI = new Set(['US', 'GB', 'LR', 'MM'])
const F = new Set(['US', 'BS', 'BZ', 'KY', 'PW', 'LR', 'FM', 'MH', 'MM'])
const LB = new Set(['US', 'LR', 'MM'])
const FTIN = new Set(['US', 'LR', 'MM'])
// CLDR regions whose week starts on Sunday
const SUNDAY = new Set(['AG', 'AS', 'BD', 'BR', 'BS', 'BT', 'BW', 'BZ', 'CA', 'CO', 'DM', 'DO', 'ET', 'GT', 'GU', 'HK', 'HN',
  'ID', 'IL', 'IN', 'JM', 'JP', 'KE', 'KH', 'KR', 'LA', 'MH', 'MM', 'MO', 'MT', 'MX', 'MZ', 'NI', 'NP', 'PA', 'PE', 'PH',
  'PK', 'PR', 'PT', 'PY', 'SA', 'SG', 'SV', 'TH', 'TT', 'TW', 'UM', 'US', 'VE', 'VI', 'WS', 'YE', 'ZA', 'ZW'])

/** "en-US" → "US", "zh-Hant-TW" → "TW", "en" → null. */
export const regionOf = (locale: string): string | null =>
  locale.split(/-[uUxX]-|_[uUxX]_/)[0].split(/[-_]/).slice(1).find(p => /^[A-Z]{2}$/i.test(p))?.toUpperCase() ?? null

export function regionDefaults(region: string | null): Units {
  const r = region ?? ''
  return {
    dist: MI.has(r) ? 'mi' : 'km', temp: F.has(r) ? 'f' : 'c', weight: LB.has(r) ? 'lb' : 'kg',
    height: FTIN.has(r) ? 'ftin' : 'cm', weekStart: SUNDAY.has(r) ? 0 : 1,
  }
}

// ─── Week start ──────────────────────────────────────────────────────────────

const parse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12) }  // noon: DST-safe
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** Days back from `d` to the start of its week. */
export const daysIntoWeek = (d: Date, ws: WeekStart) => (d.getDay() - ws + 7) % 7
/** 'YYYY-MM-DD' → the first day of its week. */
export function weekStartDate(day: string, ws: WeekStart): string {
  const d = parse(day)
  d.setDate(d.getDate() - daysIntoWeek(d, ws))
  return iso(d)
}
