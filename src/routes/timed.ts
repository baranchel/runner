// A route with times, made small enough to upload for a coach. Pure. Check: node src/routes/timed.check.ts
import { FINE, simplify, simplifyAt, type Pt } from './route.ts'
import type { Fix } from './track.ts'

/** What one run's times look like on the server: whole numbers, each point as steps from the one before. */
export interface Packed { sec: number; pts: number[]; gaps: number[] }   // sec = active time of the run; pts = x, y, s, x, y, s…; gaps = points after a pause
/** What the live map needs: the line, and the time at its points. */
export interface Timed { line: Pt[]; fixes: Fix[]; sec: number }

const EVERY = 10   // s between points where the route is straight

/** Fewer points, the same route: the ends, both sides of every pause, the shape, and a point at least every EVERY seconds. */
export function thin(fixes: readonly Fix[]): Fix[] {
  // recorded during a pause (the active time stands still): left out, but the pause itself is kept
  const run: Fix[] = []
  let gap = false
  for (const f of fixes) {
    gap ||= !!f.gap
    if (run.length && f.sec <= run[run.length - 1].sec) continue
    run.push({ ...f, gap })
    gap = false
  }
  if (run.length < 3) return run
  const keep = simplifyAt(run.map((f): Pt => [f.x, f.y]), FINE)
  run.forEach((f, i) => { if (f.gap && i) { keep.add(i - 1); keep.add(i) } })
  let last = 0
  for (let i = 1; i < run.length; i++) {
    if (!keep.has(i) && run[Math.min(i + 1, run.length - 1)].sec - run[last].sec > EVERY) keep.add(i)
    if (keep.has(i)) last = i
  }
  return run.filter((_, i) => keep.has(i))
}

export function pack(t: Pick<Timed, 'fixes' | 'sec'>): Packed {
  const pts: number[] = [], gaps: number[] = []
  let x = 0, y = 0, s = 0
  thin(t.fixes).forEach((f, i) => {
    const sec = Math.round(f.sec)
    pts.push(f.x - x, f.y - y, sec - s)
    if (f.gap) gaps.push(i)
    x = f.x; y = f.y; s = sec
  })
  return { sec: Math.round(t.sec), pts, gaps }
}

const numbers = (v: unknown): v is number[] => Array.isArray(v) && v.every(Number.isFinite)

/** null = none, or not readable: the map then shows the plain line. */
export function unpack(p: unknown): Timed | null {
  const { sec, pts, gaps } = (p ?? {}) as Packed
  if (!Number.isFinite(sec) || !numbers(pts) || !numbers(gaps) || pts.length < 6) return null
  const after = new Set(gaps), fixes: Fix[] = []
  let x = 0, y = 0, s = 0
  for (let i = 0; i + 2 < pts.length; i += 3) fixes.push({ x: (x += pts[i]), y: (y += pts[i + 1]), sec: (s += pts[i + 2]), gap: after.has(i / 3) })
  return { line: fixes.map((f): Pt => [f.x, f.y]), fixes, sec }
}

const MAX_POINTS = 1500   // about 35 KB; a normal run has 20 to 400. The server refuses a line over 100 KB

/** The saved line, small enough to send: hours on one spot (a treadmill recorded as an outdoor run) keep nearly every point. */
export function capped(line: Pt[]): Pt[] {
  let out = line
  for (let tol = FINE; out.length > MAX_POINTS; tol *= 1.5) out = simplify(line, tol)
  return out
}

/** A line from the server, or null: another person's phone made it, and a broken one must not stop the screen. */
export const asLine = (v: unknown): Pt[] | null =>
  Array.isArray(v) && v.length > 1 && v.every(p => numbers(p) && p.length === 2) ? v as Pt[] : null
