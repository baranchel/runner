// RA-69: what a year of running was, from the runs. Pure, nothing stored. Check: node src/recap/recap.check.ts
// Spec: docs/superpowers/specs/2026-12-25-year-recap-design.md. How it looks: cards.ts.
import { badgeOf, timeFor } from '../achievements/badges.ts'
import { BEST_KEYS } from '../healthkit/bests.ts'
import type { Run, RunType } from '../types/index.ts'

export const MIN_RUNS = 5          // a year with fewer has no recap
const MIN_TYPED = 10               // fewer runs with a type say nothing about a favorite
const MIN_TIMED = 10               // the same for the time of day
const MAX_TYPES = 7, MAX_BESTS = 4

export interface YearFacts {
  year: number
  running: boolean                 // the year isn't over
  km: number; runs: number; sec: number
  days: string[]                   // dates with a run
  each: number[]                   // km of every run, oldest first
  when: { hours: number[]; weekdays: number[]; timed: number } | null            // runs per hour 0..23 and per weekday (0 = Sunday), on this phone's clock
  more: { km: number; than: number } | null                                     // further than the year before, never less
  month: { best: number; km: number; all: number[]; running: boolean } | null   // best = 0..11
  longest: { id: string; km: number; sec: number; date: string }
  types: { list: { name: string; hue: number; n: number }[]; typed: number } | null
  bests: { name: string; sec: number; before: number | null }[]                 // the longest 4, short to long; before null = first time
  beaten: number                   // all new bests, also those not listed
}

const yearOf = (iso: string) => Number(iso.slice(0, 4))
const kmOf = (runs: readonly Run[]) => runs.reduce((a, r) => a + r.distanceKm, 0)
const startOf = (r: Run) => r.startedAt ?? r.date

/** Years with a recap, newest first; the current one too, so far. */
export function recapYears(runs: readonly Run[], today: string): { year: number; runs: number; km: number }[] {
  const by = new Map<number, { year: number; runs: number; km: number }>()
  for (const r of runs) {
    const year = yearOf(r.date), y = by.get(year) ?? { year, runs: 0, km: 0 }
    by.set(year, { year, runs: y.runs + 1, km: y.km + r.distanceKm })
  }
  return [...by.values()].filter(y => y.runs >= MIN_RUNS && y.year <= yearOf(today)).sort((a, b) => b.year - a.year)
}

/** The year Home offers: from Dec 26 to Jan 14. */
export function homeYear(today: string): number | null {
  const y = yearOf(today), day = today.slice(5)
  return day >= '12-26' ? y : day <= '01-14' ? y - 1 : null
}

/** null = no recap for this year. */
export function yearFacts(all: readonly Run[], types: Readonly<Record<string, RunType>>, year: number, today: string): YearFacts | null {
  if (!recapYears(all, today).some(y => y.year === year)) return null
  const sorted = [...all].sort((a, b) => startOf(a).localeCompare(startOf(b)))   // oldest first: a tie goes to the earlier run
  const runs = sorted.filter(r => yearOf(r.date) === year), last = sorted.filter(r => yearOf(r.date) === year - 1)
  const earlier = sorted.filter(r => yearOf(r.date) < year)
  const km = kmOf(runs), ahead = km - kmOf(last)

  const months = Array.from({ length: 12 }, (_, m) => kmOf(runs.filter(r => Number(r.date.slice(5, 7)) === m + 1)))
  const best = months.indexOf(Math.max(...months))
  const longest = runs.reduce((a, r) => (r.distanceKm > a.distanceKm ? r : a))

  const by = new Map<string, { name: string; hue: number; n: number; km: number }>()
  for (const r of runs) {
    const t = r.typeId ? types[r.typeId] : undefined
    if (!t) continue
    const x = by.get(t.id) ?? { name: t.name, hue: t.hue, n: 0, km: 0 }
    by.set(t.id, { ...x, n: x.n + 1, km: x.km + r.distanceKm })
  }
  const list = [...by.values()].sort((a, b) => b.n - a.n || b.km - a.km), typed = list.reduce((a, t) => a + t.n, 0)

  const fastest = (rs: readonly Run[], k: (typeof BEST_KEYS)[number]) => {
    const secs = rs.flatMap(r => timeFor(r, k) ?? [])
    return secs.length ? Math.min(...secs) : null
  }
  const bests = !earlier.length ? [] : BEST_KEYS.flatMap(k => {
    const sec = fastest(runs, k), before = fastest(earlier, k)
    return sec != null && (before == null || sec < before) ? [{ name: badgeOf('d' + k)!.name, sec, before }] : []
  })

  const hours = Array<number>(24).fill(0), weekdays = Array<number>(7).fill(0), timed = runs.filter(r => r.startedAt)
  for (const r of timed) {
    const d = new Date(r.startedAt!)
    hours[d.getHours()]++
    weekdays[d.getDay()]++
  }

  return {
    year, running: year === yearOf(today), km, runs: runs.length, sec: runs.reduce((a, r) => a + r.timeSec, 0),
    days: [...new Set(runs.map(r => r.date))],
    each: runs.map(r => r.distanceKm), when: timed.length < MIN_TIMED ? null : { hours, weekdays, timed: timed.length },
    more: last.length >= MIN_RUNS && ahead >= 0.1 ? { km: ahead, than: year - 1 } : null,
    month: months.filter(m => m > 0).length < 2 ? null
      : { best, km: months[best], all: months, running: today.slice(0, 7) === `${year}-${String(best + 1).padStart(2, '0')}` },
    longest: { id: longest.id, km: longest.distanceKm, sec: longest.timeSec, date: longest.date },
    types: typed < MIN_TYPED ? null : { list: list.slice(0, MAX_TYPES).map(({ name, hue, n }) => ({ name, hue, n })), typed },
    bests: bests.slice(-MAX_BESTS), beaten: bests.length,
  }
}
