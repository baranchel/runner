// RA-23: names and texts of targets. Pure. Distances follow the user's unit; 5K, 10K … keep their names.
import { badgeKm, badgeOf } from '../achievements/badges.ts'
import { fmtDate, fmtDateFull, fmtMMSS } from '../utils/format.ts'
import { distIn, type DistUnit } from '../utils/units.ts'
import { addDays } from '../insights/summary.ts'
import { coachState, type Goal, type Medal, type Reached, type Standing, type TargetRow } from './targets.ts'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1]
const num = (n: number) => n.toLocaleString('en-US')
const count = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`

/** A target distance as typed: 160.9344 km → 100 (mi). */
export const distNum = (km: number, u: DistUnit) => Math.round(distIn(km, u) * 100) / 100
const dist = (km: number, u: DistUnit) => `${num(distNum(km, u))} ${u}`
/** A total, rounded down to one decimal, so 99.96 of 100 km never reads as 100. */
const soFar = (km: number, u: DistUnit) => Math.floor(distIn(km, u) * 10 + 1e-6) / 10
/** 5400 → "1:30:00", 1500 → "25:00". */
export const clock = (sec: number) => fmtMMSS(sec).replace(/^0(?=\d:\d\d:)/, '')
/** "5K", "Half marathon", else "18 km". */
const raceName = (km: number, u: DistUnit) => { const k = badgeKm(km); return k ? badgeOf(`d${k}`)!.name : dist(km, u) }

const when = (p: Goal['period'], from: string) => (p === 'week' ? `in the week of ${fmtDate(from)}` : p === 'month' ? `in ${month(from)}` : `in ${from.slice(0, 4)}`)

/** "100 km a month"; with `from` (Once, or one reached period): "100 km in December". */
export function nameOf(g: Goal, u: DistUnit, from?: string): string {
  if (g.kind === 'run') {
    if (g.goal_km == null) return `Run for ${clock(g.goal_sec ?? 0)}`
    if (g.goal_sec != null) return `${raceName(g.goal_km, u)} under ${clock(g.goal_sec)}`
    return badgeKm(g.goal_km) ? `Run a ${raceName(g.goal_km, u).replace(/^[HM](?=a)/, c => c.toLowerCase())}` : `Run ${dist(g.goal_km, u)}`
  }
  const what = g.kind === 'km' ? dist(g.goal_km ?? 0, u) : count(g.goal_runs ?? 0, 'run')
  return from ? `${what} ${when(g.period, from)}` : `${what} a ${g.period}`
}
/** The name on a card: Once targets say which period. */
export const titleOf = (s: Standing, u: DistUnit) => nameOf(s.target, u, s.target.kind === 'run' || s.target.repeats ? undefined : s.from)
export const medalName = (g: Goal, m: Medal, u: DistUnit) => nameOf(g, u, g.kind === 'run' ? undefined : m.from)

/** "December target" above the main card. */
export function eyebrow(s: Standing): string {
  const p = s.target.period
  return p === 'week' ? "This week's target" : p === 'month' ? `${month(s.from)} target` : p === 'year' ? `${s.from.slice(0, 4)} target` : 'Target'
}

export const leftText = (s: Standing): string =>
  s.daysLeft == null || s.daysLeft < 0 ? '' : s.daysLeft === 0 ? 'Last day' : `${count(s.daysLeft, 'day')} left`

/** Progress in words. big = "68 / 100 km"; rest = "32 km to go"; pct null = no bar (a best time isn't a share of the target). */
export function progressOf(s: Standing, u: DistUnit): { big: string; rest: string; pct: number | null } {
  const t = s.target, v = s.value ?? 0
  const pct = (goal: number) => Math.min(100, Math.floor((v / goal) * 100 + 1e-6))
  if (t.kind === 'runs') {
    const g = t.goal_runs ?? 1
    return { big: `${num(v)} / ${count(g, 'run')}`, rest: `${num(Math.max(0, g - v))} to go`, pct: pct(g) }
  }
  if (t.goal_km != null && t.goal_sec != null) {
    if (s.value == null) return { big: `No ${raceName(t.goal_km, u)} yet`, rest: '', pct: null }
    return { big: `Best so far ${clock(v)}`, rest: v > t.goal_sec ? `${clock(v - t.goal_sec)} to go` : '', pct: null }
  }
  if (t.goal_km != null) {
    const g = distNum(t.goal_km, u), at = soFar(v, u)
    return { big: `${num(at)} / ${num(g)} ${u}`, rest: `${num(Math.max(0, Math.round((g - at) * 100) / 100))} ${u} to go`, pct: pct(t.goal_km) }
  }
  const g = t.goal_sec ?? 1
  return { big: `${clock(v)} / ${clock(g)}`, rest: `${clock(Math.max(0, g - v))} to go`, pct: pct(g) }
}

/** Under a name in the Reached list. */
export const medalText = (x: Reached): string => `on ${fmtDateFull(x.medal.date)}${x.back ? ` · Back on ${fmtDate(x.back)}` : ''}`

/** RA-54, the trainee's side: "From Dana"; the name isn't known offline. null = the user's own target. */
export function setByText(t: TargetRow, coaches: readonly { id: string; name: string }[], verb = 'From'): string | null {
  if (!t.set_by) return null
  return `${verb} ${coaches.find(c => c.id === t.set_by)?.name.split(' ')[0] ?? 'your coach'}`
}
/** RA-54, under a target on the trainee's page. first = the trainee's first name. */
export function coachText(s: Standing, first: string): string {
  const last = s.medals.at(-1), state = coachState(s)
  if (state === 'removed') return `Removed by ${first}`
  if (state === 'passed') return 'Date passed'
  if (state === 'done') return last ? `Reached on ${fmtDate(last.date)}` : ''
  if (state === 'waiting') return `Reached on ${fmtDate(s.now!.date)} · Back on ${fmtDate(addDays(s.now!.to, 1))}`
  const n = s.medals.length
  return [n === 1 ? 'Reached once' : n ? `Reached ${n} times` : '', leftText(s)].filter(Boolean).join(' · ')
}

/** The line under the form: what this target means today. */
export function meaning(s: Standing, u: DistUnit): string {
  const t = s.target
  if (t.kind === 'run') {
    if (t.goal_sec == null) return ''
    if (t.goal_km == null) return `Reached with a run of ${clock(t.goal_sec)} or longer`
    return `${clock(t.goal_sec)} is ${clock(t.goal_sec / distIn(t.goal_km, u))}/${u}`
  }
  const v = s.value ?? 0, at = t.kind === 'km' ? `${num(soFar(v, u))} ${u}` : count(v, 'run')
  return `${s.now ? 'Already reached' : 'So far'} this ${t.period}: ${at}`
}
