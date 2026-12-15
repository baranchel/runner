// RA-23: the New / Edit target form ↔ a goal. Pure.
import { parseMMSS } from '../utils/format.ts'
import { parseDist, type DistUnit } from '../utils/units.ts'
import type { Goal } from './targets.ts'
import { clock, distNum } from './words.ts'

export interface Form {
  kind: Goal['kind']
  period: NonNullable<Goal['period']>
  repeats: boolean
  dist: string
  exact: { text: string; km: number } | null   // untouched text keeps the exact km (half marathon, miles)
  runs: string
  time: string
  due: string | null
}
export const BLANK: Form = { kind: 'km', period: 'month', repeats: true, dist: '', exact: null, runs: '', time: '', due: null }

export const distField = (km: number, u: DistUnit): Pick<Form, 'dist' | 'exact'> => {
  const text = String(distNum(km, u))
  return { dist: text, exact: { text, km } }
}

export const toForm = (g: Goal, u: DistUnit): Form => ({
  ...BLANK, kind: g.kind, period: g.period ?? 'month', repeats: g.kind === 'run' ? true : g.repeats,
  ...(g.goal_km != null ? distField(g.goal_km, u) : {}),
  runs: g.goal_runs != null ? String(g.goal_runs) : '', time: g.goal_sec != null ? clock(g.goal_sec) : '', due: g.due_on,
})

/** "90" = minutes, else m:ss / h:mm:ss. null = unreadable. */
export const parseTime = (text: string): number | null => (/^\d+$/.test(text.trim()) ? Number(text) * 60 : parseMMSS(text))

/** The goal typed, or what is unreadable. Amounts and dates are checked by problem(). */
export function toGoal(f: Form, u: DistUnit): Goal | string {
  const one = f.kind === 'run'
  const base: Goal = { kind: f.kind, period: one ? null : f.period, repeats: !one && f.repeats, goal_km: null, goal_runs: null, goal_sec: null, due_on: one ? f.due : null }
  if (f.kind === 'runs') {
    if (f.runs.trim() === '') return base
    return /^\d+$/.test(f.runs.trim()) ? { ...base, goal_runs: Number(f.runs) } : 'Type a whole number of runs.'
  }
  if (f.dist.trim() !== '') {
    const km = f.exact && f.exact.text === f.dist ? f.exact.km : parseDist(f.dist, u)
    if (km == null) return 'Type a distance like 12.5.'
    base.goal_km = km
  }
  if (one && f.time.trim() !== '') {
    const sec = parseTime(f.time)
    if (sec == null) return 'Type a time like 25:00 or 1:45:00.'
    base.goal_sec = sec
  }
  return base
}
