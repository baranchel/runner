// RA-36 run insights: one run + earlier runs → findings (numbers + formatted phrase slots, no sentences).
// Pure — `node src/runinsights/runinsights.check.ts`. Thresholds: docs/superpowers/specs/2026-12-13-run-insights-design.md.
import type { Run, Segment, Split } from '../types/index.ts'
import { fmtDate, fmtPace, fmtTemp } from '../utils/format.ts'
import { kindOf } from '../utils/segFilter.ts'
import { shownPace } from '../utils/step.ts'
import type { DistUnit, TempUnit } from '../utils/units.ts'

export type RunKey = 'split' | 'drift' | 'longest' | 'quickest' | 'reps' | 'weather' | 'fastestKm'
export type Direction = 'up' | 'down' | 'steady'
export type Link = { to: 'splits' | 'segments' | 'hrChart' } | { to: 'run'; id: string }
export interface RunFinding {
  key: RunKey
  direction: Direction             // phrase variant group
  score: number                    // ≥ 1 = notable
  values: Record<string, string>   // formatted phrase slots
  link: Link
}

export type TypeNames = Record<string, { name: string }>   // useTypeMap() fits this shape

// "within 0 sec/km" reads oddly; "within 1" is still true for anything under 1
// x is s/km; a mile is 1.609344 km, so the same gap reads bigger per mile
const perUnit = (x: number, u: DistUnit) => `${Math.max(1, Math.round(Math.abs(u === 'mi' ? x * 1.609344 : x)))} sec/${u}`

/** Watch-plan work steps (not the "Open" time after the last step). */
const workSteps = (r: Run): Segment[] =>
  (r.segments ?? []).filter(s => s.label !== 'Open' && s.distanceKm > 0 && kindOf(s) === 'work')
/** ≥ 3 work steps and at least one recovery (steps all at one pace, with no plan, are all typed 'main' = work). */
export const isInterval = (r: Run): boolean =>
  workSteps(r).length >= 3 && (r.segments ?? []).some(s => kindOf(s) === 'recovery')

/** Seconds spent between km a and km b (each split's time spread evenly over its distance). */
export function timeBetween(splits: Split[], a: number, b: number): number {
  let prev = 0, t = 0
  for (const sp of splits) {
    const len = sp.km - prev
    if (len > 0) t += (sp.timeSec * Math.max(0, Math.min(b, sp.km) - Math.max(a, prev))) / len
    prev = sp.km
  }
  return t
}

/** Km reached after t seconds of running. */
export function kmAt(splits: Split[], t: number): number {
  let prev = 0, used = 0
  for (const sp of splits) {
    if (used + sp.timeSec >= t) return prev + (sp.km - prev) * (sp.timeSec > 0 ? (t - used) / sp.timeSec : 0)
    used += sp.timeSec
    prev = sp.km
  }
  return prev
}

// ─── rules ───────────────────────────────────────────────────────────────────

/** 2nd half vs 1st half pace, by distance. */
export function split(r: Run, u: DistUnit = 'km'): RunFinding | null {
  const D = r.splits.length ? r.splits[r.splits.length - 1].km : 0
  if (D < 3 || isInterval(r)) return null
  const h = D / 2
  const delta = (timeBetween(r.splits, h, D) - timeBetween(r.splits, 0, h)) / h
  const score = Math.abs(delta) / 10
  return {
    key: 'split', direction: score < 1 ? 'steady' : delta < 0 ? 'down' : 'up', score,
    values: { delta: perUnit(delta, u) }, link: { to: 'splits' },
  }
}

/** Mean HR (slice midpoints) of slices [from, to). */
const meanHr = (c: [number, number][], from: number, to: number) =>
  c.slice(from, to).reduce((a, [lo, hi]) => a + (lo + hi) / 2, 0) / (to - from)

/** HR of the last third vs the first third (first 10 % skipped as warm-up), only when their paces are within 5 %. */
export function drift(r: Run): RunFinding | null {
  const c = r.hrCurve
  if (!c || c.length < 10 || r.timeSec < 1200 || !r.splits.length || isInterval(r)) return null
  const T = r.splits.reduce((a, s) => a + s.timeSec, 0)
  const paceIn = (f0: number, f1: number) => ((f1 - f0) * T) / (kmAt(r.splits, f1 * T) - kmAt(r.splits, f0 * T))
  const p1 = paceIn(0.1, 0.4), p3 = paceIn(0.7, 1)
  if (!isFinite(p1) || !isFinite(p3) || Math.abs(p3 - p1) / p1 > 0.05) return null
  const at = (f: number) => Math.round(f * c.length)
  const h1 = meanHr(c, at(0.1), at(0.4)), h3 = meanHr(c, at(0.7), c.length)
  const pct = ((h3 - h1) / h1) * 100, score = Math.abs(pct) / 5
  return {
    key: 'drift', direction: score < 1 ? 'steady' : pct > 0 ? 'up' : 'down', score,
    values: { pct: `${Math.max(1, Math.round(Math.abs(pct)))} %` }, link: { to: 'hrChart' },
  }
}

const startOf = (r: Run) => r.startedAt ?? r.date
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
const pace = (r: Run) => r.timeSec / r.distanceKm

/** Runs that started before r (an old run shows what was true then). */
export const earlier = (r: Run, runs: Run[]): Run[] => runs.filter(o => o.id !== r.id && startOf(o) < startOf(r))

/** "(a Long run)" when the other run's type differs from r's; "" otherwise. */
function typeNote(r: Run, o: Run, types: TypeNames): string {
  const name = o.typeId && o.typeId !== r.typeId ? types[o.typeId]?.name.replace(/(^|\s+)run$/i, '') : undefined   // "Long run" → "Long"; a type named "Run" → no note
  return name ? ` (${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name} run)` : ''
}

/** The latest earlier run that beats or equals r (a tie is no record): none → "yet" (score 2); < 30 days ago → null; else "since <day>" (days ÷ 90, max 2). */
function since(r: Run, pool: Run[], beats: (o: Run) => boolean, types: TypeNames):
  { score: number; since: string; link: Link } | null {
  const better = pool.filter(beats).sort((a, b) => startOf(b).localeCompare(startOf(a)))[0]
  if (!better) return { score: 2, since: 'yet', link: { to: 'splits' } }
  const d = days(better.date, r.date)
  if (d < 30) return null
  const year = better.date.slice(0, 4) === r.date.slice(0, 4) ? '' : `, ${better.date.slice(0, 4)}`
  return { score: Math.min(2, d / 90), since: `since ${fmtDate(better.date)}${year}${typeNote(r, better, types)}`, link: { to: 'run', id: better.id } }
}

/** Distance vs every earlier run (needs ≥ 3). `prior` = earlier(r, runs). */
export function longest(r: Run, prior: Run[], types: TypeNames): RunFinding | null {
  if (r.distanceKm <= 0 || prior.length < 3) return null
  const s = since(r, prior, o => o.distanceKm >= r.distanceKm, types)
  return s && { key: 'longest', direction: 'up', score: s.score, values: { since: s.since }, link: s.link }
}

/** Pace vs earlier runs within ±15 % of this distance (needs ≥ 3 of them). */
export function quickest(r: Run, prior: Run[], types: TypeNames): RunFinding | null {
  if (r.distanceKm <= 0 || r.timeSec <= 0) return null
  const similar = prior.filter(o => o.distanceKm > 0 && o.timeSec > 0 && Math.abs(o.distanceKm - r.distanceKm) <= 0.15 * r.distanceKm)
  if (similar.length < 3) return null
  const s = since(r, similar, o => pace(o) <= pace(r), types)
  return s && { key: 'quickest', direction: 'up', score: s.score, values: { since: s.since }, link: s.link }
}

/** Warmest (up) or coldest (down) vs earlier runs with weather (needs ≥ 10). */
export function weather(r: Run, prior: Run[], types: TypeNames, tu: TempUnit = 'c'): RunFinding | null {
  const t = r.weather?.tempC
  if (t == null) return null
  const pool = prior.filter(o => o.weather)
  if (pool.length < 10) return null
  const warm = since(r, pool, o => o.weather!.tempC >= t, types)   // whole degrees: ties are common
  const cold = since(r, pool, o => o.weather!.tempC <= t, types)
  const [s, direction] = warm && (!cold || warm.score >= cold.score) ? [warm, 'up' as const] : cold ? [cold, 'down' as const] : [null, 'up' as const]
  if (!s) return null
  return {
    key: 'weather', direction, score: s.score, link: s.link,
    values: { since: s.since, temp: fmtTemp(Math.round(t), tu), hum: `${Math.round(r.weather!.humidity)} %` },
  }
}

/** Work-step paces (as shown, via shownPace): range, and the last rep vs the first. */
export function reps(r: Run, u: DistUnit = 'km'): RunFinding | null {
  if (!isInterval(r)) return null
  const w = workSteps(r)
  const p = w.map(shownPace), d = p[p.length - 1] - p[0]
  return {
    key: 'reps', direction: Math.abs(d) < 5 ? 'steady' : d < 0 ? 'down' : 'up', score: 1.5, link: { to: 'segments' },
    values: { n: String(w.length), fast: fmtPace(Math.min(...p), u), slow: fmtPace(Math.max(...p), u), delta: perUnit(d, u) },
  }
}

/** Fastest full km, or mile in mi mode when the run has mile splits (was fastestKm() in app/run/[id].tsx). Last-resort fact. */
export function fastestKm(r: Run, u: DistUnit = 'km'): RunFinding | null {
  const mile = u === 'mi' && !!r.splitsMi?.length
  const splits = mile ? r.splitsMi! : r.splits
  const link = mile ? 1.609344 : 1
  let best: { km: number; pace: number } | null = null
  let prev = 0
  for (let i = 0; i < splits.length; i++) {
    const sp = splits[i], len = sp.km - prev
    prev = sp.km
    if (len < 0.99 * link) continue // a partial last split
    const pace = sp.timeSec / len
    if (!best || pace < best.pace) best = { km: i + 1, pace }
  }
  if (!best) return null
  return {
    key: 'fastestKm', direction: 'steady', score: 0.5,
    values: { km: String(best.km), pace: fmtPace(best.pace, u), unit: mile ? 'mile' : 'km' }, link: { to: 'splits' },
  }
}

/** Every rule that fires for r. `runs` = all runs (r may be among them); `types` = run type id → name. */
export function findings(r: Run, runs: Run[], types: TypeNames, u: DistUnit = 'km', t: TempUnit = 'c'): RunFinding[] {
  const prior = earlier(r, runs)
  return [split(r, u), drift(r), longest(r, prior, types), quickest(r, prior, types), reps(r, u), weather(r, prior, types, t), fastestKm(r, u)]
    .filter((f): f is RunFinding => f != null)
}
