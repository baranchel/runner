// RA-59: which messages the user wants, the texts about own runs, and where a tap goes. Pure. Check: node src/notify/notify.check.ts
// The server decides about messages from people with the same rules (supabase/schema.sql → Notifications).
import type { NewsItem } from '../achievements/news.ts'
import { badgeOf } from '../achievements/badges.ts'
import { homeYear } from '../recap/recap.ts'
import { fmtDistance, fmtDuration, fmtPace } from '../utils/format.ts'
import { isoDate } from '../utils/profile.ts'
import type { DistUnit } from '../utils/units.ts'

export type Switch = 'run' | 'best' | 'request' | 'accepted' | 'kudos' | 'friendRuns' | 'raceInvite' | 'coachRequest' | 'coachTarget' | 'coachAccepted' | 'recap'
export type TraineeMode = 'each' | 'daily' | 'off'
/** profiles.notify: only what differs from the default. dailyAt = 'HH:MM' in quarter hours. */
export type Notify = Partial<Record<Switch, boolean>> & { trainees?: TraineeMode; dailyAt?: string }
type Saved = Notify | null | undefined

const preset = (k: Switch) => k !== 'friendRuns'
export const isOn = (n: Saved, k: Switch): boolean => n?.[k] ?? preset(k)
export const traineeMode = (n: Saved): TraineeMode => n?.trainees ?? 'each'
export const dailyAt = (n: Saved): string => n?.dailyAt ?? '20:00'
export function withSwitch(n: Saved, k: Switch, on: boolean): Notify {
  const { [k]: _, ...rest } = n ?? {}
  return on === preset(k) ? rest : { ...rest, [k]: on }
}

/** Where the switch for one person's runs stands without an own choice. */
const personDefault = (n: Saved, asTrainee: boolean): boolean => (asTrainee ? traineeMode(n) === 'each' : isOn(n, 'friendRuns'))
export const personOn = (own: boolean | null | undefined, n: Saved, asTrainee: boolean): boolean => own ?? personDefault(n, asTrainee)
/** What a tap stores: back at the general setting = follow it again (null). */
export const personChoice = (on: boolean, n: Saved, asTrainee: boolean): boolean | null => (on === personDefault(n, asTrainee) ? null : on)

// ─── Own runs ────────────────────────────────────────────────────────────────

/** Never a time of day: a run may load hours later. */
export const LINES: readonly string[] = ['Great run! 🎉', 'Strong work! 💪', 'Nice one! 👏', 'Well done! 🙌', 'Good running! 🏃', 'Another one in the book! 📖']
const lineOf = (id: string) => LINES[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % LINES.length]

/** The best news one run brought: 1st place, then a new badge, then a reached target. */
export function bestTitle(runId: string, items: readonly NewsItem[], targets: readonly { runId: string }[]): string | null {
  const mine = items.filter(i => i.runId === runId)
  const item = mine.find(i => i.kind === 'best') ?? mine[0], badge = item && badgeOf(item.key)
  if (badge) {
    const name = badge.name.replace(/^[HM](?=a)/, c => c.toLowerCase())
    if (badge.family === 'distance') return item.kind === 'best' ? `Your fastest ${name} ever! 🏆` : `Your first ${name}! 🏆`
    if (badge.family === 'longest') return item.kind === 'new' ? 'Your first run! 🏆' : badge.key === 'longKm' ? 'Your longest run ever! 🏆' : 'Your longest time ever! 🏆'
    return `New badge: ${badge.name}! 🏆`
  }
  return targets.some(t => t.runId === runId) ? 'Target reached! 🎯' : null
}

/** One message per run, or null when the user wants none for it. */
export function runMessage(run: { id: string; distanceKm: number; timeSec: number }, best: string | null, n: Saved, u: DistUnit): { title: string; body: string } | null {
  const news = isOn(n, 'best') ? best : null
  if (!news && !isOn(n, 'run')) return null
  const what = run.distanceKm > 0 ? `${fmtDistance(run.distanceKm, u)} at ${fmtPace(run.timeSec / run.distanceKm, u)}` : fmtDuration(run.timeSec)
  return { title: news ?? lineOf(run.id), body: `${what}. What type was it?` }
}

// ─── Year recap ──────────────────────────────────────────────────────────────

/** When to say that a recap is ready: Dec 26 at 10:00, or the next day at 10:00 while Home offers it. null = not any more. */
export function recapAt(now: Date): { year: number; at: Date } | null {
  const ten = (y: number, m: number, d: number) => new Date(y, m, d, 10)
  const first = ten(now.getFullYear(), 11, 26), open = homeYear(isoDate(now))
  if (open == null || now < first && open === now.getFullYear()) return { year: now.getFullYear(), at: first }
  const at = ten(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return homeYear(isoDate(at)) === open ? { year: open, at } : null
}

export interface Planned { year: number; at: number }   // at = ms
/** What to plan now, given what was planned before: once its time passed it never comes again, and it never moves. */
export function nextRecap(now: Date, planned: Planned | null): Planned | null {
  const next = recapAt(now)
  if (!next) return null
  if (planned?.year !== next.year) return { year: next.year, at: next.at.getTime() }
  return planned.at > now.getTime() ? planned : null
}

// ─── Taps ────────────────────────────────────────────────────────────────────

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export type Route = string | { pathname: string; params: Record<string, string> }
/** The page a message opens. It carries a kind and ids, never an address; anything unknown opens Home. */
export function routeOf(data: unknown): Route {
  const x = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const id = (k: string) => (typeof x[k] === 'string' && ID.test(x[k]) ? x[k] : null)
  const person = id('person'), run = id('run')
  const who = person && typeof x.name === 'string' ? { name: x.name, username: typeof x.username === 'string' ? x.username : '' } : null
  switch (x.kind) {
    case 'request': return '/friends/waiting'
    case 'target': return '/targets'
    case 'review': return { pathname: '/people', params: { side: 'trainees' } }
    case 'kudos': if (run) return `/run/${run}`; break
    case 'friendRun': if (person && run) return `/friend-run/${person}/${run}`; break
    case 'traineeRun': if (person && run) return `/trainee/${person}/run/${run}`; break
    case 'person': if (person && who) return { pathname: '/person/[id]', params: { id: person, ...who } }; break
    case 'trainee': if (person && who) return { pathname: '/trainee/[tid]', params: { tid: person, ...who } }; break
    case 'race': if (typeof x.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.day)) return `/calendar?day=${x.day}`; break
    case 'recap': if (Number.isInteger(x.year)) return `/recap/${x.year}`; break
  }
  return '/dashboard'
}
