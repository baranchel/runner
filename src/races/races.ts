// RA-67 / RA-68: what the calendar shows. Pure. Check: node src/races/races.check.ts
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
export interface Shown { races: readonly Race[]; mine: readonly Mine[]; invited: readonly Race[]; runs: readonly R[]; today: string; now: number }

export const monthOf = (date: string): string => date.slice(0, 7)
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number), i = y * 12 + m - 1 + n
  return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`
}

/** Six weeks, so the page always has the same height. null = a day of another month. */
export function month(ym: string, d: Shown, ws: WeekStart): (Cell | null)[] {
  const first = `${ym}-01`, [y, m] = ym.split('-').map(Number)
  const lead = daysIntoWeek(new Date(y, m - 1, 1, 12), ws), days = new Date(y, m, 0, 12).getDate()
  const own = d.mine.filter(x => monthOf(x.date) === ym), taken = new Set(d.mine.map(x => x.race?.id))
  const invited = d.invited.filter(r => monthOf(r.date) === ym && !taken.has(r.id)), asked = new Set(invited.map(r => r.id))
  const others = d.races.filter(r => monthOf(r.date) === ym && r.date >= d.today && !r.cancelled && !taken.has(r.id) && !asked.has(r.id))
  const runs = d.runs.filter(r => r.distanceKm > 0 && monthOf(r.date) === ym)
  return Array.from({ length: 42 }, (_, i) => {
    const day = i - lead + 1
    if (day < 1 || day > days) return null
    const date = addDays(first, day - 1), on = (x: { date: string }) => x.date === date
    const a = own.filter(on), b = invited.filter(on), c = others.filter(on), ran = runs.filter(on), n = a.length + b.length + c.length
    const best = a.find(x => x.row.status === 'signed') ?? a[0]
    const tile: Tile | null = best ? { kind: 'mine', code: best.code, signed: best.row.status === 'signed' }
      : b.length ? { kind: 'invited', code: b[0].code }
      : ran.length ? { kind: 'run', km: ran.reduce((s, r) => s + r.distanceKm, 0), typeId: ran.reduce((x, r) => (r.distanceKm > x.distanceKm ? r : x)).typeId ?? null }
      : c.length ? { kind: 'race', code: c[0].code } : null
    return { date, day, tile, more: tile?.kind === 'run' ? n : Math.max(0, n - 1) }
  })
}

/** The big number over the page. */
export type Top = { kind: 'km'; km: number; runs: number } | { kind: 'left'; left: Left; name: string } | { kind: 'races'; n: number }
export function top(ym: string, d: Shown): Top {
  if (ym <= monthOf(d.today)) {
    const runs = d.runs.filter(r => monthOf(r.date) === ym)
    return { kind: 'km', km: runs.reduce((s, r) => s + r.distanceKm, 0), runs: runs.length }
  }
  const next = coming(d.mine, d.now)[0], l = next && leftTo(next, d.now)
  if (l) return { kind: 'left', left: l, name: next.name }
  return { kind: 'races', n: d.races.filter(r => monthOf(r.date) === ym && !r.cancelled).length }
}
