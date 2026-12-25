// Consistency heatmap (spec §6): one square per day, coloured by km. Pure, nothing stored.
// Check: node src/heatmap/heatmap.check.ts
import { addDays } from '../insights/summary.ts'
import { weekStartDate, type WeekStart } from '../utils/units.ts'

export type View = 'month' | '20w' | 'year'
export const VIEWS: readonly { key: View; label: string }[] = [
  { key: 'month', label: 'Month' }, { key: '20w', label: '20 weeks' }, { key: 'year', label: 'Year' },
]
const WEEKS = { '20w': 20, year: 53 }

type R = { date: string; distanceKm: number; typeId?: string | null }
/** typeId = the type of the day's longest run (RA-64); runs = how many that day. */
export interface Day { date: string; km: number; runs: number; typeId: string | null; level: 0 | 1 | 2 | 3 | 4; col: number; row: number; future: boolean }
export interface Heat {
  days: Day[]
  cols: number
  rows: number
  months: { col: number; month: number }[]   // first column of each month (week views); month = 0..11
  stats: { weeks: number; longestKm: number; daysRun: number }
}

/** Month = this calendar month, a row per week. The others = weeks up to today, a column per week. */
export function heat(runs: readonly R[], view: View, today: string, ws: WeekStart): Heat {
  const isMonth = view === 'month'
  const from = isMonth ? today.slice(0, 8) + '01' : addDays(weekStartDate(today, ws), -7 * (WEEKS[view] - 1))
  const to = isMonth ? addDays(addDays(from, 31).slice(0, 8) + '01', -1) : today

  const kmOn = new Map<string, number>(), ran = new Map<string, { n: number; longest: R }>()
  let longestKm = 0
  for (const r of runs) if (r.distanceKm > 0 && r.date >= from && r.date <= to) {
    kmOn.set(r.date, (kmOn.get(r.date) ?? 0) + r.distanceKm)
    const on = ran.get(r.date)
    ran.set(r.date, { n: (on?.n ?? 0) + 1, longest: on && on.longest.distanceKm >= r.distanceKm ? on.longest : r })
    longestKm = Math.max(longestKm, r.distanceKm)
  }
  // Levels are quarters of the days shown: the top quarter is the darkest. Equal days get the same level.
  const sorted = [...kmOn.values()].sort((a, b) => a - b)
  const level = (km: number) => Math.ceil(4 * sorted.filter(x => x <= km).length / sorted.length) as Day['level']

  const days: Day[] = []
  const months: Heat['months'] = []
  let week = 0
  for (let d = from, i = 0; d <= to; d = addDays(d, 1), i++) {
    const dow = daysFrom(weekStartDate(d, ws), d)
    if (i > 0 && dow === 0) week++
    const month = Number(d.slice(5, 7)) - 1
    if (!isMonth && months[months.length - 1]?.month !== month) months.push({ col: week, month })
    const km = kmOn.get(d) ?? 0
    days.push({ date: d, km, runs: ran.get(d)?.n ?? 0, typeId: ran.get(d)?.longest.typeId ?? null, level: kmOn.has(d) ? level(km) : 0, col: isMonth ? dow : week, row: isMonth ? week : dow, future: d > today })
  }

  return {
    days, months, cols: isMonth ? 7 : week + 1, rows: isMonth ? week + 1 : 7,
    stats: { weeks: weeksInARow(runs, from, to < today ? to : today, ws), longestKm, daysRun: kmOn.size },
  }
}

const daysFrom = (a: string, b: string) => { let n = 0; for (let d = a; d < b; d = addDays(d, 1)) n++; return n }

/** Longest row of weeks with a run, among the weeks that touch the view. */
function weeksInARow(runs: readonly R[], from: string, to: string, ws: WeekStart): number {
  const ran = new Set(runs.map(r => weekStartDate(r.date, ws)))
  let best = 0, now = 0
  for (let w = weekStartDate(from, ws); w <= to; w = addDays(w, 7)) best = Math.max(best, (now = ran.has(w) ? now + 1 : 0))
  return best
}

export interface Layout { cw: number; ch: number; gap: number; top: number; height: number }
/** Cell sizes that fill `width`. `top` = the row of letters or month names above the grid. */
export function layout(h: Pick<Heat, 'cols' | 'rows'>, view: View, width: number): Layout {
  const gap = view === 'month' ? 4 : view === '20w' ? 3 : 1, top = 18
  const cw = (width - (h.cols - 1) * gap) / h.cols, ch = view === 'month' ? 34 : cw
  return { cw, ch, gap, top, height: top + h.rows * ch + (h.rows - 1) * gap }
}

/** The day under a tap. Squares are small, so a day with a run within a fingertip (22 pt) wins; else the day itself. */
export function pick(days: readonly Day[], l: Layout, x: number, y: number): Day | null {
  let run: Day | null = null, near = 22, hit: Day | null = null
  for (const d of days) {
    if (d.future) continue
    const x0 = d.col * (l.cw + l.gap), y0 = l.top + d.row * (l.ch + l.gap)
    const dx = Math.max(x0 - x, 0, x - x0 - l.cw), dy = Math.max(y0 - y, 0, y - y0 - l.ch), dist = Math.hypot(dx, dy)
    if (dist <= l.gap) { if (!hit || dist === 0) hit = d }
    if (d.km > 0 && dist < near) { run = d; near = dist }
  }
  // big squares (Month): what you tap is what you get
  return l.cw >= 22 && hit ? hit : run ?? hit
}
