// RA-37: the texts under badges and on podiums. Pure. Records follow the user's unit; badge names stay in km.
import { fmtDateFull, fmtDistance, fmtMMSS } from '../utils/format.ts'
import type { DistUnit } from '../utils/units.ts'
import type { Badge, RunBadge, Standing } from './badges.ts'

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** A value of this badge: "24:31", "32.10 km", "9 weeks", "112 km". */
export function fmtValue(b: Badge, v: number, u: DistUnit): string {
  switch (b.family) {
    case 'distance': return fmtMMSS(v)
    case 'longest': return b.key === 'longKm' ? fmtDistance(v, u) : fmtMMSS(v)
    case 'week': return count(v, 'week')
    case 'month': return count(v, 'month')
    case 'total': case 'monthKm': return fmtDistance(v, u)
  }
}

/** The line under a badge. */
export function underText(s: Standing, u: DistUnit): string {
  if (!s.earned) return s.progress == null ? 'locked' : `${Math.floor(s.progress)} / ${s.badge.n.toLocaleString('en-US')}`
  if (s.badge.family === 'total') return fmtDateFull(s.earned.date)
  if (s.badge.family === 'monthKm') return count(s.value, 'time')
  return fmtValue(s.badge, s.value, u)
}

/** Where the user stands now: "2 of 3 runs this week", "312 of 500 km". Goals are km, like the badge. null = nothing to show. */
export function progressText(s: Standing): string | null {
  if (s.progress == null) return null
  const { family, n } = s.badge, v = Math.floor(s.progress)   // 99.9 km is not 100 yet
  const when = family === 'week' ? ' this week' : family === 'total' ? '' : ' this month'
  const km = family === 'total' || family === 'monthKm'
  const amount = (x: number) => (km ? `${x.toLocaleString('en-US')} km` : count(x, 'run'))
  return v >= n ? `Reached${when}: ${amount(v)}` : `${v.toLocaleString('en-US')} of ${amount(n)}${when}`
}

const month = (iso: string) => { const [m, , y] = fmtDateFull(iso).split(/[ ,]+/); return `${m} ${y}` }
/** A podium period: "Oct 2026" for one month, else "Sep 28, 2026 – Nov 1, 2026". */
export function periodText(p: { from: string; to: string }): string {
  if (p.from === p.to) return fmtDateFull(p.from)   // one day of the heatmap
  const oneMonth = p.from.slice(0, 7) === p.to.slice(0, 7) && p.from.endsWith('-01') && Number(p.to.slice(8)) >= 28
  return oneMonth ? month(p.from) : `${fmtDateFull(p.from)} – ${fmtDateFull(p.to)}`
}

const ORD = ['1st', '2nd', '3rd'] as const
/** A row of the run screen's Achievements section: "First and fastest · 24:31", "2nd longest · 18.20 km", "Earned with this run". */
export function runBadgeText(b: RunBadge, u: DistUnit): string {
  if (b.place == null) return b.badge.family === 'distance' ? `Your first ${b.badge.name}` : 'Earned with this run'
  const best = b.badge.family === 'distance' ? 'fastest' : 'longest'
  const what = b.place > 1 ? `${ORD[b.place - 1]} ${best}` : b.earned && b.badge.family === 'distance' ? `First and ${best}` : `Your ${best}`
  return `${what} · ${fmtValue(b.badge, b.value, u)}`
}

/** The line under "New badge: …" / "New best: …" on the full-screen moment. */
export function momentText(s: Standing, u: DistUnit): string {
  const b = s.badge
  switch (b.family) {
    case 'distance': return `Your best time: ${fmtValue(b, s.value, u)}`
    case 'longest': return fmtValue(b, s.value, u)
    case 'week': return `${count(b.n, 'run')} in one week`
    case 'month': return `${count(b.n, 'run')} in one month`
    case 'total': return `${b.n.toLocaleString('en-US')} km since your first run`
    case 'monthKm': return `${b.n} km in one calendar month`
  }
}
