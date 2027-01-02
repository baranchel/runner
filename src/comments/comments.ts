// RA-52 / RA-75: comments on a run. Pure. Check: node src/comments/comments.check.ts
// Who may read, write and delete is decided by the server (supabase/schema.sql → Comments).
import type { Person } from '../friends/friends.ts'
import { fmtDate, fmtDateFull } from '../utils/format.ts'
import { isoDate } from '../utils/profile.ts'

/** The same number as the check on public.comments. */
export const MAX = 500
/** Sent with one tap, as normal comments. */
export const READY = ['Great run!', 'Strong pace!', 'What a distance!', 'Well earned rest', 'See you out there'] as const

export interface Comment { id: string; text: string; createdAt: string; mine: boolean; person: Person }
/** One run's comments, oldest first. own = my run; coach = I coach its owner. */
export interface Thread { name: string; own: boolean; coach: boolean; date: string; distanceKm: number; comments: Comment[] }

/** A ready-made one I already sent here is no button any more. */
export const readyLeft = (list: readonly Comment[]): string[] => READY.filter(t => !list.some(c => c.mine && c.text === t))

/** "now" · "5 min" · "3 h" · "6 d" · "Jan 1" · "Dec 20, 2026" */
export function agoText(iso: string, now: Date): string {
  const at = new Date(iso), min = Math.floor((now.getTime() - at.getTime()) / 60_000)
  if (min < 1) return 'now'   // also a phone clock that is behind
  if (min < 60) return `${min} min`
  if (min < 24 * 60) return `${Math.floor(min / 60)} h`
  if (min < 7 * 24 * 60) return `${Math.floor(min / 1440)} d`
  return at.getFullYear() === now.getFullYear() ? fmtDate(isoDate(at)) : fmtDateFull(isoDate(at))
}

/** was = the server's number when I opened the comments, n = what I saw there. */
export interface Learned { was: number; n: number }
/** The number under a run. Once the server sends another one, that is newer. */
export const shownCount = (server: number | undefined, x: Learned | undefined): number => (x && x.was === (server ?? 0) ? x.n : server ?? 0)

/** The last people of a list (oldest first), each once, newest first. n = all entries, more = those without a face. */
export interface Faces { n: number; shown: Person[]; more: number }
export function facesOf(list: readonly Person[], max = 2): Faces {
  const shown = [...new Map([...list].reverse().map(p => [p.id, p])).values()].slice(0, max)
  return { n: list.length, shown, more: list.length - shown.length }
}

/** The page a tap on a writer opens. A trainee has one page, also when we are friends. */
export const whereTo = (id: string, x: { friends: readonly string[]; coaches: readonly string[]; trainees: readonly string[] }): 'trainee' | 'person' | 'profile' =>
  x.trainees.includes(id) ? 'trainee' : x.friends.includes(id) || x.coaches.includes(id) ? 'person' : 'profile'
