// RA-67 / RA-68: what the calendar shows. Pure. Check: node src/races/races.check.ts
import type { Person } from '../friends/friends.ts'
import { addDays } from '../insights/summary.ts'
import { fmtDistance, parseMMSS } from '../utils/format.ts'
import { daysIntoWeek, type DistUnit, type WeekStart } from '../utils/units.ts'
import { dayOver, left, moment, type Left } from './countdown.ts'

export interface Dist { km: number; start: string | null; date?: string }   // 'HH:MM', the race's own time; date = when it isn't run on the race's day
/** A row of the shared table `races`. */
export interface Race {
  id: string; name: string; date: string; confirmed: boolean; city: string | null; code: string
  country: string; country_name: string; tz: string; surface: 'road' | 'trail' | null
  distances: Dist[]; website: string | null; photo: string | null; photo_credit: string | null; cancelled: boolean
}
export type Status = 'interested' | 'signed'
/** A row of `my_races`. name … website only for a race added by hand (race_id null). */
export interface MyRaceRow {
  id: string; race_id: string | null; status: Status; distance_km: number | null; target_sec: number | null
  run_id: string | null; no_run: boolean; added_at: string
  name: string | null; date: string | null; city: string | null; start_time: string | null; website: string | null
}
/** My race with everything a screen needs. With a race_id the facts come from the table, so a date that moves there moves here. */
export interface Mine {
  row: MyRaceRow; race: Race | null; name: string; date: string; city: string | null; code: string
  tz: string | null; start: string | null; confirmed: boolean; cancelled: boolean
}

/** Added by hand: the first three letters of the city, or of the name. */
export const codeOf = (name: string, city: string | null): string =>
  [city, name].map(t => (t ?? '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase()).find(Boolean) ?? 'RUN'

/** By date. The same race twice (two phones offline) shows once, as first added. */
export function mine(rows: readonly MyRaceRow[], races: readonly Race[]): Mine[] {
  const table = new Map(races.map(r => [r.id, r])), seen = new Set<string>(), out: Mine[] = []
  for (const row of [...rows].sort((a, b) => a.added_at.localeCompare(b.added_at))) {
    if (row.race_id == null) {
      if (row.name && row.date) out.push({ row, race: null, name: row.name, date: row.date, city: row.city, code: codeOf(row.name, row.city), tz: null, start: row.start_time, confirmed: true, cancelled: false })
      continue
    }
    const race = table.get(row.race_id)
    if (!race || seen.has(race.id)) continue
    seen.add(race.id)
    const dist = race.distances.find(d => d.km === row.distance_km)
    out.push({ row, race, name: race.name, date: dist?.date ?? race.date, city: race.city, code: race.code, tz: race.tz, start: dist?.start ?? null, confirmed: race.confirmed, cancelled: race.cancelled })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

/** The races the countdown goes through, first to last. */
export const coming = (list: readonly Mine[], now: number): Mine[] =>
  list.filter(m => m.row.status === 'signed' && !m.cancelled && !dayOver(m.date, m.tz, now))
/** null = it has started. */
export const leftTo = (m: Mine, now: number): Left | null => left(moment(m.date, m.start, m.tz), now)

const ASK_DAYS = 14, NEAR = 0.1
/** The run that was probably this race: asked for two weeks from the day after it, until the user answers. */
export function guessRun<T extends { date: string; distanceKm: number }>(m: Mine, runs: readonly T[], now: number): T | null {
  const km = m.row.distance_km
  if (m.row.status !== 'signed' || m.cancelled || m.row.run_id || m.row.no_run || !dayOver(m.date, m.tz, now) || dayOver(addDays(m.date, ASK_DAYS), m.tz, now)) return null
  return runs.filter(r => r.date === m.date && r.distanceKm > 0 && (km == null || Math.abs(r.distanceKm - km) <= km * NEAR + 1e-9))
    .reduce<T | null>((best, r) => (best && best.distanceKm >= r.distanceKm ? best : r), null)
}

/** photo_credit = "Name, CC BY-SA 4.0 https://source": the text, and the page it opens. */
export function creditOf(credit: string): { text: string; url: string | null } {
  const m = /^(.*\S)\s+(https:\/\/\S+)$/.exec(credit)
  return m ? { text: m[1], url: m[2] } : { text: credit, url: null }
}

// ─── Friends (RA-68) ─────────────────────────────────────────────────────────

/** What races_home() sends. An invitation I haven't answered; name … start only for a race its inviter added by hand. km = the inviter's distance. */
export interface Invite {
  entry: string; person: Person; raceId: string | null; km: number | null
  name: string | null; date: string | null; city: string | null; start: string | null
}
/** Someone who runs one of my races with me, whoever added whom. mine = my own row. */
export interface Runner { mine: string; raceId: string | null; person: Person; state: 'open' | 'in' | 'out'; status: Status | null; km: number | null }
export interface RacesHome { invites: Invite[]; people: Runner[] }

/** A race friends added me to. entry = the invitation to answer: one answer counts for everyone who added me to it. */
export interface Invited { entry: string; race: Race | null; name: string; date: string; city: string | null; code: string; tz: string | null; start: string | null; km: number | null; people: Person[] }
const keyOf = (raceId: string | null, name: string, date: string) => raceId ?? `${name}|${date}`
/** By date, one per race; a race by hand is the same one when name and date are (it can come from two friends). Without those that are over, cancelled, or mine already. */
export function invited(invites: readonly Invite[], races: readonly Race[], own: readonly Mine[], now: number): Invited[] {
  const table = new Map(races.map(r => [r.id, r])), taken = new Set(own.map(m => keyOf(m.race?.id ?? null, m.name, m.date))), out = new Map<string, Invited>()
  for (const i of invites) {
    const race = i.raceId ? table.get(i.raceId) ?? null : null, name = race?.name ?? i.name, date = race?.date ?? i.date
    if (!name || !date || (i.raceId && (!race || race.cancelled)) || taken.has(keyOf(i.raceId, name, date)) || dayOver(date, race?.tz ?? null, now)) continue
    const key = keyOf(i.raceId, name, date), same = out.get(key)
    if (same) same.people.push(i.person)
    else out.set(key, { entry: i.entry, race, name, date, city: race ? race.city : i.city, code: race?.code ?? codeOf(name, i.city), tz: race?.tz ?? null, start: race ? null : i.start, km: i.km, people: [i.person] })
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date))
}

const RANK = { in: 0, open: 1, out: 2 }
/** Everyone in a race of mine, each once: running first, then who hasn't answered, then who isn't running. */
export function runnersOf(m: Mine, people: readonly Runner[]): Runner[] {
  const best = new Map<string, Runner>()
  for (const p of people) {
    if (p.mine !== m.row.id && !(m.race && p.raceId === m.race.id)) continue   // the race's id too: the same race can be there twice
    const was = best.get(p.person.id)
    if (!was || RANK[p.state] < RANK[was.state]) best.set(p.person.id, p)
  }
  return [...best.values()].sort((a, b) => RANK[a.state] - RANK[b.state])
}
/** "Signed up · Marathon" · "Interested" · "Not answered yet" · "Not running". */
export const runnerText = (r: Runner, u: DistUnit): string =>
  r.state === 'open' ? 'Not answered yet' : r.state === 'out' ? 'Not running'
    : r.status === 'interested' ? 'Interested' : ['Signed up', r.km && distName(r.km, u)].filter(Boolean).join(' · ')

// ─── The race page ───────────────────────────────────────────────────────────

/** "06:45" → 6.75. */
const hourOf = (start: string): number => Number(start.slice(0, 2)) + Number(start.slice(3)) / 60
export type Sky = 'night' | 'dawn' | 'day' | 'dusk'
/** The light at the start of a race; day while the start isn't known. */
export function skyOf(start: string | null): Sky {
  const h = start ? hourOf(start) : 12
  return h < 5.5 || h >= 20.5 ? 'night' : h < 7.25 ? 'dawn' : h < 17.5 ? 'day' : 'dusk'
}
// ─── Words and the form ──────────────────────────────────────────────────────

/** "Marathon" · "Half marathon" · "10 km". */
export const distName = (km: number, u: DistUnit): string =>
  Math.abs(km - 42.195) < 0.05 ? 'Marathon' : Math.abs(km - 21.0975) < 0.05 ? 'Half marathon' : fmtDistance(km, u)
// The distance filter of the calendar. A race belongs to every group it has a distance of.
export const GROUPS = ['5', '10', 'half', 'marathon', 'ultra', 'other'] as const
export type Group = typeof GROUPS[number]
export const groupOf = (km: number): Group =>
  Math.abs(km - 5) <= 0.15 ? '5' : Math.abs(km - 10) <= 0.15 ? '10' : Math.abs(km - 21.0975) <= 0.15 ? 'half' : Math.abs(km - 42.195) <= 0.25 ? 'marathon' : km > 42.195 ? 'ultra' : 'other'
export const groupName = (g: Group, u: DistUnit): string =>
  ({ 5: distName(5, u), 10: distName(10, u), half: 'Half marathon', marathon: 'Marathon', ultra: 'Ultra', other: 'Other' })[g]
/** km = the distance of a race by hand. null = no filter. */
export const inGroup = (g: Group | null, race: Race | null, km: number | null): boolean =>
  !g || (race ? race.distances.some(d => groupOf(d.km) === g) : km != null && groupOf(km) === g)

/** "83 days" · "5 hours" · "12 minutes". */
export const inWords = (l: Left): string => {
  const [n, w] = l.days ? [l.days, 'day'] : l.h ? [l.h, 'hour'] : [Math.max(1, l.m), 'minute']
  return `${n} ${w}${n === 1 ? '' : 's'}`
}
/** "3:45:00", "25:00", or "3:45" for a marathon: minutes and seconds only where someone could run that fast. '' = none, null = wrong. */
export function parseTarget(text: string, km: number | null): number | '' | null {
  if (!text.trim()) return ''
  const sec = parseMMSS(text)
  if (!sec) return null
  return km && text.trim().split(':').length === 2 && sec / km < 120 ? sec * 60 : sec
}
/** "race.com" → "https://race.com"; '' = none, null = not an address. */
export function parseSite(text: string): string | null {
  const t = text.trim()
  if (!t) return ''
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`
  return /^https?:\/\/[^\s/.]+(\.[^\s/.]+)+(\/\S*)?$/i.test(url) && url.length <= 300 ? url : null
}

// ─── The page of a month ─────────────────────────────────────────────────────

export type Tile =
  | { kind: 'mine'; code: string; signed: boolean }
  | { kind: 'invited'; code: string }
  | { kind: 'run'; km: number; typeId: string | null }   // the day's distance, the type of its longest run
  | { kind: 'race'; code: string }
export interface Cell { date: string; day: number; tile: Tile | null; more: number }   // more = other races that day
type R = { date: string; distanceKm: number; typeId?: string | null }
export interface Shown { races: readonly Race[]; mine: readonly Mine[]; invited: readonly Invited[]; runs: readonly R[]; today: string; now: number }

export const monthOf = (date: string): string => date.slice(0, 7)
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number), i = y * 12 + m - 1 + n
  return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`
}

/** For "Go to month": from this month on one by one, the past by year, last year first. */
export function monthList(min: string, max: string, now: string): { ahead: string[]; past: { year: string; months: string[] }[] } {
  const all: string[] = []
  for (let m = min; m <= max; m = addMonths(m, 1)) all.push(m)
  const before = all.filter(m => m < now), years = [...new Set(before.map(m => m.slice(0, 4)))].reverse()
  return { ahead: all.filter(m => m >= now), past: years.map(year => ({ year, months: before.filter(m => m.startsWith(year)) })) }
}

/** Six weeks, so the page always has the same height. null = a day of another month. */
export function month(ym: string, d: Shown, ws: WeekStart): (Cell | null)[] {
  const first = `${ym}-01`, [y, m] = ym.split('-').map(Number)
  const lead = daysIntoWeek(new Date(y, m - 1, 1, 12), ws), days = new Date(y, m, 0, 12).getDate()
  const own = d.mine.filter(x => monthOf(x.date) === ym), taken = new Set(d.mine.map(x => x.race?.id))
  const added = d.invited.filter(r => monthOf(r.date) === ym), asked = new Set(added.map(r => r.race?.id))
  const others = d.races.filter(r => monthOf(r.date) === ym && r.date >= d.today && !r.cancelled && !taken.has(r.id) && !asked.has(r.id))
  const runs = d.runs.filter(r => r.distanceKm > 0 && monthOf(r.date) === ym)
  return Array.from({ length: 42 }, (_, i) => {
    const day = i - lead + 1
    if (day < 1 || day > days) return null
    const date = addDays(first, day - 1), on = (x: { date: string }) => x.date === date
    const a = own.filter(on), b = added.filter(on), c = others.filter(on), ran = runs.filter(on), n = a.length + b.length + c.length
    const best = a.find(x => x.row.status === 'signed') ?? a[0]
    const tile: Tile | null = best ? { kind: 'mine', code: best.code, signed: best.row.status === 'signed' }
      : b.length ? { kind: 'invited', code: b[0].code }
      : ran.length ? { kind: 'run', km: ran.reduce((s, r) => s + r.distanceKm, 0), typeId: ran.reduce((x, r) => (r.distanceKm > x.distanceKm ? r : x)).typeId ?? null }
      : c.length ? { kind: 'race', code: c[0].code } : null
    return { date, day, tile, more: tile?.kind === 'run' ? n : Math.max(0, n - 1) }
  })
}

/** The big number over the page. ran = what I ran so far, in this month only. */
export type Ran = { km: number; runs: number }
export type Top = { kind: 'km' } & Ran | ({ kind: 'left'; left: Left; name: string } | { kind: 'races'; n: number }) & { ran?: Ran }
/** A past month: what I ran. This one and later: the time to my next race from that month on, or how many races are still to come in it. */
export function top(ym: string, d: Shown): Top {
  const now = monthOf(d.today), runs = d.runs.filter(r => monthOf(r.date) === ym), all: Ran = { km: runs.reduce((s, r) => s + r.distanceKm, 0), runs: runs.length }
  if (ym < now) return { kind: 'km', ...all }
  const ran = ym === now && all.km > 0 ? { ran: all } : {}
  for (const m of coming(d.mine, d.now)) {
    const l = monthOf(m.date) >= ym ? leftTo(m, d.now) : null   // null: before this month, or started already
    if (l) return { kind: 'left', left: l, name: m.name, ...ran }
  }
  return { kind: 'races', n: d.races.filter(r => monthOf(r.date) === ym && r.date >= d.today && !r.cancelled).length, ...ran }
}
