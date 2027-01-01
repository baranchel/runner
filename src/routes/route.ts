// The GPS route of a run: simplified points and how they sit on a map picture. Pure.
// Check: node src/routes/route.check.ts. They can show where the user lives: see architecture.md → Routes for who gets them.

/** Web Mercator (what Apple Maps draws in), as whole units of 1 / WORLD of the map's width: about 0.6 m. */
export type Pt = [x: number, y: number]
export const WORLD = 2 ** 26
export interface Rect { x: number; y: number; w: number; h: number }   // shares of the world map, 0..1

export function project(lat: number, lon: number): Pt {
  const s = Math.sin(lat * Math.PI / 180)
  return [Math.round((lon / 360 + 0.5) * WORLD), Math.round((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * WORLD)]
}

type Location = { latitude: number; longitude: number; horizontalAccuracy: number; date: Date }
const MAX_ERROR_M = 50
/** For the live map, which can be zoomed: at most about 2 m off the recorded line. */
export const FINE = 3

/** The usable fixes of all parts, in time order. */
export const accurate = <T extends Location>(parts: readonly { locations: readonly T[] }[]): T[] =>
  parts.flatMap(p => p.locations)
    .filter(l => l.horizontalAccuracy >= 0 && l.horizontalAccuracy <= MAX_ERROR_M)   // negative = invalid fix
    .sort((a, b) => a.date.getTime() - b.date.getTime())

/** All route parts of one workout → the line to keep, or null when there is nothing to draw. `maxTol`: see FINE. */
export function toRoute(parts: readonly { locations: readonly Location[] }[], maxTol = Infinity): Pt[] | null {
  const pts = accurate(parts).map(l => project(l.latitude, l.longitude))
  if (pts.length < 2) return null
  const b = bounds(pts), size = Math.max(b.x1 - b.x0, b.y1 - b.y0)
  return size > 0 ? simplify(pts, Math.min(size / 400, maxTol)) : null   // under 1 pt at full screen width
}

function bounds(pts: readonly Pt[]) {
  let [x0, y0] = pts[0], [x1, y1] = pts[0]
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  return { x0, y0, x1, y1 }
}

/** Douglas-Peucker with a stack: drops points closer than `tol` to the line between their neighbours. */
export function simplify(pts: readonly Pt[], tol: number): Pt[] {
  const keep = simplifyAt(pts, tol)
  return pts.filter((_, i) => keep.has(i))
}
/** The same, as the places of the points to keep. */
export function simplifyAt(pts: readonly Pt[], tol: number): Set<number> {
  const keep = new Set([0, pts.length - 1]), stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let far = tol, at = -1
    for (let i = a + 1; i < b; i++) { const d = distance(pts[i], pts[a], pts[b]); if (d > far) { far = d; at = i } }
    if (at > 0) { keep.add(at); stack.push([a, at], [at, b]) }
  }
  return keep
}

/** Point to segment. */
function distance([px, py]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy
  const t = len ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

const MIN_SIZE = 400 / 40_075_017 * WORLD   // a run on a track still shows some streets around it

/** The piece of map that fits the route into width × height with `pad` points around it, and the line in those points.
 *  `top` / `bottom` = points of the picture that something covers: the route stays between them.
 *  `at` = where a place lies in the picture; `perPt` = WORLD units in one point. */
export function frame(pts: readonly Pt[], width: number, height: number, pad: number, top = 0, bottom = 0): { rect: Rect; d: string; length: number; ends: [Pt, Pt]; at(p: Pt): Pt; perPt: number } {
  const b = bounds(pts)
  const free = height - top - bottom
  const perPt = Math.max((b.x1 - b.x0) / (width - 2 * pad), (b.y1 - b.y0) / (free - 2 * pad), MIN_SIZE / Math.min(width, free))
  const left = (b.x0 + b.x1) / 2 - width / 2 * perPt, y0 = (b.y0 + b.y1) / 2 - (top + free / 2) * perPt
  const at = ([x, y]: Pt): Pt => [(x - left) / perPt, (y - y0) / perPt]
  const line = pts.map(p => at(p).map(n => Number(n.toFixed(1))))
  let length = 0   // of the line as it is drawn, in points
  for (let i = 1; i < line.length; i++) length += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
  return {
    length,
    rect: { x: left / WORLD, y: y0 / WORLD, w: width * perPt / WORLD, h: height * perPt / WORLD },
    d: 'M' + line.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L'),
    ends: [at(pts[0]), at(pts[pts.length - 1])], at, perPt,
  }
}
