// RA-23: targets a little above what the user really does. Pure.
import { timeFor } from '../achievements/badges.ts'
import { bucketsBack, median } from '../facts/facts.ts'
import { BEST_KM } from '../healthkit/bests.ts'
import { addDays, bucketKey } from '../insights/summary.ts'
import type { Run } from '../types/index.ts'
import { distIn, miToKm, type DistUnit, type WeekStart } from '../utils/units.ts'
import type { Goal } from './targets.ts'
import { clock } from './words.ts'

export interface Suggestion { goal: Goal; why: string }

const base: Goal = { kind: 'km', period: null, repeats: true, goal_km: null, goal_runs: null, goal_sec: null, due_on: null }
const toKm = (n: number, u: DistUnit) => (u === 'mi' ? miToKm(n) : n)
const upTo = (n: number, step: number) => Math.ceil(n / step - 1e-9) * step

/** who = first name of the trainee a coach sets it for (RA-54). */
export function suggestions(runs: readonly Run[], running: readonly Goal[], ws: WeekStart, today: string, u: DistUnit, who?: string): Suggestion[] {
  const your = who ? `${who}'s` : 'Your'
  const out: Suggestion[] = []
  if (runs.filter(r => r.date > addDays(today, -56) && r.date <= today).length < 4) {
    out.push({ goal: { ...base, kind: 'runs', period: 'week', goal_runs: 3 }, why: 'A good start' })
    out.push({ goal: { ...base, period: 'month', goal_km: toKm(u === 'mi' ? 30 : 50, u) }, why: 'A good start' })
    if (!runs.some(r => r.distanceKm >= 5)) out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: 5 }, why: `${your} first 5K` })
  } else {
    const first = runs.reduce((m, r) => (r.date < m ? r.date : m), today)
    /** The usual amount of the last `n` full weeks / months, without those before the first run. */
    const usual = (p: 'week' | 'month', n: number, of: (rs: Run[]) => number) =>
      median(bucketsBack(today, p, n + 1, ws).slice(0, n).filter(k => k >= bucketKey(first, p, ws))
        .map(k => of(runs.filter(r => bucketKey(r.date, p, ws) === k)))) ?? 0
    const km = (rs: Run[]) => rs.reduce((a, r) => a + distIn(r.distanceKm, u), 0)
    const week = usual('week', 8, km), month = usual('month', 3, km), count = Math.round(usual('week', 8, rs => rs.length))
    const why = (x: string, p: string) => `${who ? `${who} usually runs` : 'You usually run'} ${x} a ${p}`
    if (week > 0) out.push({ goal: { ...base, period: 'week', goal_km: toKm(upTo(week * 1.1, week * 1.1 < 20 ? 1 : 5), u) }, why: why(`${Math.round(week)} ${u}`, 'week') })
    if (month > 0) out.push({ goal: { ...base, period: 'month', goal_km: toKm(upTo(month * 1.1, month * 1.1 < 100 ? 5 : 10), u) }, why: why(`${Math.round(month)} ${u}`, 'month') })
    if (count > 0 && count < 7) out.push({ goal: { ...base, kind: 'runs', period: 'week', goal_runs: count + 1 }, why: why(count === 1 ? 'once' : `${count} times`, 'week') })
  }
  const year = runs.filter(r => r.date > addDays(today, -365))
  for (const k of ['5', '10', '21'] as const) {
    const ts = year.flatMap(r => timeFor(r, k) ?? [])
    if (!ts.length) continue
    const best = Math.min(...ts), step = k === '21' ? 60 : 30
    out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: BEST_KM[k], goal_sec: Math.floor((best * 0.975) / step) * step }, why: `${your} best in a year is ${clock(best)}` })
  }
  const same = (a: Goal, b: Goal) => a.kind === b.kind && (a.kind === 'run'
    ? a.goal_km != null && b.goal_km != null && Math.abs(a.goal_km - b.goal_km) <= 0.01 && (a.goal_sec == null) === (b.goal_sec == null)
    : a.period === b.period)
  return out.filter(x => !running.some(g => same(g, x.goal)))
}
