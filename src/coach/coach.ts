// RA-49 pure coach logic. No React Native imports: `node src/coach/coach.check.ts` runs it.
import { rowToRun, type RunRow } from '../db/merge.ts'
import type { Person } from '../friends/friends.ts'
import type { ColorKey } from '../shoes/shoes.ts'
import type { TargetRow } from '../targets/targets.ts'
import { inOrder } from '../runtypes/runTypes.ts'
import { effectiveAll, fartlekIds } from '../subtypes/subtypes.ts'
import type { Run, RunType, SubType } from '../types/index.ts'
import { effectiveHrMax } from '../utils/profile.ts'
import { weekStartDate, type WeekStart } from '../utils/units.ts'
import { sumZoneTimes, zonePcts, zoneStarts, type Starts } from '../utils/zones.ts'

// ─── What the server sends (supabase/schema.sql → Coach) ─────────────────────

export type Coaching = 'none' | 'sent' | 'coach'  // whether I coach someone found by username
export interface Trainee extends Person {
  since: string
  weekKm: number; weekRuns: number          // from the first day of my week
  lastAt: string | null                     // latest run's start (or day); null = no runs
  lastDay: string | null                    // its day where it was run, 'YYYY-MM-DD'
  lastLabel: string | null                  // its type, else its name
  notify?: boolean | null                   // RA-59: I hear about each of their runs; null = as in my settings
}
export interface Coach extends Person { since: string }
export interface CoachHome { trainees: Trainee[]; sent: Person[]; coaches: Coach[]; received: Person[] }
export interface TraineeShoe { id: string; brand: string; model: string; name: string | null; color: ColorKey | null }
export interface RunKudos { kudos: number; mine: boolean }
export interface TraineeData {
  runs: RunRow[]                            // edits already applied by the server
  types: { id: string; name: string; hue: number }[]
  shoes: TraineeShoe[]
  zoneStarts: Starts | null
  kudos?: Record<string, RunKudos>          // by run id; only runs that have some
  comments?: Record<string, number>         // RA-52: by run id; only runs that have some
  maps?: boolean                            // they were told that I see maps; missing from an older server
  targets?: TargetRow[]                     // RA-54: only those I set; missing from an older server
  weekStart?: WeekStart | null              // null = never chosen on their phone
}

/** One trainee's runs and what the run screen needs to show them. Memory only, never the run store. */
export interface TraineeSet {
  runs: Run[]; types: RunType[]; typeMap: Record<string, RunType>; shoes: TraineeShoe[]; starts: Starts
  eff: Record<string, SubType | null>  // saved ?? detected sub-types, worked out once per load
  kudos: Record<string, RunKudos>
  comments: Record<string, number>
  maps: boolean
  targets: TargetRow[]
  weekStart: WeekStart | null
}

export function fromServer(d: TraineeData, today: Date): TraineeSet {
  const runs = d.runs.map(rowToRun)
  const types: RunType[] = inOrder(d.types).map(t => ({ ...t, defaultShoeId: null }))
  return {
    runs, types, typeMap: Object.fromEntries(types.map(t => [t.id, t])), shoes: d.shoes, eff: effectiveAll(runs, fartlekIds(types)), kudos: d.kudos ?? {},  // none from a server without the people-links migration
    comments: d.comments ?? {}, maps: d.maps ?? false, targets: d.targets ?? [], weekStart: d.weekStart ?? null,
    // a trainee whose phone never saved zone starts: the default method on their runs' HRmax
    starts: d.zoneStarts ?? zoneStarts(null, effectiveHrMax(null, runs, today)),
  }
}

/** My kudos on one of their runs on / off; the same set when nothing changes. */
export function withTraineeKudos(set: TraineeSet, run: string, on: boolean): TraineeSet {
  const now = set.kudos[run] ?? { kudos: 0, mine: false }
  return now.mine === on ? set : { ...set, kudos: { ...set.kudos, [run]: { kudos: now.kudos + (on ? 1 : -1), mine: on } } }
}

/** The question before a coach removes a trainee. */
export const removeTraineeText = (first: string, friends: boolean) =>
  friends ? `You're still friends. You'll see ${first}'s runs again once they choose what to share.` : `You won't see ${first}'s runs any more.`

// ─── Trainees list ───────────────────────────────────────────────────────────

/** Typed anywhere in the name or username, any case. */
export function matches(p: Person, text: string): boolean {
  const q = text.trim().toLowerCase().replace(/^@/, '')
  return !q || p.name.toLowerCase().includes(q) || (p.username ?? '').includes(q)
}

/** Latest run first, then by name. ISO strings from Postgres sort as text. */
export const traineeList = (all: readonly Trainee[], text: string): Trainee[] =>
  all.filter(t => matches(t, text)).sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? '') || a.name.localeCompare(b.name))

// ─── New runs (dots) ────────────────────────────────────────────────────
// seen = the newest run's start the coach saw on the trainee's page, remembered per trainee on this phone.

export const runAt = (r: Pick<Run, 'startedAt' | 'date'>) => r.startedAt ?? r.date

/** Trainees list: a run newer than the page showed last time; never opened on this phone = new when there is a run. */
export const hasNew = (lastAt: string | null, seen: string | undefined) => lastAt != null && (seen == null || lastAt > seen)

/** Trainee page: runs newer than last time. Never opened → no dots (every past run would have one). */
export const isNewRun = (r: Pick<Run, 'startedAt' | 'date'>, seen: string | undefined) => seen != null && runAt(r) > seen

/** What to remember after the page shows these runs. */
export const newestAt = (runs: readonly Pick<Run, 'startedAt' | 'date'>[]): string | null =>
  runs.reduce<string | null>((max, r) => (max == null || runAt(r) > max ? runAt(r) : max), null)

// ─── Trainee page numbers ────────────────────────────────────────────────────

export interface Summary {
  d30: { km: number; runs: number; pace: number; zone: { n: number; pct: number } | null }  // pace s/km, 0 = no runs
  week: { km: number; runs: number }
  weeks: { from: string; km: number }[]  // last 8 weeks, oldest first; the last one is this week
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (day: string, n: number) => { const [y, m, d] = day.split('-').map(Number); return iso(new Date(y, m - 1, d + n, 12)) }
const km = (rs: readonly Run[]) => rs.reduce((s, r) => s + r.distanceKm, 0)

export function summary(runs: readonly Run[], today: Date, ws: WeekStart, starts: Starts): Summary {
  const t = iso(today)
  const between = (from: string, to: string) => runs.filter(r => r.date >= from && r.date <= to && r.date <= t)
  const last30 = between(addDays(t, -29), t)
  const d30km = km(last30)
  const zones = sumZoneTimes(last30.map(r => r.hrHist), starts)
  const pcts = zones ? zonePcts(zones) : null
  const top = pcts ? pcts.reduce((best, v, i) => (v > pcts[best] ? i : best), 0) : -1
  const weekFrom = weekStartDate(t, ws)
  const week = between(weekFrom, t)
  return {
    d30: { km: d30km, runs: last30.length, pace: d30km > 0 ? last30.reduce((s, r) => s + r.timeSec, 0) / d30km : 0,
      zone: pcts ? { n: top + 1, pct: pcts[top] } : null },
    week: { km: km(week), runs: week.length },
    weeks: Array.from({ length: 8 }, (_, i) => {
      const from = addDays(weekFrom, -7 * (7 - i))
      return { from, km: km(between(from, addDays(from, 6))) }
    }),
  }
}

/** First day of the week `today` is in, for coach_home(). */
export const weekFrom = (today: Date, ws: WeekStart) => weekStartDate(iso(today), ws)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Dec 2026". Read from the text: Hermes can't parse Postgres microseconds. */
export const monthYear = (ts: string) => `${MONTHS[Number(ts.slice(5, 7)) - 1]} ${ts.slice(0, 4)}`

/** "Last run today · Intervals" · "Last run 3 days ago" · "No runs yet". The run's own day, not its UTC start. */
export function lastRunText(t: Pick<Trainee, 'lastDay' | 'lastLabel'>, today: Date): string {
  if (!t.lastDay) return 'No runs yet'
  const [y, m, d] = t.lastDay.split('-').map(Number)
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(y, m - 1, d).getTime()) / 86400_000)
  const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  return `Last run ${when}${t.lastLabel ? ` · ${t.lastLabel}` : ''}`
}
