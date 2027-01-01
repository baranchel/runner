// RA-37: the 28 badges, when each was earned and its podium. Pure — `node src/achievements/achievements.check.ts`.
// Everything is computed from the runs; nothing here is stored. Spec: docs/superpowers/specs/2026-12-15-achievements-design.md
import { BEST_KEYS, BEST_KM, fastest, reaches, type BestKey, type Pt, SAME_RUN } from '../healthkit/bests.ts'
import { addDays, bucketKey } from '../insights/summary.ts'
import type { Run } from '../types/index.ts'
import type { WeekStart } from '../utils/units.ts'

export type Family = 'distance' | 'longest' | 'week' | 'month' | 'total' | 'monthKm'
export type Icon = 'medal' | 'road' | 'stopwatch' | 'flame' | 'trophy' | 'calendar'
export interface Badge {
  key: string
  family: Family
  icon: Icon
  n: number        // runs per week / month, km, or the distance
  mark: string     // written on the icon ('' = nothing); never changes
  name: string
  need: string     // locked badge: what to do
}

const DIST_NAME: Record<BestKey, [mark: string, name: string]> = {
  '5': ['5K', '5K'], '10': ['10K', '10K'], '15': ['15K', '15K'], '21': ['21.1', 'Half marathon'], '42': ['42.2', 'Marathon'], '50': ['50K', '50K'],
}
const km = (n: number) => n.toLocaleString('en-US')

/** In screen order; also the tie-break order on a run card. */
export const BADGES: readonly Badge[] = [
  ...BEST_KEYS.map((k): Badge => ({
    key: `d${k}`, family: 'distance', icon: 'medal', n: BEST_KM[k], mark: DIST_NAME[k][0], name: DIST_NAME[k][1],
    need: `Run ${Math.round(BEST_KM[k] * 10) / 10} km in one run`,
  })),
  { key: 'longKm', family: 'longest', icon: 'road', n: 0, mark: '', name: 'Longest distance', need: 'Finish your first run' },
  { key: 'longSec', family: 'longest', icon: 'stopwatch', n: 0, mark: '', name: 'Longest time', need: 'Finish your first run' },
  ...[1, 2, 3, 4, 5, 6, 7].map((n): Badge => ({
    key: `w${n}`, family: 'week', icon: 'flame', n, mark: `${n}+`, name: `${n}+ a week`, need: `Run ${n} ${n === 1 ? 'time' : 'times'} in one week`,
  })),
  ...[8, 10, 12, 16, 20].map((n): Badge => ({
    key: `m${n}`, family: 'month', icon: 'flame', n, mark: `${n}+`, name: `${n}+ a month`, need: `Run ${n} times in one month`,
  })),
  ...[100, 250, 500, 1000, 2500, 5000].map((n): Badge => ({
    key: `t${n}`, family: 'total', icon: 'trophy', n, mark: String(n), name: `Total ${km(n)} km`, need: `Run ${km(n)} km in total`,
  })),
  ...[100, 200].map((n): Badge => ({
    key: `k${n}`, family: 'monthKm', icon: 'calendar', n, mark: String(n), name: `${n} km month`, need: `Run ${n} km in one calendar month`,
  })),
]
export const badgeOf = (key: string): Badge | undefined => BADGES.find(b => b.key === key)

/** One podium place: a run, or a period (streak / month). value = seconds, km, or weeks / months. */
export type Place = { value: number } & ({ runId: string } | { from: string; to: string })
export interface Standing {
  badge: Badge
  earned: { date: string; runId: string } | null   // null = locked
  value: number          // best time / record / longest streak / months reached; 0 while locked
  podium: Place[]        // best first, at most 3; empty for totals
  current?: number       // streaks: the one still running (0 = none)
  progress?: number      // towards badge.n: runs this week / month, km this month, or km in total until that badge is earned
}
/** What one run holds: its podium place now (1–3) and whether it earned the badge. */
export interface RunBadge { badge: Badge; place: 1 | 2 | 3 | null; earned: boolean; value: number }
export interface Achievements { list: Standing[]; byKey: Record<string, Standing>; byRun: Record<string, RunBadge[]>; earnedCount: number }

/** A run's fastest seconds for any distance; null = the run doesn't contain it (or we can't tell).
 *  Badge distances (± 10 m) are measured; others come from the km splits. */
export function timeForKm(r: Run, km: number): number | null {
  const k = badgeKm(km), d = k ? BEST_KM[k] : km
  if (r.timeSec <= 0 || !reaches(r.distanceKm, d)) return null
  // edited distance / time: the measured stretches no longer fit → average pace
  const edited = r.edits?.distanceKm != null || r.edits?.timeSec != null
  if (!edited && k && r.bests) return r.bests[k] ?? null
  let sec = 0
  const line: Pt[] = [[0, 0], ...r.splits.map((s): Pt => [s.km, (sec += s.timeSec)])]
  const times = stretches(r).filter(s => reaches(s.km, d)).flatMap(s => {
    if (edited) return [Math.round((s.sec * d) / s.km)]
    if (r.splits.length === 0) return s.km <= d * 1.01 ? [s.sec] : []   // the whole stretch is that distance
    const a = s.fromKm, b = s.fromKm + s.km
    const mine: Pt[] = r.merge ? [[a, s.fromSec], ...line.filter(p => p[0] > a && p[0] < b), [b, s.fromSec + s.sec]] : line
    return [Math.min(s.sec, Math.round(fastest(mine, d) ?? s.sec))]
  })
  return times.length ? Math.min(...times) : null
}
/** What was run in one go: the whole run, or for a merged one (RA-66) the parts with less than a minute between them. */
function stretches(r: Run): { fromKm: number; fromSec: number; km: number; sec: number }[] {
  const out = [{ fromKm: 0, fromSec: 0, km: r.distanceKm, sec: r.timeSec }]
  if (!r.merge) return out
  out.length = 0
  const sum = (k: 'km' | 'sec') => r.merge!.parts.reduce((n, p) => n + p[k], 0)
  const fk = r.distanceKm / sum('km'), fs = r.timeSec / sum('sec')   // not 1 only when the merged run itself was corrected
  let km = 0, sec = 0
  for (const p of r.merge.parts) {
    const last = out[out.length - 1]
    if (last && p.rest < SAME_RUN) { last.km += p.km * fk; last.sec += p.sec * fs }
    else out.push({ fromKm: km, fromSec: sec, km: p.km * fk, sec: p.sec * fs })
    km += p.km * fk; sec += p.sec * fs
  }
  return out
}
/** The badge distance this is (21.1 → half marathon), if any. */
export const badgeKm = (km: number): BestKey | undefined => BEST_KEYS.find(k => Math.abs(BEST_KM[k] - km) <= 0.01)
export const timeFor = (r: Run, k: BestKey): number | null => timeForKm(r, BEST_KM[k])

const startOf = (r: Run) => r.startedAt ?? r.date
const runPlaces = (xs: { r: Run; v: number }[], better: (a: number, b: number) => number): Place[] =>
  [...xs].sort((a, b) => better(a.v, b.v)).slice(0, 3).map(x => ({ value: x.v, runId: x.r.id }))   // stable sort: a tie keeps the earlier run first
const least = (a: number, b: number) => a - b, most = (a: number, b: number) => b - a

type Bucket = 'week' | 'month'
const nextKey = (k: string, b: Bucket) => (b === 'week' ? addDays(k, 7) : addDays(k, 31).slice(0, 8) + '01')

/** Runs in a row of weeks / months with ≥ n runs, oldest first. `by` = runs per bucket. */
function streaks(by: Map<string, Run[]>, n: number, b: Bucket): { value: number; from: string; to: string }[] {
  const out: { value: number; from: string; to: string; next: string }[] = []
  for (const k of [...by.keys()].filter(x => by.get(x)!.length >= n).sort()) {
    const next = nextKey(k, b), last = out[out.length - 1]
    if (last?.next === k) { last.value++; last.next = next; last.to = addDays(next, -1) }
    else out.push({ value: 1, from: k, to: addDays(next, -1), next })
  }
  return out.map(({ value, from, to }) => ({ value, from, to }))
}

export function achievements(all: readonly Run[], ws: WeekStart, today: string): Achievements {
  const runs = [...all].sort((a, b) => startOf(a).localeCompare(startOf(b)))   // oldest first
  const group = (b: Bucket) => {
    const m = new Map<string, Run[]>()
    for (const r of runs) { const k = bucketKey(r.date, b, ws); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]) }
    return m
  }
  const by = { week: group('week'), month: group('month') }
  const by_ = (r: Run) => ({ date: r.date, runId: r.id })

  const stand = (badge: Badge): Standing => {
    const locked: Standing = { badge, earned: null, value: 0, podium: [] }
    const { family, n } = badge

    if (family === 'distance' || family === 'longest') {
      const val = (r: Run) => family === 'distance' ? timeFor(r, badge.key.slice(1) as BestKey) : badge.key === 'longKm' ? r.distanceKm : r.timeSec
      const xs = runs.flatMap(r => { const v = val(r); return v ? [{ r, v }] : [] })
      if (!xs.length) return locked
      const podium = runPlaces(xs, family === 'distance' ? least : most)
      return { badge, earned: by_(xs[0].r), value: podium[0].value, podium }
    }

    if (family === 'week' || family === 'month') {
      const all = streaks(by[family], n, family)
      if (!all.length) return { ...locked, current: 0 }
      const podium = [...all].sort((a, b) => b.value - a.value).slice(0, 3)
      const last = all[all.length - 1]
      // the week / month in progress breaks nothing until it is over
      const alive = addDays(last.to, 1) >= bucketKey(today, family, ws)
      return { badge, earned: by_(by[family].get(all[0].from)![n - 1]), value: podium[0].value, podium, current: alive ? last.value : 0 }
    }

    const reach = (rs: readonly Run[]): Run | null => {
      let sum = 0
      for (const r of rs) if ((sum += r.distanceKm) >= n - 1e-6) return r
      return null
    }
    if (family === 'total') {
      const r = reach(runs)
      return r ? { badge, earned: by_(r), value: n, podium: [] } : locked
    }
    const months = [...by.month.keys()].sort().flatMap(k => {
      const rs = by.month.get(k)!, r = reach(rs)
      return r ? [{ r, value: rs.reduce((a, x) => a + x.distanceKm, 0), from: k, to: addDays(nextKey(k, 'month'), -1) }] : []
    })
    if (!months.length) return locked
    const podium = [...months].sort((a, b) => b.value - a.value).slice(0, 3).map(({ value, from, to }) => ({ value, from, to }))
    return { badge, earned: by_(months[0].r), value: months.length, podium }
  }

  const kmOf = (rs: readonly Run[]) => rs.reduce((a, r) => a + r.distanceKm, 0)
  const thisWeek = by.week.get(bucketKey(today, 'week', ws)) ?? [], thisMonth = by.month.get(bucketKey(today, 'month', ws)) ?? []
  const now: Partial<Record<Family, number>> = { week: thisWeek.length, month: thisMonth.length, monthKm: kmOf(thisMonth), total: kmOf(runs) }
  const list = BADGES.map((b): Standing => {
    const s = stand(b)
    return b.family === 'total' && s.earned ? s : { ...s, progress: now[b.family] }
  })
  const byRun: Record<string, RunBadge[]> = {}
  for (const s of list) {
    if (!s.earned) continue
    const add = (id: string, b: RunBadge) => { (byRun[id] ??= []).push(b) }
    let earnerPlaced = false
    s.podium.forEach((p, i) => {
      if (!('runId' in p)) return
      const earned = p.runId === s.earned!.runId
      if (earned) earnerPlaced = true
      add(p.runId, { badge: s.badge, place: (i + 1) as 1 | 2 | 3, earned, value: p.value })
    })
    if (!earnerPlaced) add(s.earned.runId, { badge: s.badge, place: null, earned: true, value: 0 })
  }
  // best first: 1st place, newly earned, 2nd, 3rd (stable: then badge order)
  const rank = (b: RunBadge) => (b.place === 1 ? 0 : b.earned ? 1 : b.place!)
  for (const l of Object.values(byRun)) l.sort((a, b) => rank(a) - rank(b))
  return { list, byKey: Object.fromEntries(list.map(s => [s.badge.key, s])), byRun, earnedCount: list.filter(s => s.earned).length }
}
