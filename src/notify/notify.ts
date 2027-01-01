// RA-59: which messages the user wants, the texts about own runs, and where a tap goes. Pure. Check: node src/notify/notify.check.ts
// The server decides about messages from people with the same rules (supabase/schema.sql → Notifications).
import { homeYear } from '../recap/recap.ts'
import { fmtDistance, fmtDuration, fmtPace } from '../utils/format.ts'
import { isoDate } from '../utils/profile.ts'
import type { DistUnit } from '../utils/units.ts'

export type Switch = 'run' | 'request' | 'accepted' | 'kudos' | 'comments' | 'friendRuns' | 'raceInvite' | 'coachRequest' | 'coachTarget' | 'coachAccepted' | 'recap'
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

type Run = { id: string; distanceKm: number; timeSec: number; needsType?: boolean; rpe?: number | null }
export type Button = readonly [id: string, title: string]
/** Buttons of messages from the server, by kind; the same names as categoryId in private.tell() (supabase/schema.sql). What they do: buttons.ts. */
export const BUTTONS: Record<string, readonly Button[]> = {
  request: [['accept', 'Accept']],
  race: [['in', "I'm in"], ['out', 'No thanks']],
  friendRun: [['kudos', 'Give kudos']],
  traineeRun: [['kudos', 'Give kudos']],
}
export interface Reminder { title: string; body: string; data: Record<string, unknown>; buttons: Button[] }
/** What to ask about runs that loaded together, or null: nothing is open, or the user doesn't want it. guess = the type the app suggests. */
export function reminderOf(runs: readonly Run[], guess: { id: string; name: string } | null, n: Saved, u: DistUnit): Reminder | null {
  const open = runs.filter(r => r.needsType || r.rpe == null), [run] = open
  if (!run || !isOn(n, 'run')) return null
  const type = open.some(r => r.needsType), rate = open.some(r => r.rpe == null)
  if (open.length > 1) {
    return { title: `${open.length} runs are waiting for you`, body: type && rate ? 'Add their types and rate them from 1 to 10.' : type ? 'Choose their types.' : 'Rate them from 1 to 10.',
      data: { kind: 'remind', ...(type ? {} : { run: run.id, rate: true }) }, buttons: [] }   // Home only lists runs without a type
  }
  const what = run.distanceKm > 0 ? `${fmtDistance(run.distanceKm, u)} at ${fmtPace(run.timeSec / run.distanceKm, u)}` : fmtDuration(run.timeSec)
  const known = type ? guess : null
  const ask = known ? `Suggested type: ${known.name}. Hold to confirm the type${rate ? ', or open the app to rate the run from 1 to 10' : ''}.`
    : type && rate ? 'Add its type and rate it from 1 to 10.' : type ? 'Choose its type.' : 'Rate it from 1 to 10.'
  return {
    title: type && rate ? 'How was your run?' : type ? 'What kind of run was it?' : 'How did it feel?', body: `${what}. ${ask}`,
    data: { kind: 'remind', run: run.id, ...(known ? { type: known.id } : {}), ...(type ? {} : { rate: true }) },
    // a button can only accept the type: the effort is a number from 1 to 10, chosen in the app
    buttons: known ? [['confirm', `Confirm type: ${known.name}`], ...(rate ? [['rate', 'Open app to rate'] as const] : [])] : [],
  }
}
/** At night a reminder makes no sound, as for messages about people (22–7). */
export const quietAt = (at: Date) => at.getHours() >= 22 || at.getHours() < 7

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
/** An id in a message's data, or null. */
export const idIn = (data: unknown, k: string): string | null => {
  const v = data && typeof data === 'object' ? (data as Record<string, unknown>)[k] : null
  return typeof v === 'string' && ID.test(v) ? v : null
}
export type Route = string | { pathname: string; params: Record<string, string> }
/** The page a message opens. It carries a kind and ids, never an address; anything unknown opens Home. */
export function routeOf(data: unknown): Route {
  const x = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const id = (k: string) => idIn(data, k)
  const person = id('person'), run = id('run')
  const who = person && typeof x.name === 'string' ? { name: x.name, username: typeof x.username === 'string' ? x.username : '' } : null
  switch (x.kind) {
    case 'request': return '/friends/waiting'
    case 'target': return '/targets'
    case 'review': return { pathname: '/people', params: { side: 'trainees' } }
    case 'kudos': if (run) return `/run/${run}`; break
    case 'comment': if (run) return `/comments/me/${run}`; break   // only the owner of the run gets one
    case 'friendRun': if (person && run) return `/friend-run/${person}/${run}`; break
    case 'traineeRun': if (person && run) return `/trainee/${person}/run/${run}`; break
    case 'person': if (person && who) return { pathname: '/person/[id]', params: { id: person, ...who } }; break
    case 'trainee': if (person && who) return { pathname: '/trainee/[tid]', params: { tid: person, ...who } }; break
    case 'remind': if (run && x.rate === true) return `/run/${run}/feel`; break
    case 'race': if (typeof x.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.day)) return `/calendar?day=${x.day}`; break
    case 'recap': if (Number.isInteger(x.year)) return `/recap/${x.year}`; break
  }
  return '/dashboard'
}
