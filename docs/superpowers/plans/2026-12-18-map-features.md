# Map Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the full-screen map gets satellite view, km markers, pace colours, the fastest km, details on tap and a replay, each one switchable.

**Architecture:** `src/routes/track.ts` (pure) turns the recorded route, the pauses and the saved splits into a track: place, active time and Apple's distance at every point. `map.tsx` decides what to show. `LiveMapView.swift` only draws what it is told and reports taps. Nothing but the last choices is stored.

**Tech Stack:** TypeScript with Node checks, Expo 58 modules API (Swift), MapKit, expo-router's native toolbar menu.

**Spec:** `docs/superpowers/specs/2026-12-18-map-features-design.md`

**Rules for every task**
- Branch `feature/live-map`. Do not commit: Bar approves the commit split first (Task 6). No AI attribution in messages.
- Swift can't be compiled on Windows. Only the EAS build in Task 7 proves it.
- No raw hex in screens.
- `track.ts` and its check were run in a scratch copy: the check passes and `track.ts` passes strict type checking. The other code here has not been run.

## Changed after the review (the code is right, the blocks below are the first version)

- `tapped()`: the next pass is found by the time range of each pass, because a finger never hits the same spot twice.
- `toTrack()`: late or early GPS counts as running at the usual pace; moving during a pause counts no distance (`Fix.gap`); splits from samples are matched to the real active time (`activeSec`).
- Swift: one `MKMultiPolyline` per colour instead of hundreds of overlays; the dot never hides a km marker.
- `map.tsx`: the bar is its own `memo` component, so the replay doesn't redraw it. Lightest pace shade and the grey route are darker.

## Files

| File | Change |
|---|---|
| `src/routes/track.ts`, `track.check.ts` | new: the track and everything worked out from it |
| `src/routes/route.ts` | `accurate()`, shared by `toRoute()` and the track |
| `src/healthkit/mapWorkout.ts` | export `pauses`, `pausedIn` |
| `src/utils/units.ts`, `src/runinsights/rules.ts` | `fastestSplit()`, one rule for the insight and the map |
| `src/routes/readRoutes.ts` | `fineRoute()` also returns the fixes |
| `src/routes/mapOptions.ts` | new: last choices |
| `src/utils/tokens.ts`, `tokens.check.ts` | `routeStart`, `routeEnd`, `paceColors` |
| `modules/route-map/ios/LiveMapView.swift`, `RouteMapModule.swift` | pieces, markers, dot, satellite, taps |
| `src/components/LiveMap.tsx`, `RouteMap.tsx` | the JS side; start and end colours |
| `app/run/[id]/map.tsx` | controls, box, legend, replay |

---

### Task 1: The track

- [ ] **Step 1: Write `src/routes/track.check.ts`**

```ts
// Run: node src/routes/track.check.ts
import assert from 'node:assert/strict'
import { atKm, atSec, endOf, hrAt, markers, paceAt, paceShades, passes, SHADES, slice, tapped, toTrack, type Fix } from './track.ts'

const near = (a: number, b: number, tol: number, what?: string) => assert.ok(Math.abs(a - b) <= tol, `${what ?? ''} ${a} is not ${b}`)
/** One fix per second on a straight line, `speed(sec)` units a second. */
const line = (secs: number, speed: (s: number) => number): Fix[] => {
  let x = 0
  return Array.from({ length: secs + 1 }, (_, s) => ({ x: s ? (x += speed(s)) : 0, y: 0, sec: s }))
}
const splits = [{ km: 1, timeSec: 300 }, { km: 2, timeSec: 270 }, { km: 3, timeSec: 330 }, { km: 3.5, timeSec: 150 }]

// The track goes through every split, however wrong the GPS distance is
const t = toTrack(line(1050, s => (s <= 300 ? 5 : s <= 570 ? 7 : 4)), splits)!
for (const [km, sec] of [[0, 0], [1, 300], [2, 570], [3, 900], [3.5, 1050]]) { near(atKm(t, km).sec, sec, 1e-6, `km ${km}`); near(atSec(t, sec).km, km, 1e-6) }
for (let i = 1; i < t.length; i++) assert.ok(t[i].sec > t[i - 1].sec && t[i].km >= t[i - 1].km, 'never goes back')
near(atKm(t, 2).sec - atKm(t, 1).sec, 270, 1e-6, 'pace between markers = the split')

// Fixes recorded during a pause have the same active time: left out
const paused = line(1050, () => 5)
paused.splice(400, 0, ...Array.from({ length: 60 }, (_, i) => ({ x: 9e5 + i, y: 9e5, sec: 399 })))
assert.ok(toTrack(paused, splits)!.every(p => p.y === 0), 'pause')
// GPS that starts late or ends early still covers the whole run
const part = toTrack(line(1050, () => 5).slice(20, 1000), splits)!
assert.deepEqual([part[0].km, part[0].sec, endOf(part).km, endOf(part).sec], [0, 0, 3.5, 1050])
// Lost GPS in a whole split: even pace, no NaN
assert.ok(toTrack(line(1050, s => (s > 300 && s <= 570 ? 0 : 5)), splits)!.every(p => Number.isFinite(p.km)))
assert.equal(toTrack(line(1050, () => 5), []), null, 'no splits')
assert.equal(toTrack([{ x: 0, y: 0, sec: 0 }], splits), null, 'one point')

// Markers
assert.deepEqual(markers(t, 1).map(m => m.n), [1, 2, 3])
assert.deepEqual(markers(t, 1.609344).map(m => m.n), [1, 2])
near(markers(t, 1)[0].x, 1500, 1e-6)
assert.deepEqual(markers(toTrack(line(570, () => 5), splits.slice(0, 2))!, 1).map(m => m.n), [1], 'none at the very end')

// A piece of the line
const s = slice(t, 1, 2)
near(s[0][0], 1500, 1e-6); near(s[s.length - 1][0], 1500 + 270 * 7, 1e-6)

// Pace shades
near(paceAt(t, 0.5), 300, 1e-6); near(paceAt(t, 0), 300, 1e-6); near(paceAt(t, 3.5), 300, 1e-6)
const even = paceShades(toTrack(line(900, n => 5 + Math.sin(n / 20) / 20), [{ km: 1, timeSec: 300 }, { km: 2, timeSec: 301 }, { km: 3, timeSec: 299 }])!)
assert.ok(new Set(even.pieces.map(p => p.shade)).size <= 2, 'an even run looks even')
near(even.slow - even.fast, 30, 1e-6)
const mixed = paceShades(t)
assert.equal(mixed.pieces[0].from, 0); near(mixed.pieces.at(-1)!.to, 3.5, 1e-9)
mixed.pieces.forEach((p, i) => { if (i) assert.equal(p.from, mixed.pieces[i - 1].to, 'no gaps') })
const shade = (km: number) => mixed.pieces.find(p => km >= p.from && km <= p.to)!.shade
assert.equal(shade(1.5), SHADES - 1, 'fastest'); assert.equal(shade(2.5), 0, 'slowest')
assert.ok(shade(0.5) > 0 && shade(0.5) < SHADES - 1)
assert.ok(paceShades(toTrack(line(30, () => 5), [{ km: 0.1, timeSec: 30 }])!).pieces.length >= 1, 'a very short run')

// Out and back: two passes; the turn is one
const back = toTrack(line(1050, n => (n <= 525 ? 5 : -5)), splits)!
const two = passes(back, 1000, 8, 20)
assert.equal(two.length, 2); near(two[0], 200, 0.5); near(two[1], 850, 0.5)
assert.equal(passes(back, 2625, 0, 20).length, 1, 'the turn')
assert.deepEqual(passes(back, 1000, 500, 20), [], 'not on the route')
near(tapped(back, 1000, 8, 20, null)!, 200, 0.5)
near(tapped(back, 1002, 5, 20, two[0])!, 850, 1, 'again = the next pass')
near(tapped(back, 1000, 8, 20, two[1])!, 200, 0.5, 'after the last pass the first')
near(tapped(back, 500, 0, 20, two[0])!, 100, 0.5, 'another place starts at its first pass')
assert.equal(tapped(back, 1000, 500, 20, 200), null)
// Laps of a 400 m track
const laps = toTrack(Array.from({ length: 1051 }, (_, n) => ({ x: 600 * Math.cos(n / 105 * 2 * Math.PI), y: 600 * Math.sin(n / 105 * 2 * Math.PI), sec: n })), splits)!
assert.equal(passes(laps, 0, 600, 40).length, 10)

// Heart rate from the chart line
assert.equal(hrAt([[100, 110], [150, 161]], t, 0), 105)
assert.equal(hrAt([[100, 110], [150, 161]], t, 1050), 156)
assert.equal(hrAt(null, t, 5), null)

// Speed: a 4-hour run
const big = line(14_400, n => 5 + Math.sin(n)), long = toTrack(big, Array.from({ length: 42 }, (_, i) => ({ km: i + 1, timeSec: 342 })))!
const at0 = performance.now(); paceShades(long); markers(long, 1); passes(long, 5000, 0, 20)
assert.ok(performance.now() - at0 < 200, 'fast enough to run on a tap')
console.log('track.check: all passed')
```

- [ ] **Step 2:** Run `node src/routes/track.check.ts`. Expected: fails, `track.ts` is missing.

- [ ] **Step 3: Write `src/routes/track.ts`**

```ts
// A run's route with time and distance at every point, for the live map. Pure. Check: node src/routes/track.check.ts
// The distance is Apple's: the GPS line is bent through the saved splits, so the map agrees with the Splits table.
import type { Pt } from './route.ts'

/** A recorded point: place in WORLD units, active seconds since the start (pauses left out). */
export interface Fix { x: number; y: number; sec: number }
export interface TrackPt extends Fix { km: number }
/** Never empty; sec and km never go down, from 0 to the end of the last split. */
export type Track = readonly TrackPt[]
type Split = { km: number; timeSec: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The point where `key` reaches `v` (clamped to the ends). */
function reach<T extends Fix>(p: readonly T[], key: keyof T & string, v: number): T {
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

/** null = no splits or too few points: the map then shows the plain route only. */
export function toTrack(fixes: readonly Fix[], splits: readonly Split[]): Track | null {
  const raw: (Fix & { gps: number })[] = []
  for (const f of fixes) {
    const last = raw[raw.length - 1]
    if (last && f.sec <= last.sec) continue   // recorded during a pause
    raw.push({ ...f, gps: last ? last.gps + Math.hypot(f.x - last.x, f.y - last.y) : 0 })
  }
  if (raw.length < 2) return null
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
  return [a, ...t.filter(p => p.km > from && p.km < to), b].map(p => [p.x, p.y])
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
/** Every time the runner passed within `tol` of a place (WORLD units): the closest moment of each pass, in order. */
export function passes(t: Track, x: number, y: number, tol: number): number[] {
  const out: { sec: number; d: number; km: number }[] = []
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1], b = t[i], dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy
    const u = len ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0
    const d = Math.hypot(x - mix(a.x, b.x, u), y - mix(a.y, b.y, u))
    if (d > tol) continue
    const last = out[out.length - 1], sec = mix(a.sec, b.sec, u)
    if (last && a.km - last.km < SAME_PASS) { last.km = b.km; if (d < last.d) { last.d = d; last.sec = sec } }
    else out.push({ sec, d, km: b.km })
  }
  return out.map(p => p.sec)
}

/** The moment a tap shows, or null (not on the route). A tap where the dot already is shows the next pass. */
export function tapped(t: Track, x: number, y: number, tol: number, shown: number | null): number | null {
  const all = passes(t, x, y, tol)
  if (!all.length) return null
  if (shown == null) return all[0]
  const dot = atSec(t, shown)
  if (Math.hypot(dot.x - x, dot.y - y) > tol) return all[0]
  return all.find(s => s > shown + 1) ?? all[0]
}

/** Heart rate at a moment, from the saved chart line (80 slices of the run). */
export function hrAt(curve: readonly (readonly [number, number])[] | null, t: Track, sec: number): number | null {
  if (!curve?.length) return null
  const [lo, hi] = curve[Math.min(curve.length - 1, Math.floor(sec / endOf(t).sec * curve.length))]
  return Math.round((lo + hi) / 2)
}
```

- [ ] **Step 4:** Run it again. Expected: `track.check: all passed`.

---

### Task 2: Reading, fastest split, choices, colours

- [ ] **Step 1: `src/routes/route.ts`.** Above `toRoute`, so that the filter is shared:

```ts
/** The usable fixes of all parts, in time order. */
export const accurate = <T extends Location>(parts: readonly { locations: readonly T[] }[]): T[] =>
  parts.flatMap(p => p.locations)
    .filter(l => l.horizontalAccuracy >= 0 && l.horizontalAccuracy <= MAX_ERROR_M)   // negative = invalid fix
    .sort((a, b) => a.date.getTime() - b.date.getTime())
```
and in `toRoute`: `const pts = accurate(parts).map(l => project(l.latitude, l.longitude))`.

- [ ] **Step 2: `src/healthkit/mapWorkout.ts`.** Put `export` in front of `function pauses` and `const pausedIn`.

- [ ] **Step 3: `src/routes/readRoutes.ts`.** Import `pausedIn, pauses` from `'../healthkit/mapWorkout'`, `accurate, project` from `'./route'` and `type Fix` from `'./track'`. Replace `fetchRoute` and `fineRoute`:

```ts
const workout = async (m: Health, uuid: string) =>
  (await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [uuid.toUpperCase()] } }))[0]

/** null = the workout has no route; undefined = the workout is not on this phone. */
async function fetchRoute(m: Health, uuid: string) {
  const w = await workout(m, uuid)
  return w ? toRoute(await w.getWorkoutRoutes()) : undefined
}

/** One run for the live map: a sharper line, and the time at every point. Not stored; null = keep the saved line. */
export async function fineRoute(uuid: string): Promise<{ line: Pt[]; fixes: Fix[] } | null> {
  try {
    const m = await hk(), w = m && await workout(m, uuid)
    if (!w) return null
    const parts = await w.getWorkoutRoutes(), line = toRoute(parts, FINE)
    if (!line) return null
    const start = w.startDate.getTime()
    const paused = pauses((w.events ?? []).map(e => ({ type: e.type, start: e.startDate, end: e.endDate })), w.endDate.getTime())
    const fixes = accurate(parts).map(l => {
      const [x, y] = project(l.latitude, l.longitude), t = l.date.getTime()
      return { x, y, sec: (t - start - pausedIn(paused, start, t)) / 1000 }   // the same active time as the import
    })
    return { line, fixes }
  } catch { return null }
}
```

- [ ] **Step 4: `src/utils/units.ts`**, after `splitsIn`:

```ts
export interface FastSplit { n: number; from: number; to: number; pace: number; mile: boolean }
/** The fastest full km (or mile, when the run has mile splits), the first one on a tie. null = no full one. */
export function fastestSplit(run: Pick<Run, 'splits' | 'splitsMi'>, u: DistUnit): FastSplit | null {
  const mile = u === 'mi' && !!run.splitsMi?.length, link = mile ? KM_PER_MI : 1
  let best: FastSplit | null = null, from = 0
  for (const [i, sp] of splitsIn(run, u).entries()) {
    const len = sp.km - from, pace = sp.timeSec / len
    if (len >= 0.99 * link && (!best || pace < best.pace)) best = { n: i + 1, from, to: sp.km, pace, mile }   // not a partial last split
    from = sp.km
  }
  return best
}
```

`src/runinsights/rules.ts`: import it, and `fastestKm` becomes:

```ts
export function fastestKm(r: Run, u: DistUnit = 'km'): RunFinding | null {
  const best = fastestSplit(r, u)
  if (!best) return null
  return {
    key: 'fastestKm', direction: 'steady', score: 0.5,
    values: { km: String(best.n), pace: fmtPace(best.pace, u), unit: best.mile ? 'mile' : 'km' }, link: { to: 'splits' },
  }
}
```

Run `node src/runinsights/runinsights.check.ts`: the existing `fastestKm` cases must still pass.

- [ ] **Step 5: Write `src/routes/mapOptions.ts`**

```ts
// The live map's last choices. Only on this phone; a logout resets them (sync_state is wiped).
import { getMeta, setMeta } from '../db/queries'

/** `line` is one choice on purpose: pace and fastest km both colour the route, so they can never be on together. */
export interface MapOptions { satellite: boolean; line: 'type' | 'pace' | 'fastest'; marks: boolean; tap: boolean }
const FIRST: MapOptions = { satellite: false, line: 'type', marks: true, tap: true }

export function readOptions(): MapOptions {
  try { return { ...FIRST, ...JSON.parse(getMeta('map_options') ?? '{}') } } catch { return FIRST }
}
export const saveOptions = (o: MapOptions) => setMeta('map_options', JSON.stringify(o))
```

- [ ] **Step 6: `src/utils/tokens.ts`.** In `palette`: `routeStart: '#1F7A36',` and `routeEnd: '#D70015',`. Next to `heatColors`:

```ts
// Pace on the live map, slow → fast: one hue, only darker, so colour-blind users can read it. No green or red: those are start and end.
export const paceColors = ['#8CC4F2', '#5FA8E8', '#2F7FD0', '#1B5CAB', '#0B3F86'] as const
```
`tokens.check.ts`, before its final line (import `paceColors`):

```ts
paceColors.forEach((c, i) => { if (i) assert.ok(lum(c) < lum(paceColors[i - 1]) * 0.75, 'each pace shade is clearly darker than the last') })
assert.ok(contrast(p.card, p.routeStart) >= 3 && contrast(p.card, p.routeEnd) >= 3, 'start and end dots on their white ring')
```

- [ ] **Step 7:** `node src/utils/tokens.check.ts`, `node src/routes/route.check.ts`, `node src/healthkit/import.check.ts`, `node src/utils/units.check.ts`. All pass.

---

### Task 3: The native map

- [ ] **Step 1: Replace `modules/route-map/ios/LiveMapView.swift`**

```swift
// Apple Maps with a run's route on it: zoom, move, rotate. Never shows the user's own position.
// It draws what it is told and reports taps; what the colours and markers mean is worked out in JS.
// All places are shares of the world map (Web Mercator, as MapKit itself uses), flat: x, y, x, y …
import ExpoModulesCore
import MapKit

private final class Piece: MKPolyline {
  var color: UIColor = .white
  var width: CGFloat = 5
}

private final class Spot: MKPointAnnotation {
  enum Kind { case start, end, mark(Int), dot }
  var kind = Kind.dot
}

public final class LiveMapView: ExpoView, MKMapViewDelegate, UIGestureRecognizerDelegate {
  // Expo may set every prop again on each update: only a real change is drawn.
  var points: [Double] = [] { didSet { if points != oldValue { lineChanged = true; spotsChanged = true } } }
  var pieces: [[Double]] = [] { didSet { if pieces != oldValue { lineChanged = true } } }
  var colors: [UIColor] = [] { didSet { if colors != oldValue { lineChanged = true } } }
  var marks: [Double] = [] { didSet { if marks != oldValue { spotsChanged = true } } }
  var startColor: UIColor = .green
  var endColor: UIColor = .red
  var satellite = false { didSet { if satellite != oldValue { map.mapType = satellite ? .hybrid : .standard } } }
  let onPick = EventDispatcher()

  private let map = MKMapView()
  private var whole: MKMapRect?
  private var dot: Spot?
  private var lineChanged = false
  private var spotsChanged = false
  private var fitted = false

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    map.delegate = self
    map.overrideUserInterfaceStyle = .light   // the app is light only
    map.isPitchEnabled = false
    addSubview(map)
    // Apple's double tap zooms: a single tap waits until it is sure there is no second one.
    let twice = UITapGestureRecognizer(target: nil, action: nil)
    twice.numberOfTapsRequired = 2
    twice.delegate = self
    let once = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
    once.delegate = self
    once.require(toFail: twice)
    map.addGestureRecognizer(twice)
    map.addGestureRecognizer(once)
  }

  public func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                                shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

  @objc private func tapped(_ tap: UITapGestureRecognizer) {
    let p = tap.location(in: map), world = MKMapSize.world
    let at = MKMapPoint(map.convert(p, toCoordinateFrom: map))
    let edge = MKMapPoint(map.convert(CGPoint(x: p.x + 24, y: p.y), toCoordinateFrom: map))   // a finger is about 24 pt wide
    onPick(["x": at.x / world.width, "y": at.y / world.height, "tol": hypot(edge.x - at.x, edge.y - at.y) / world.width])
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
    guard !fitted, whole != nil, window != nil, bounds.width > 0 else { return }
    fitted = true
    fit(animated: false)
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsLayout()
  }

  /// The height of the bar is known only while the screen opens: fit again with it.
  public override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    fitted = false
    setNeedsLayout()
  }

  private func mapPoints(_ flat: [Double]) -> [MKMapPoint] {
    let world = MKMapSize.world
    return stride(from: 0, to: flat.count - 1, by: 2).map { MKMapPoint(x: flat[$0] * world.width, y: flat[$0 + 1] * world.height) }
  }

  /// The camera stays: the sharper line arrives while the user may be zooming.
  func redraw() {
    if lineChanged { drawLine() }
    if spotsChanged { drawSpots() }
    lineChanged = false
    spotsChanged = false
    setNeedsLayout()   // props come before the map has a size: the first fit waits for layoutSubviews
  }

  private func drawLine() {
    map.removeOverlays(map.overlays)
    let pts = mapPoints(points)
    guard pts.count > 1 else { whole = nil; return }
    let casing = Piece(points: pts, count: pts.count)
    casing.width = 9
    whole = casing.boundingMapRect
    var all: [MKOverlay] = [casing]
    for (flat, color) in zip(pieces, colors) {
      let part = mapPoints(flat)
      guard part.count > 1 else { continue }
      let piece = Piece(points: part, count: part.count)
      piece.color = color
      all.append(piece)
    }
    map.addOverlays(all, level: .aboveRoads)   // street names stay readable
  }

  private func drawSpots() {
    map.removeAnnotations(map.annotations.filter { $0 !== dot })
    let pts = mapPoints(points)
    guard let first = pts.first, let last = pts.last else { return }
    var all = [spot(.start, first), spot(.end, last)]
    for (i, p) in mapPoints(marks).enumerated() { all.append(spot(.mark(i + 1), p)) }
    map.addAnnotations(all)
  }

  private func spot(_ kind: Spot.Kind, _ p: MKMapPoint) -> Spot {
    let s = Spot()
    s.kind = kind
    s.coordinate = p.coordinate
    return s
  }

  /// The dot of a tap or the replay. Empty = none. A function, not a prop: it moves 60 times a second.
  func moveDot(_ at: [Double]) {
    guard let p = mapPoints(at).first else {
      if let dot { map.removeAnnotation(dot) }
      dot = nil
      return
    }
    if let dot { dot.coordinate = p.coordinate; return }
    let new = spot(.dot, p)
    dot = new
    map.addAnnotation(new)
  }

  /// The whole route, clear of the bar and the bottom edge; never closer than about 400 m (a running track).
  func fit(animated: Bool) {
    guard let rect = whole else { return }
    let least = 400 * MKMapPointsPerMeterAtLatitude(MKMapPoint(x: rect.midX, y: rect.midY).coordinate.latitude)
    let grow = rect.insetBy(dx: min(0, (rect.width - least) / 2), dy: min(0, (rect.height - least) / 2))
    let safe = safeAreaInsets
    map.setVisibleMapRect(grow, edgePadding: UIEdgeInsets(top: safe.top + 32, left: 32, bottom: safe.bottom + 72, right: 32), animated: animated)
  }

  public func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
    guard let piece = overlay as? Piece else { return MKOverlayRenderer(overlay: overlay) }
    let r = MKPolylineRenderer(polyline: piece)
    r.strokeColor = piece.color
    r.lineWidth = piece.width
    r.lineCap = .round
    r.lineJoin = .round
    return r
  }

  public func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    guard let spot = annotation as? Spot else { return nil }
    let view = MKAnnotationView(annotation: spot, reuseIdentifier: nil)
    view.isEnabled = false
    view.displayPriority = .required   // never hidden, also when start and end are at the same place
    switch spot.kind {
    case .start:
      view.image = Self.circle(20, startColor)
      view.zPriority = MKAnnotationViewZPriority(rawValue: 600)
    case .end:   // smaller and on top: both show when a run ends where it began
      view.image = Self.circle(13, endColor)
      view.zPriority = MKAnnotationViewZPriority(rawValue: 700)
    case .mark(let n):
      view.image = Self.circle(22, .white, text: "\(n)")
      view.zPriority = .min
      view.displayPriority = .defaultHigh   // hidden when markers would overlap
      view.collisionMode = .circle
    case .dot:
      view.image = Self.circle(18, Self.ink)
      view.zPriority = .max
    }
    return view
  }

  private static let ink = UIColor(red: 0x1C / 255, green: 0x1C / 255, blue: 0x1E / 255, alpha: 1)

  /// A dot with a white ring; with a number: white with a thin ink ring.
  private static func circle(_ side: CGFloat, _ fill: UIColor, text: String? = nil) -> UIImage {
    UIGraphicsImageRenderer(size: CGSize(width: side, height: side)).image { _ in
      let rect = CGRect(x: 0, y: 0, width: side, height: side)
      (text == nil ? UIColor.white : ink).setFill()
      UIBezierPath(ovalIn: rect).fill()
      let ring: CGFloat = text == nil ? 2.5 : 1
      fill.setFill()
      UIBezierPath(ovalIn: rect.insetBy(dx: ring, dy: ring)).fill()
      guard let text else { return }
      let style: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 11, weight: .semibold), .foregroundColor: ink]
      let size = (text as NSString).size(withAttributes: style)
      (text as NSString).draw(at: CGPoint(x: (side - size.width) / 2, y: (side - size.height) / 2), withAttributes: style)
    }
  }
}
```

- [ ] **Step 2: `RouteMapModule.swift`.** The `View` block becomes:

```swift
    View(LiveMapView.self) {
      Events("onPick")
      Prop("points") { (view: LiveMapView, points: [Double]) in view.points = points }
      Prop("pieces") { (view: LiveMapView, pieces: [[Double]]) in view.pieces = pieces }
      Prop("colors") { (view: LiveMapView, colors: [UIColor]) in view.colors = colors }
      Prop("marks") { (view: LiveMapView, marks: [Double]) in view.marks = marks }
      Prop("startColor") { (view: LiveMapView, color: UIColor) in view.startColor = color }
      Prop("endColor") { (view: LiveMapView, color: UIColor) in view.endColor = color }
      Prop("satellite") { (view: LiveMapView, on: Bool) in view.satellite = on }
      OnViewDidUpdateProps { (view: LiveMapView) in view.redraw() }
      AsyncFunction("fit") { (view: LiveMapView) in view.fit(animated: true) }
      AsyncFunction("moveDot") { (view: LiveMapView, at: [Double]) in view.moveDot(at) }
    }
```

---

### Task 4: The JS side of the map

- [ ] **Step 1: Replace `src/components/LiveMap.tsx`**

```tsx
// Apple Maps with a route on it (modules/route-map, LiveMapView.swift). Renders nothing in Expo Go.
import { memo, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { StyleSheet, type ViewProps } from 'react-native'
import { requireNativeView } from 'expo'
import { hasLiveMap } from '../routes/picture'
import { WORLD, type Pt } from '../routes/route'
import { palette } from '../utils/tokens'

export interface Piece { line: Pt[]; color: string }
export interface LiveMapRef { fit(): void; dot(at: { x: number; y: number } | null): void }
interface NativeRef { fit(): Promise<void>; moveDot(at: number[]): Promise<void> }
type Tap = { x: number; y: number; tol: number }
type Props = ViewProps & {
  ref?: Ref<NativeRef>; points: number[]; pieces: number[][]; colors: string[]; marks: number[]
  startColor: string; endColor: string; satellite: boolean; onPick(e: { nativeEvent: Tap }): void
}
const Native = hasLiveMap ? requireNativeView<Props>('RouteMap') : null
const flat = (pts: readonly Pt[]) => pts.flatMap(([x, y]) => [x / WORLD, y / WORLD])
const quiet = () => {}   // a call that arrives while the screen closes

/** `onPick`: a tap, in WORLD units. memo: the box above the map changes many times a second during a replay. */
export const LiveMap = memo(function LiveMap({ ref, route, pieces, marks, satellite, onPick }: {
  ref?: Ref<LiveMapRef>; route: Pt[]; pieces: Piece[]; marks: Pt[]; satellite: boolean; onPick(x: number, y: number, tol: number): void
}) {
  const native = useRef<NativeRef>(null)
  useImperativeHandle(ref, () => ({
    fit: () => { native.current?.fit().catch(quiet) },
    dot: at => { native.current?.moveDot(at ? [at.x / WORLD, at.y / WORLD] : []).catch(quiet) },
  }), [])
  const points = useMemo(() => flat(route), [route])
  const lines = useMemo(() => pieces.map(p => flat(p.line)), [pieces])
  const colors = useMemo(() => pieces.map(p => p.color), [pieces])
  const numbers = useMemo(() => flat(marks), [marks])
  return Native && (
    <Native
      ref={native} style={StyleSheet.absoluteFill} points={points} pieces={lines} colors={colors} marks={numbers} satellite={satellite}
      startColor={palette.routeStart} endColor={palette.routeEnd}
      onPick={e => onPick(e.nativeEvent.x * WORLD, e.nativeEvent.y * WORLD, e.nativeEvent.tol * WORLD)}
    />
  )
})
```

- [ ] **Step 2: `RouteMap.tsx`.** The two circles become:

```tsx
                <Circle cx={f.ends[0][0]} cy={f.ends[0][1]} r={8.5} fill={palette.routeStart} stroke={palette.card} strokeWidth={2.5} />
                <Circle cx={f.ends[1][0]} cy={f.ends[1][1]} r={5} fill={palette.routeEnd} stroke={palette.card} strokeWidth={2.5} />
```

---

### Task 5: The screen

- [ ] **Step 1: Replace `app/run/[id]/map.tsx`**

```tsx
// The live map of one of the user's own runs: Apple Maps, full screen, with the route on it.
// One tap = buttons (satellite, replay, whole route); set once = the menu in the bar (spec 2026-12-18-map-features).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, type IconName } from '../../../src/components/Icon'
import { LiveMap, type LiveMapRef, type Piece } from '../../../src/components/LiveMap'
import { readOptions, saveOptions, type MapOptions } from '../../../src/routes/mapOptions'
import { fineRoute } from '../../../src/routes/readRoutes'
import { FINE, simplify, type Pt } from '../../../src/routes/route'
import { atSec, endOf, hrAt, markers, paceAt, paceShades, slice, tapped, toTrack } from '../../../src/routes/track'
import { usePlace } from '../../../src/routes/usePlace'
import { useRoute } from '../../../src/routes/useRoute'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { fmtDistance, fmtMMSS, fmtPace } from '../../../src/utils/format'
import { font, paceColors, palette, runTypeColor, shape } from '../../../src/utils/tokens'
import { fastestSplit, miToKm, splitsIn } from '../../../src/utils/units'

const REPLAY_MS = 30_000
const NONE: Pt[] = []

export default function RunMap() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const bottom = useSafeAreaInsets().bottom
  const { dist } = useUnits()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const type = useTypeMap()[run?.typeId ?? '']
  const color = type ? runTypeColor(type.hue) : palette.inkQuaternary
  const saved = useRoute(id)
  const place = usePlace(id, saved)
  const map = useRef<LiveMapRef>(null)

  // The saved line is simplified for small pictures and has no times: read the whole route again.
  const [fine, setFine] = useState<Awaited<ReturnType<typeof fineRoute>>>(null)
  const uuid = run?.healthkitUuid
  useEffect(() => {
    if (!uuid) return
    let on = true
    fineRoute(uuid).then(r => { if (on && r) setFine(r) })
    return () => { on = false }
  }, [uuid])
  const track = useMemo(() => (fine && run ? toTrack(fine.fixes, splitsIn(run, dist)) : null), [fine, run, dist])

  const [options, setOptions] = useState<MapOptions>(readOptions)
  const change = (o: Partial<MapOptions>) => { const next = { ...options, ...o }; setOptions(next); saveOptions(next) }

  const route = fine?.line ?? saved
  const best = useMemo(() => (run ? fastestSplit(run, dist) : null), [run, dist])
  const shades = useMemo(() => (track && options.line === 'pace' ? paceShades(track) : null), [track, options.line])
  const fastest = track && options.line === 'fastest' ? best : null
  const pieces = useMemo((): Piece[] => {
    if (!route) return []
    const part = (from: number, to: number) => simplify(slice(track!, from, to), FINE)
    if (shades) return shades.pieces.map(p => ({ line: part(p.from, p.to), color: paceColors[p.shade] }))
    if (fastest) return [{ line: route, color: palette.inkQuaternary }, { line: part(fastest.from, fastest.to), color: palette.running }]
    return [{ line: route, color }]
  }, [route, track, shades, fastest, color])
  const mile = dist === 'mi' && !!run?.splitsMi?.length
  const marks = useMemo(() => (track && options.marks ? markers(track, mile ? miToKm(1) : 1).map((m): Pt => [m.x, m.y]) : NONE), [track, options.marks, mile])

  // The dot and the box: one moment of the run, from a tap or the replay
  const [shown, setShown] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const show = useCallback((sec: number | null) => {
    setShown(sec)
    map.current?.dot(sec == null || !track ? null : atSec(track, sec))
  }, [track])
  const words = (sec: number) => {
    const p = atSec(track!, sec), hr = hrAt(run?.hrCurve ?? null, track!, sec)
    return [fmtDistance(p.km, dist), fmtMMSS(sec), fmtPace(paceAt(track!, p.km), dist), ...(hr ? [`${hr} bpm`] : [])]
  }

  const tap = useRef((_x: number, _y: number, _tol: number) => {})
  tap.current = (x, y, tol) => {
    if (!track || !options.tap || playing) return   // the replay uses the same dot and box
    const sec = tapped(track, x, y, tol, shown)
    show(sec)
    if (sec != null) AccessibilityInfo.announceForAccessibility(words(sec).join(', '))
  }
  const onPick = useCallback((x: number, y: number, tol: number) => tap.current(x, y, tol), [])   // stable: the map is a memo

  const keepDot = useRef(options.tap)
  keepDot.current = options.tap
  useEffect(() => {
    if (!playing || !track) return
    const end = endOf(track).sec, from = performance.now()
    let frame = 0, text = 0
    const step = (now: number) => {
      const sec = Math.min(1, Math.max(0, now - from) / REPLAY_MS) * end
      map.current?.dot(atSec(track, sec))
      if (now - text > 100) { text = now; setShown(sec) }   // the numbers are readable at 10 a second
      if (sec < end) { frame = requestAnimationFrame(step); return }
      setPlaying(false)
      show(keepDot.current ? end : null)
    }
    map.current?.fit()
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, track, show])
  const replay = () => { show(null); setPlaying(!playing) }

  const unit = mile ? 'mile' : 'km'
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: place || 'Route' }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="slider.horizontal.3" accessibilityLabel="Map settings">
          <Stack.Toolbar.Menu inline title="Route colour">
            <Stack.Toolbar.MenuAction isOn={options.line === 'type'} onPress={() => change({ line: 'type' })}>Run type</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.line === 'pace'} disabled={!track} onPress={() => change({ line: 'pace' })}>Pace</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.line === 'fastest'} disabled={!track || !best} onPress={() => change({ line: 'fastest' })}>{`Fastest ${unit}`}</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.Menu inline title="Show">
            <Stack.Toolbar.MenuAction isOn={options.marks} disabled={!track} onPress={() => change({ marks: !options.marks })}>{mile ? 'Mile markers' : 'Km markers'}</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.tap} disabled={!track} onPress={() => { if (options.tap && !playing) show(null); change({ tap: !options.tap }) }}>Tap for details</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>

      {route && <LiveMap ref={map} route={route} pieces={pieces} marks={marks} satellite={options.satellite} onPick={onPick} />}

      <View style={[s.left, { bottom: bottom + 16 }]} pointerEvents="none">
        {track && shown != null && (
          <View style={s.box}>
            <Text style={font.bodyStrong}>{words(shown)[0]}</Text>
            <Text style={s.small}>{words(shown).slice(1).join(' · ')}</Text>
          </View>
        )}
        {shades && (
          <View style={[s.box, s.legend]} accessible accessibilityLabel={`Pace colours, light is slower: ${fmtPace(shades.slow, dist)}, dark is faster: ${fmtPace(shades.fast, dist)}`}>
            <Text style={s.small}>{fmtPace(shades.slow, dist)}</Text>
            {paceColors.map(c => <View key={c} style={[s.shade, { backgroundColor: c }]} />)}
            <Text style={s.small}>{fmtPace(shades.fast, dist)}</Text>
          </View>
        )}
        {fastest && <View style={s.box}><Text style={s.small}>{`Fastest ${unit}: ${unit} ${fastest.n}, ${fmtPace(fastest.pace, dist)}`}</Text></View>}
      </View>

      <View style={[s.right, { bottom: bottom + 16 }]}>
        <Round icon="globe" label="Satellite" on={options.satellite} onPress={() => change({ satellite: !options.satellite })} />
        <Round icon={playing ? 'stop.fill' : 'play.fill'} label={playing ? 'Stop replay' : 'Replay'} on={playing} disabled={!track} onPress={replay} />
        <Round icon="arrow.down.right.and.arrow.up.left" label="Show whole route" onPress={() => map.current?.fit()} />
      </View>
    </View>
  )
}

function Round({ icon, label, on, disabled = false, onPress }: { icon: IconName; label: string; on?: boolean; disabled?: boolean; onPress(): void }) {
  return (
    <GlassView style={[s.round, !isLiquidGlassAvailable() && s.flat]} glassEffectStyle="regular" colorScheme="light">
      <TouchableOpacity style={[s.button, on && s.on]} disabled={disabled} onPress={onPress}
        accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: !!on }}>
        <Icon name={icon} size={18} weight="semibold" color={disabled ? palette.inkQuaternary : on ? palette.card : palette.ink} />
      </TouchableOpacity>
    </GlassView>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.fillSoft },
  right:  { position: 'absolute', right: 16, gap: 12 },
  left:   { position: 'absolute', left: 16, right: 80, gap: 8, alignItems: 'flex-start' },   // clear of the buttons
  box:    { ...shape.card, paddingVertical: 8, paddingHorizontal: 12, gap: 2 },
  small:  { ...font.caption, color: palette.ink },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  shade:  { width: 14, height: 8, borderRadius: 2 },
  round:  { borderRadius: 24 },
  flat:   { backgroundColor: palette.card },   // before iOS 26
  button: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  on:     { backgroundColor: palette.ink },
})
```

- [ ] **Step 2:** `npx tsc --noEmit`. Expected: no errors.

---

### Task 6: Docs, checks, review, commits

- [ ] **Step 1: Docs**
  - `architecture.md` → Routes: the track, why it is bent through the splits, last choices in `sync_state` (`map_options`), the dot is a function and not a prop.
  - `FRONTEND_SPEC.md`: buttons, menu, box, legend, pace shades, green start and red end.
  - `CLAUDE.md` → Routes: `track.ts`, `track.check.ts`, `fastestSplit()`.
  - `docs/HANDOFF.md`: state and phone check; tickets RA-60 (replay speed), RA-61 (share a replay as a video), RA-62 (share a picture of a run).
- [ ] **Step 2: All checks**

```bash
npx tsc --noEmit && for f in $(git ls-files -co --exclude-standard 'src/*.check.ts'); do node "$f" || echo "FAILED $f"; done && npx expo export --platform ios --output-dir "$TMPDIR/soleprint-bundle"
```
Expected: no type errors, no `FAILED`, the bundle is written outside the repo.

- [ ] **Step 3: Independent review (Opus)** of the whole diff. The Swift gets read as a compiler would, against `node_modules/expo-modules-core/ios`. Fix the findings, repeat Step 2.
- [ ] **Step 4: Show Bar this split and wait for his OK, then commit**

| Message | Files |
|---|---|
| `feat: route with time and distance at every point` | `src/routes/track*`, `route.ts`, `mapOptions.ts`, `mapWorkout.ts`, `units.ts`, `rules.ts` |
| `feat: markers, colours, satellite and taps on the live map` | `modules/route-map/*`, `readRoutes.ts`, `LiveMap.tsx`, `RouteMap.tsx`, `tokens*`, `app/run/[id]/map.tsx` |
| `docs: map features` | docs, this plan |

---

### Task 7: Build and phone check (Bar)

- [ ] **Step 1:** `eas build --profile preview --platform ios` (1.4.0, the first build with any of the map work).
- [ ] **Step 2:** The phone check of `2026-12-18-live-map.md` Task 7, then:
  1. Pace colours and markers against the Splits table on three runs: steady, intervals, with a pause.
  2. Each menu item and button on and off; the choices are kept on the next run.
  3. Pace and Fastest km are never on together; taps do nothing during a replay.
  4. Out and back, and laps on a track: tapping again shows the next pass.
  5. Double tap still zooms, and doesn't open the box.
  6. Replay while zooming; closing the screen in the middle.
  7. Box, legend and buttons readable on satellite.
  8. A long run stays smooth while zooming and replaying.
  9. Start is green and end is red, on the card and the live map.
