// RA-23: what a target is and where it stands. Pure — `node src/targets/targets.check.ts`.
// Only the target is stored; progress and medals are computed from the runs. Spec: docs/superpowers/specs/2026-12-15-personal-targets-design.md
import { timeForKm } from '../achievements/badges.ts'
import { addDays, bucketKey } from '../insights/summary.ts'
import type { Run } from '../types/index.ts'
import type { WeekStart } from '../utils/units.ts'

export type Period = 'week' | 'month' | 'year'
/** What the user sets. km / runs = a total per period; run = one run with a distance, a time, or both. */
export interface Goal {
  kind: 'km' | 'runs' | 'run'
  period: Period | null       // null for 'run'
  repeats: boolean            // false for 'run'
  goal_km: number | null
  goal_runs: number | null
  goal_sec: number | null
  due_on: string | null       // 'run' only: last day that counts
}
/** A row of the targets table (same names locally and in the cloud). */
export interface TargetRow extends Goal {
  id: string
  starts_on: string           // day it was made
  ended_on: string | null     // day it was stopped
  position: number            // lowest = main target
  celebrated_on: string | null  // date of the last reaching run already celebrated
  set_by?: string | null      // RA-54: the coach who set it; null = the user
  notice?: 'new' | 'changed' | null  // a coach's change the user hasn't seen yet
  deleted?: boolean           // only in a coach's view (trainee_data): the trainee removed it
}
/** One time the target was reached: the run that did it and its period (one run: its own day). */
export interface Medal { date: string; runId: string; from: string; to: string }
export interface Standing {
  target: TargetRow
  /** running = still to reach, or a Repeat target waiting for its next period (`now` is set); passed = its time ran out unreached; done = reached for good or stopped, only its medals are left */
  state: 'running' | 'passed' | 'done'
  from: string                // the period shown (one run: starts_on)
  to: string | null           // last day that counts; null = open
  value: number | null        // total km / runs, longest km / seconds, or best seconds; null = no run that long yet
  medals: Medal[]             // oldest first
  now: Medal | null           // the medal of what is shown now
  daysLeft: number | null
}

const startOf = (r: Run) => r.startedAt ?? r.date
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

/** The calendar week / month / year a day is in. */
export function spanOf(day: string, p: Period, ws: WeekStart): { from: string; to: string } {
  if (p === 'year') return { from: `${day.slice(0, 4)}-01-01`, to: `${day.slice(0, 4)}-12-31` }
  const from = bucketKey(day, p, ws)
  return { from, to: p === 'week' ? addDays(from, 6) : addDays(addDays(from, 31).slice(0, 8) + '01', -1) }
}

const amountOf = (t: Goal, r: Run) => (t.kind === 'km' ? r.distanceKm : 1)
const total = (t: Goal, runs: readonly Run[]) => runs.reduce((a, r) => a + amountOf(t, r), 0)

/** One-run targets: what this run brings. Timed distance = seconds (null: not that long), else km or seconds. */
const bringsOf = (t: Goal, r: Run): number | null =>
  t.goal_km != null ? (t.goal_sec != null ? timeForKm(r, t.goal_km) : r.distanceKm) : r.timeSec
function reachesGoal(t: Goal, r: Run): boolean {
  const v = bringsOf(t, r)
  if (v == null) return false
  if (t.goal_km != null && t.goal_sec != null) return v <= t.goal_sec
  return t.goal_km != null ? v >= Math.round(t.goal_km * 100) / 100 - 1e-9 : v >= t.goal_sec!   // runs are stored with two decimals
}

export function standing(t: TargetRow, all: readonly Run[], ws: WeekStart, today: string): Standing {
  const runs = all.filter(r => !t.ended_on || r.date <= t.ended_on).sort((a, b) => (startOf(a) < startOf(b) ? -1 : startOf(a) > startOf(b) ? 1 : 0))   // oldest first

  if (t.kind === 'run' || !t.period) {
    const mine = runs.filter(r => r.date >= t.starts_on && (!t.due_on || r.date <= t.due_on))
    const hit = mine.find(r => reachesGoal(t, r))
    const medals = hit ? [{ date: hit.date, runId: hit.id, from: hit.date, to: hit.date }] : []
    const vs = mine.flatMap(r => bringsOf(t, r) ?? [])
    const value = vs.length ? (t.goal_km != null && t.goal_sec != null ? Math.min(...vs) : Math.max(...vs)) : null
    const state = t.ended_on || hit ? 'done' : t.due_on && today > t.due_on ? 'passed' : 'running'
    return { target: t, state, from: t.starts_on, to: t.due_on, value, medals, now: medals[0] ?? null, daysLeft: t.due_on ? between(today, t.due_on) : null }
  }

  const period = t.period, first = spanOf(t.starts_on, period, ws)
  const by = new Map<string, Run[]>()
  for (const r of runs) {
    const k = spanOf(r.date, period, ws).from
    if (t.repeats ? k < first.from : k !== first.from) continue
    const l = by.get(k); if (l) l.push(r); else by.set(k, [r])
  }
  const goal = (t.kind === 'km' ? t.goal_km : t.goal_runs) ?? Infinity
  const medals = [...by.keys()].sort().flatMap((k): Medal[] => {
    let sum = 0
    const r = by.get(k)!.find(x => (sum += amountOf(t, x)) >= goal - 1e-6)
    return r ? [{ date: r.date, runId: r.id, ...spanOf(k, period, ws) }] : []
  })
  const span = t.repeats ? spanOf(today, period, ws) : first
  const now = medals.find(m => m.from === span.from) ?? null
  const state = t.ended_on || (now && !t.repeats) ? 'done' : today <= span.to ? 'running' : 'passed'
  return { target: t, state, ...span, value: total(t, by.get(span.from) ?? []), medals, now, daysLeft: between(today, span.to) }
}

export const standings = (ts: readonly TargetRow[], runs: readonly Run[], ws: WeekStart, today: string): Standing[] =>
  [...ts].sort((a, b) => a.position - b.position).map(t => standing(t, runs, ws, today))

/** Home and the active list show what is still to reach; a reached target leaves at once (a Repeat one is back when its next period starts). */
export const isActive = (s: Standing): boolean => s.state === 'running' && !s.now

/** One line of the Reached list. last = the target's newest one; back = on that line, the day a waiting Repeat target is active again. */
export interface Reached { s: Standing; medal: Medal; last: boolean; back: string | null }
/** Every time any target was reached, newest first (RA-58). */
export const reachedList = (list: readonly Standing[]): Reached[] =>
  list.flatMap(s => s.medals.map((medal, i): Reached => {
    const last = i === s.medals.length - 1
    return { s, medal, last, back: last && s.state === 'running' && s.now ? addDays(medal.to, 1) : null }
  })).sort((a, b) => b.medal.date.localeCompare(a.medal.date))

// ─── Coach targets (RA-54) ───────────────────────────────────────────────────

/** waiting = a Repeat target reached in this period; removed = by the trainee. */
export type CoachState = 'running' | 'waiting' | 'done' | 'passed' | 'removed'
export const coachState = (s: Standing): CoachState =>
  s.target.deleted || s.target.ended_on ? 'removed' : s.state === 'running' && s.now ? 'waiting' : s.state
/** One reached for good is over: the coach can only remove it. */
export const coachCanEdit = (s: Standing): boolean => ['running', 'waiting', 'passed'].includes(coachState(s))

/** Ever reached, for the coach. Also when only the trainee's phone counted it so (its week can start on another day): then it was celebrated there. */
export const wasReached = (s: Standing): boolean => s.medals.length > 0 || s.target.celebrated_on != null

/** What a coach's Save sends. Never reached: changed in place. Reached before: a new one replaces it and the old one keeps its medals.
 *  ids.id = the id a new target gets, the same on every try, so a retry after a timeout changes the one that did arrive.
 *  null = the target isn't the coach's any more. */
export function coachChange(
  targets: readonly TargetRow[], runs: readonly Run[], g: Goal, ids: { id: string; editing?: string }, ws: WeekStart, today: string,
): { target: TargetRow; replaces: string | null } | null {
  const arrived = targets.find(t => t.id === ids.id), old = arrived ?? targets.find(t => t.id === ids.editing)
  if (old ? old.deleted || old.ended_on : ids.editing) return null
  const fresh = !old || (!arrived && wasReached(standing(old, runs, ws, today)))
  const target: TargetRow = {
    ...g, id: fresh ? ids.id : old.id, starts_on: fresh ? today : startAfterEdit(old, g, today), ended_on: null, position: old?.position ?? 0, celebrated_on: null,
  }
  // reached already when saved: no full-screen moment follows, like a personal target
  return { target: { ...target, celebrated_on: standing(target, runs, ws, today).medals.at(-1)?.date ?? null }, replaces: fresh && old ? old.id : null }
}

/** The medal still to celebrate: the latest one, unless it (or a later day of its period) was celebrated already. */
export function newMedal(s: Standing): Medal | null {
  const m = s.medals[s.medals.length - 1], seen = s.target.celebrated_on
  if (!m || s.target.ended_on) return null
  return !seen || (s.target.kind !== 'run' && m.from > seen) ? m : null
}

/** The start day after an edit in place. A period target starts today, else it would keep an old period or win medals for past ones. */
export const startAfterEdit = (old: TargetRow, g: Goal, today: string): string => (old.kind === 'run' && g.kind === 'run' ? old.starts_on : today)

/** Why this can't be saved; null = fine. */
export function problem(g: Goal, today: string): string | null {
  if (g.kind === 'run') {
    if (g.goal_km == null && g.goal_sec == null) return 'Set a distance, a time, or both.'
    if (g.goal_km != null && g.goal_sec != null && g.goal_km < 1) return 'A distance with a time needs at least 1 km.'
    if (g.due_on && g.due_on < today) return 'The date has already passed.'
  } else {
    if (!g.period) return 'Choose week, month or year.'
    if (g.kind === 'km' && g.goal_km == null) return 'Set a distance.'
    if (g.kind === 'runs' && g.goal_runs == null) return 'Set a number of runs.'
  }
  if (g.goal_km != null && !(g.goal_km > 0 && g.goal_km <= 10_000)) return 'The distance must be between 0 and 10,000 km.'
  if (g.goal_runs != null && !(Number.isInteger(g.goal_runs) && g.goal_runs >= 1 && g.goal_runs <= 366)) return 'Set between 1 and 366 runs.'
  if (g.goal_sec != null && !(g.goal_sec > 0 && g.goal_sec <= 86_400)) return 'The time must be at most 24 hours.'
  return null
}
