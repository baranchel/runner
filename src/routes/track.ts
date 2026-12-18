// A run's route with time and distance at every point, for the live map. Pure. Check: node src/routes/track.check.ts
// The distance is Apple's: the GPS line is bent through the saved splits, so the map agrees with the Splits table.
import type { Pt } from './route.ts'

interface Spot { x: number; y: number; sec: number }
/** A recorded point: place in WORLD units, active seconds since the start (pauses left out). gap = a pause lies between it and the point before. */
export interface Fix extends Spot { gap?: boolean }
export interface TrackPt extends Spot { km: number }
/** Never empty; sec and km never go down, from 0 to the end of the last split. */
export type Track = readonly TrackPt[]
type Split = { km: number; timeSec: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The point where `key` reaches `v` (clamped to the ends). */
function reach<T extends Spot>(p: readonly T[], key: keyof T & string, v: number): T {
  const get = (q: T) => q[key] as number
  let lo = 0, hi = p.length - 1
  if (v <= get(p[0])) return p[0]
  if (v >= get(p[hi])) return p[hi]
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (get(p[m]) < v) lo = m; else hi = m }
  const a = p[lo], b = p[hi], t = (v - get(a)) / (get(b) - get(a))
  return Object.fromEntries(Object.keys(a).map(k => [k, mix(a[k as keyof T] as number, b[k as keyof T] as number, t)])) as unknown as T
}
export const atSec = (t: Track, sec: number) => reach(t, 'sec', sec)
export const atKm = (t: Track, km: number) => reach(t, 'km', km)
export const endOf = (t: Track) => t[t.length - 1]

const CLOCK_TOL = 5   // s: rounded splits drift a little; more = splits from samples, which lose the gaps between samples

/** `activeSec` = the run's active time. null = no splits or too few points: the map then shows the plain route only. */
export function toTrack(fixes: readonly Fix[], splits: readonly Split[], activeSec: number): Track | null {
  const total = splits.reduce((n, s) => n + s.timeSec, 0)
  const clock = Math.abs(total - activeSec) > CLOCK_TOL ? total / activeSec : 1
  const raw: (Spot & { gps: number })[] = []
  let gps = 0, before: Fix | null = null
  for (const f of fixes) {
    if (before && !f.gap) gps += Math.hypot(f.x - before.x, f.y - before.y)   // walking during a pause is not running
    before = f
    const last = raw[raw.length - 1], sec = f.sec * clock
    if (!last || sec > last.sec) raw.push({ x: f.x, y: f.y, sec, gps })   // else recorded during a pause
  }
  if (raw.length < 2) return null
  // GPS that starts late or stops early: the runner moved all the same, at the usual pace, not standing still
  const a = raw[0], z = raw[raw.length - 1], rate = (z.gps - a.gps) / (z.sec - a.sec)
  if (a.sec > 0) raw.unshift({ ...a, sec: 0, gps: a.gps - a.sec * rate })
  if (z.sec < total) raw.push({ ...z, sec: total, gps: z.gps + (total - z.sec) * rate })
  const out: TrackPt[] = [{ x: raw[0].x, y: raw[0].y, sec: 0, km: 0 }]
  let i = 0
  for (const s of splits) {
    const a = out[out.length - 1], sec = a.sec + s.timeSec
    if (s.km <= a.km || s.timeSec <= 0) continue
    const from = reach(raw, 'sec', a.sec).gps, to = reach(raw, 'sec', sec)
    const km = (gps: number, at: number) =>   // no GPS movement in this split: even pace
      mix(a.km, s.km, to.gps > from ? (gps - from) / (to.gps - from) : (at - a.sec) / s.timeSec)
    for (; i < raw.length && raw[i].sec < sec; i++)
      if (raw[i].sec > a.sec) out.push({ x: raw[i].x, y: raw[i].y, sec: raw[i].sec, km: km(raw[i].gps, raw[i].sec) })
    out.push({ x: to.x, y: to.y, sec, km: s.km })
  }
  return out.length > 1 ? out : null
}

/** The line between two distances, both ends included. */
export function slice(t: Track, from: number, to: number): Pt[] {
  const a = atKm(t, from), b = atKm(t, to)
  let i = 0, hi = t.length   // first point after `from`
  while (i < hi) { const m = (i + hi) >> 1; if (t[m].km > from) hi = m; else i = m + 1 }
  const out: Pt[] = [[a.x, a.y]]
  for (; i < t.length && t[i].km < to; i++) out.push([t[i].x, t[i].y])
  out.push([b.x, b.y])
  return out
}

/** A marker at every full km (link 1) or mile; none right at the end, where the end dot is. */
export function markers(t: Track, link: number): { n: number; x: number; y: number }[] {
  const out = []
  for (let n = 1; n * link < endOf(t).km - 0.02; n++) { const p = atKm(t, n * link); out.push({ n, x: p.x, y: p.y }) }
  return out
}

const WINDOW = 0.2   // km: GPS pace jumps from second to second
/** Seconds per km around a point. */
export function paceAt(t: Track, km: number): number {
  const end = endOf(t).km, from = Math.max(0, Math.min(km - WINDOW / 2, end - WINDOW)), to = Math.min(end, from + WINDOW)
  return (atKm(t, to).sec - atKm(t, from).sec) / (to - from)
}

export const SHADES = 5
const STEP = 0.05, MIN_SPREAD = 30   // km; s/km: an even run must look even
/** The route in pieces of one shade, 0 = slowest. slow / fast = the paces at the ends of the scale. */
export function paceShades(t: Track): { slow: number; fast: number; pieces: { from: number; to: number; shade: number }[] } {
  const end = endOf(t).km, n = Math.max(1, Math.round(end / STEP))
  const paces = Array.from({ length: n }, (_, i) => paceAt(t, (i + 0.5) * end / n))
  const sorted = [...paces].sort((a, b) => a - b), pick = (q: number) => sorted[Math.round(q * (n - 1))]
  let fast = pick(0.05), slow = pick(0.95)
  const short = MIN_SPREAD - (slow - fast)
  if (short > 0) { fast -= short / 2; slow += short / 2 }
  const pieces: { from: number; to: number; shade: number }[] = []
  paces.forEach((p, i) => {
    const shade = Math.min(SHADES - 1, Math.max(0, Math.floor((slow - p) / (slow - fast) * SHADES)))
    const last = pieces[pieces.length - 1], to = (i + 1) * end / n
    if (last?.shade === shade) last.to = to; else pieces.push({ from: i * end / n, to, shade })
  })
  return { slow, fast, pieces }
}

const SAME_PASS = 0.05   // km: leaving the circle for a moment is still the same pass
/** Every time the runner passed within `tol` of a place (WORLD units), in order: the closest moment, and from when to when. */
export function passes(t: Track, x: number, y: number, tol: number): { sec: number; from: number; to: number }[] {
  const out: { sec: number; from: number; to: number; d: number; km: number }[] = []
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1], b = t[i], dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy
    const u = len ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0
    const d = Math.hypot(x - mix(a.x, b.x, u), y - mix(a.y, b.y, u))
    if (d > tol) continue
    const last = out[out.length - 1], sec = mix(a.sec, b.sec, u)
    if (last && a.km - last.km < SAME_PASS) { last.km = b.km; last.to = b.sec; if (d < last.d) { last.d = d; last.sec = sec } }
    else out.push({ sec, from: a.sec, to: b.sec, d, km: b.km })
  }
  return out
}

/** The moment a tap shows, or null (not on the route). A tap where the dot already is shows the next pass. */
export function tapped(t: Track, x: number, y: number, tol: number, shown: number | null): number | null {
  const all = passes(t, x, y, tol)
  if (!all.length) return null
  if (shown == null) return all[0].sec
  const dot = atSec(t, shown)
  if (Math.hypot(dot.x - x, dot.y - y) > tol) return all[0].sec
  return all[(all.findIndex(p => shown >= p.from && shown <= p.to) + 1) % all.length].sec   // a finger never hits the same spot twice
}

/** Heart rate at a moment, from the saved chart line (80 slices of the run). */
export function hrAt(curve: readonly (readonly [number, number])[] | null, t: Track, sec: number): number | null {
  if (!curve?.length) return null
  const [lo, hi] = curve[Math.min(curve.length - 1, Math.floor(sec / endOf(t).sec * curve.length))]
  return Math.round((lo + hi) / 2)
}
