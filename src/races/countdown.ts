// RA-67: when a race starts, and what is left until then. Pure. Check: node src/races/countdown.check.ts

/** How far a time zone is ahead of UTC at a moment, in ms. */
function ahead(at: number, tz: string): number {
  const p: Record<string, number> = {}
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(at))) p[x.type] = Number(x.value)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(at / 1000) * 1000   // some engines say 24:00
}

/** The moment a race starts: its own local time, 00:00 when no start is known. tz null = this phone's (a race added by hand). */
export function moment(date: string, start: string | null, tz: string | null): number {
  const [y, m, d] = date.split('-').map(Number), [h, min] = (start ?? '00:00').split(':').map(Number)
  const here = () => new Date(y, m - 1, d, h, min).getTime()
  if (!tz) return here()
  try {
    const wall = Date.UTC(y, m - 1, d, h, min)
    const t = wall - ahead(wall - ahead(wall, tz), tz)   // twice: right across a clock change too
    return Number.isFinite(t) ? t : here()
  } catch { return here() }   // a zone this phone doesn't know
}

export interface Left { days: number; h: number; m: number; s: number }
/** null = it has started. */
export function left(to: number, now: number): Left | null {
  const t = Math.ceil((to - now) / 1000)
  return t <= 0 ? null : { days: Math.floor(t / 86400), h: Math.floor(t / 3600) % 24, m: Math.floor(t / 60) % 60, s: t % 60 }
}

const nextDay = (date: string) => new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10)
/** The race's day has ended where it is run. */
export const dayOver = (date: string, tz: string | null, now: number): boolean => now >= moment(nextDay(date), null, tz)
