// RA-48 pure friends logic. No React Native imports: `node src/friends/friends.check.ts` runs it.
import type { Pt } from '../routes/route.ts'
import type { Run, Segment, Split, SubType } from '../types/index.ts'
import { MONTHS } from '../utils/format.ts'
import type { ZoneSeconds } from '../utils/zones.ts'

// ─── Username ────────────────────────────────────────────────────────────────

/** What the box keeps while typing: small letters, digits and _, at most 20 (the DB has the same rule). */
export const cleanUsername = (text: string) => text.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20)
export const validUsername = (u: string) => /^[a-z0-9_]{3,20}$/.test(u)

// ─── Search (RA-76) ──────────────────────────────────────────────────────────

/** Letters before the search starts; the same number as in search_users(). */
export const MIN_SEARCH = 2
/** The username cut at the first place it has `part`: before, match, after. */
export function matchParts(username: string, part: string): [string, string, string] {
  const i = part ? username.indexOf(part) : -1
  return i < 0 ? [username, '', ''] : [username.slice(0, i), part, username.slice(i + part.length)]
}
/** How someone in the list is connected to me; null = not at all. */
export const linkText = (p: Pick<Found, 'relation' | 'coaching' | 'coachesMe'>): string | null =>
  p.coaching === 'coach' ? 'Your trainee' : p.coachesMe ? 'Your coach' : p.relation === 'friend' ? 'Friends'
    : p.relation === 'received' ? 'Wants to be your friend' : p.relation === 'sent' ? 'Requested' : p.coaching === 'sent' ? 'Coach request sent' : null

// ─── Sharing ─────────────────────────────────────────────────────────────────

/** Same names as the DB check and private.shared_run(). Date, distance, time and pace are always shared.
 *  'route' replaced 'map', which was on by default with the promise to ask again. */
export const SHARES = ['route', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'effort', 'shoe', 'photo'] as const
export type Share = (typeof SHARES)[number]
export const DEFAULT_SHARES: Share[] = []
export const SHARE_LABEL: Record<Share, string> = {
  route: 'Map', type: 'Run type and structure', splits: 'Splits', hr: 'Heart rate and zones',
  elevation: 'Elevation', cadence: 'Cadence and stride', notes: 'Notes', effort: 'Effort', shoe: 'Shoe', photo: 'Photos',
}
/** One switch flipped; always in SHARES order. */
export const toggleShare = (on: readonly Share[], s: Share): Share[] => SHARES.filter(x => (x === s ? !on.includes(s) : on.includes(x)))
/** "date, distance, time, pace, map, splits" */
export const sharesText = (on: readonly Share[]) =>
  ['date', 'distance', 'time', 'pace', ...SHARES.filter(s => on.includes(s)).map(s => SHARE_LABEL[s].toLowerCase())].join(', ')

// ─── What the server sends (supabase/schema.sql → Friends) ───────────────────

export interface Person { id: string; username: string | null; name: string; photo?: string | null }
export type Relation = 'none' | 'sent' | 'received' | 'friend' | 'self'
export interface Found extends Person { relation: Relation; coaching: 'none' | 'sent' | 'coach'; coachesMe: boolean }  // coaching: whether I coach them (RA-49)
/** friends + sent: what I share; received: what they will share. null = not chosen: the other side sees nothing
 *  (always so for a trainee towards their coach, who sees everything anyway). */
export interface Link {
  person: Person; shares: Share[] | null; coachesMe: boolean; coachedByMe: boolean
  lastDay?: string | null; lastLabel?: string | null  // a friend's latest run I may see, 'YYYY-MM-DD', and its type if shared
  notify?: boolean | null  // RA-59: I hear about each of their runs; null = as in my settings
}
export interface NewKudos { person: Person; runId: string; createdAt: string }
export interface Home {
  friends: Link[]; received: Link[]; sent: Link[]
  kudos: NewKudos[]   // not opened yet, newest first
  comments?: NewKudos[]   // RA-52: new ones on my runs, newest first; missing from a server without the comments migration
  askMaps?: boolean   // the question about maps is still open; missing from a server without the friends-maps migration
}

export interface FeedItem {
  id: string; owner: string; date: string; startedAt: string
  distanceKm: number; timeSec: number
  person: Person; kudos: number; mine: boolean  // mine = I gave kudos
  comments?: number  // RA-52: missing from a server without the migration
  typeName?: string | null; typeHue?: number | null  // only when they share the type
  route?: Pt[] | null  // only when they share it; null = no route. Read it with asLine()
  indoor?: boolean | null  // RA-77: comes with the route share, because the treadmill takes the map's place
  photo?: string | null  // RA-70: the run's photo, only when shared
}
/** One friend's run. A field that isn't shared is missing; shared without data is null. */
export interface FriendRun extends FeedItem {
  name?: string; subType?: SubType | null; segments?: Segment[] | null
  splits?: Split[] | null; splitsMi?: Split[] | null
  avgHr?: number | null; minHr?: number | null; maxHr?: number | null; hrCurve?: [number, number][] | null; zones?: ZoneSeconds | null
  elevGain?: number | null; cadence?: number | null; strideM?: number | null; notes?: string | null
  rpe?: number | null
  shoe?: { brand: string; model: string; name: string | null } | null
}

// ─── One place per person ────────────────────────────────────────────────────

/** Friends whose runs are in the Friends feed: the people I coach are under Trainees instead. */
export const inFeed = (friends: readonly Link[]): Link[] => friends.filter(l => !l.coachedByMe)
/** Rows under Your friends: my coaches and my trainees have their own place. coaches = the coach rows on screen,
 *  so a coach stays here while that list couldn't load. */
export const justFriends = (friends: readonly Link[], coaches: readonly Person[]): Link[] =>
  friends.filter(l => !l.coachedByMe && !(l.coachesMe && coaches.some(c => c.id === l.person.id)))
/** Under a friend request I received. */
export const willSee = (l: Link): string =>
  l.coachedByMe ? 'You already see all their runs as their coach.'
    : l.shares ? `You will see: ${sharesText(l.shares)}.`
    : `${l.person.name.split(' ')[0]} chooses what you see after you accept.`  // asked while I was their coach
/** Friends who see nothing of mine until I choose: they stopped coaching me. */
export const toChoose = (friends: readonly Link[]): Link[] => friends.filter(l => l.shares == null && !l.coachesMe)
/** The friends on the page "Maps of your runs". My coach sees maps anyway; a former coach has their own row under the bell. */
export const mapLinks = (home: Home): { link: Link; waiting: boolean }[] => [
  ...home.friends.filter(l => l.shares != null && !l.coachesMe).map(link => ({ link, waiting: false })),
  ...home.sent.filter(l => l.shares != null && !l.coachesMe).map(link => ({ link, waiting: true })),
]
/** Something is under the bell (and a dot on the People tab): requests, a choice to make, the maps question, new kudos and comments, targets from a coach. */
export const waiting = (home: Home | null, coachRequests: number, newTargets = 0): boolean =>
  coachRequests + newTargets > 0 || (!!home && (!!home.askMaps || home.received.length + home.kudos.length + (home.comments?.length ?? 0) + toChoose(home.friends).length > 0))
/** "Basics" = date, distance, time, pace. */
export const sharedSummary = (on: readonly Share[]): string => (on.length ? `Basics + ${on.length} more` : 'Basics only')
/** What the sharing page shows for a friend. */
export const linkMode = (l: Link): 'coach' | 'choose' | 'edit' => (l.coachesMe ? 'coach' : l.shares == null ? 'choose' : 'edit')

/** The question before a friendship ends. */
export function removeFriendText(l: Pick<Link, 'person' | 'coachesMe' | 'coachedByMe'>): string {
  const first = l.person.name.split(' ')[0]
  if (l.coachesMe && l.coachedByMe) return 'You still coach each other and see each other’s runs.'
  if (l.coachesMe) return `You won't see ${first}'s runs any more. ${first} still sees yours as your coach.`
  if (l.coachedByMe) return `${first} won't see your runs any more. You still see theirs as their coach.`
  return "You won't see each other's runs any more, and kudos and comments between you are deleted."
}

// ─── Feed ────────────────────────────────────────────────────────────────────

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** "Today" · "Yesterday" · "Thu, Dec 17" · "Wed, Dec 17, 2025". day = where it was run, 'YYYY-MM-DD'. */
export function dayTitle(day: string, today: Date): string {
  const [y, m, d] = day.split('-').map(Number)
  const at = new Date(y, m - 1, d)
  const ago = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - at.getTime()) / 86400_000)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  return `${DAYS[at.getDay()]}, ${MONTHS[m - 1]} ${d}${y === today.getFullYear() ? '' : `, ${y}`}`
}

/** Runs under their day, in feed order. Friends in other time zones can bring a day back, so a day may come twice. */
export function byDay(items: readonly FeedItem[], today: Date): { key: string; title: string; data: FeedItem[] }[] {
  const out: { key: string; day: string; title: string; data: FeedItem[] }[] = []
  for (const x of items) {
    const last = out.at(-1)
    if (last?.day === x.date) last.data.push(x)
    else out.push({ key: `${x.date}/${feedKey(x)}`, day: x.date, title: dayTitle(x.date, today), data: [x] })
  }
  return out
}

/** New kudos as one row per run, the run with the newest kudos first. */
export function kudosByRun(news: readonly NewKudos[]): { runId: string; people: Person[] }[] {
  const runs = new Map<string, Person[]>()
  for (const k of news) runs.set(k.runId, [...(runs.get(k.runId) ?? []), k.person])
  return [...runs].map(([runId, people]) => ({ runId, people }))
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?'

/** "A" · "A and B" · "A, B and 2 others". The same person twice counts once. */
export function names(people: readonly Person[]): string {
  const list = [...new Map(people.map(p => [p.id, p.name])).values()]
  if (list.length < 3) return list.join(' and ')
  const rest = list.length - 2
  return `${list[0]}, ${list[1]} and ${rest} other${rest === 1 ? '' : 's'}`
}

/** A run id alone isn't unique across people. */
export const feedKey = (x: Pick<FeedItem, 'owner' | 'id'>) => `${x.owner}/${x.id}`

/** Next page added; a run already shown isn't repeated. */
export function mergeFeed(shown: readonly FeedItem[], page: readonly FeedItem[]): FeedItem[] {
  const have = new Set(shown.map(feedKey))
  return [...shown, ...page.filter(x => !have.has(feedKey(x)))]
}

/** My kudos on / off; no change when it already is. */
export const withKudos = <T extends FeedItem>(x: T, on: boolean): T => (x.mine === on ? x : { ...x, mine: on, kudos: x.kudos + (on ? 1 : -1) })

/** A friend's run in the shape the splits / steps tables take. Never goes into the run store. */
export const asRun = (f: FriendRun): Run => ({
  id: f.id, healthkitUuid: '', typeId: null, name: f.name ?? '', date: f.date, startedAt: f.startedAt,
  distanceKm: f.distanceKm, timeSec: f.timeSec, avgHr: f.avgHr ?? null, maxHr: f.maxHr ?? null, minHr: f.minHr ?? null,
  elevGain: f.elevGain ?? null, cadence: f.cadence ?? null, strideM: f.strideM ?? null, calories: null,
  source: 'apple_health', notes: f.notes ?? null, segments: f.segments ?? null, splits: f.splits ?? [], splitsMi: f.splitsMi ?? null,
  weather: null, hrHist: null, hrCurve: f.hrCurve ?? null, needsType: false, shoeId: null, subType: f.subType ?? null, photo: f.photo ?? null,
})
