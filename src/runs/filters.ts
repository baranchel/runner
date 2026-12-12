// RA-17: All runs filters. Pure (no React Native): `node src/runs/filters.check.ts` imports it. Nothing stored.
import { inUse, key } from '../subtypes/subtypes.ts'
import type { Run, SubType } from '../types/index.ts'

/** Type-filter value for runs with no type. */
export const UNCLASSIFIED = 'unclassified'

export type Range = [number | null, number | null]
export interface RunFilters { types: string[]; subKeys: string[]; km: Range; sec: Range }
export const NO_FILTERS: RunFilters = { types: [], subKeys: [], km: [null, null], sec: [null, null] }
export type Group = 'types' | 'subKeys' | 'km' | 'sec'

const ordered = ([a, b]: Range): Range => (a != null && b != null && a > b ? [b, a] : [a, b])
const inRange = (v: number, r: Range) => { const [lo, hi] = ordered(r); return (lo == null || v >= lo) && (hi == null || v <= hi) }
const set = (r: Range) => r[0] != null || r[1] != null

/** Every group must match; inside a group, any ticked value. subKey = key() of the run's effective sub-type. */
export function keep(r: Run, f: RunFilters, subKey: (r: Run) => string | null): boolean {
  if (f.types.length && !f.types.some(t => (t === UNCLASSIFIED ? r.typeId === null : r.typeId === t))) return false
  if (f.subKeys.length) { const k = subKey(r); if (!k || !f.subKeys.includes(k)) return false }
  return inRange(r.distanceKm, f.km) && inRange(r.timeSec, f.sec)
}

/** "8,5" / "8.5" → 8.5; empty or not a positive number → null. */
export function parseKm(text: string): number | null {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d+)?$/.test(t) && Number(t) > 0 ? Number(t) : null
}

/** "45" (minutes) / "45:00" / "1:05:00" → seconds; empty or bad → null. */
export function parseTime(text: string): number | null {
  const p = text.trim().split(':')
  if (p.some(x => !/^\d+$/.test(x))) return null
  const n = p.map(Number)
  const sec = p.length === 1 ? n[0] * 60
    : p.length === 2 && n[1] < 60 ? n[0] * 60 + n[1]
    : p.length === 3 && n[1] < 60 && n[2] < 60 ? n[0] * 3600 + n[1] * 60 + n[2]
    : 0
  return sec > 0 ? sec : null
}

const two = (n: number) => String(n).padStart(2, '0')
/** 330 → "5:30", 3900 → "1:05:00". */
export const fmtTime = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60)
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
const fmtKm = (km: number) => String(+km.toFixed(2))

export const activeCount = (f: RunFilters) =>
  [f.types.length > 0, f.subKeys.length > 0, set(f.km), set(f.sec)].filter(Boolean).length

function rangeLabel(r: Range, fmt: (v: number) => string, unit: string): string {
  const [lo, hi] = ordered(r)
  return lo != null && hi != null ? `${fmt(lo)}–${fmt(hi)}${unit}` : lo != null ? `≥ ${fmt(lo)}${unit}` : `≤ ${fmt(hi!)}${unit}`
}

/** One chip per active group, in a fixed order. */
export function chips(f: RunFilters, n: { typeName: (id: string) => string; subLabel: (key: string) => string }): { group: Group; label: string }[] {
  const out: { group: Group; label: string }[] = []
  if (f.types.length) {
    const names = f.types.map(n.typeName)
    out.push({ group: 'types', label: names.length <= 2 ? names.join(', ') : `${names[0]} +${names.length - 1}` })
  }
  if (f.subKeys.length) out.push({ group: 'subKeys', label: f.subKeys.length === 1 ? n.subLabel(f.subKeys[0]) : `${f.subKeys.length} sub-types` })
  if (set(f.km)) out.push({ group: 'km', label: rangeLabel(f.km, fmtKm, ' km') })
  if (set(f.sec)) out.push({ group: 'sec', label: rangeLabel(f.sec, fmtTime, '') })
  return out
}

export function clearGroup(f: RunFilters, g: Group): RunFilters {
  return { ...f, [g]: g === 'km' || g === 'sec' ? [null, null] : [] }
}

/** Sub-type choices for the ticked types: every real type's sub-types in use, merged by key (newest first). */
export function subOptions(runs: Run[], eff: Record<string, SubType | null>, typeIds: string[]): SubType[] {
  const seen = new Set<string>()
  const out: SubType[] = []
  for (const t of typeIds) {
    if (t === UNCLASSIFIED) continue
    for (const sub of inUse(runs, eff, t)) {
      const k = key(sub)!
      if (!seen.has(k)) { seen.add(k); out.push(sub) }
    }
  }
  return out
}
