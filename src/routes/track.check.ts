// Run: node src/routes/track.check.ts
import assert from 'node:assert/strict'
import { atKm, atSec, endOf, follow, grabbed, hrAt, markers, paceAt, paceShades, passes, SHADES, slice, toTrack as track, type Fix, type Held, type Track } from './track.ts'

const near = (a: number, b: number, tol: number, what?: string) => assert.ok(Math.abs(a - b) <= tol, `${what ?? ''} ${a} is not ${b}`)
/** One fix per second on a straight line, `speed(sec)` units a second. */
const line = (secs: number, speed: (s: number) => number): Fix[] => {
  let x = 0
  return Array.from({ length: secs + 1 }, (_, s) => ({ x: s ? (x += speed(s)) : 0, y: 0, sec: s }))
}
type Split = { km: number; timeSec: number }
/** The splits add up to the active time, unless a case says otherwise. */
const toTrack = (f: Fix[], sp: Split[], active = sp.reduce((n, x) => n + x.timeSec, 0)) => track(f, sp, active)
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
// Late or early GPS doesn't change the pace of an even run
const evenSplits = [{ km: 1, timeSec: 300 }, { km: 2, timeSec: 300 }, { km: 3, timeSec: 300 }]
const late = toTrack(line(900, () => 5).slice(40, 870), evenSplits)!
for (const km of [0, 0.2, 0.5, 1.5, 2.5, 3]) near(paceAt(late, km), 300, 0.5, `late GPS, km ${km}`)
// Walking 100 m aside during a pause is not running, whether the fixes of the pause were recorded or not
const walk = (f: Fix, i: number): Fix => (i > 450 ? { ...f, y: 170, gap: i === 451 } : f)
near(paceAt(toTrack(line(900, () => 5).map(walk), evenSplits)!, 1.5), 300, 6, 'moved during a pause')   // the second around the pause has no distance
// Splits from samples lose a little time: the track still ends at the end of the route
const short = toTrack(line(900, () => 5), evenSplits.map(x => ({ ...x, timeSec: 294 })), 900)!
near(endOf(short).x, 4500, 1e-6, 'end of the route'); near(atKm(short, 1).x, 1500, 1, 'km 1')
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
assert.equal(two.length, 2); near(two[0].sec, 200, 0.5); near(two[1].sec, 850, 0.5)
assert.equal(passes(back, 2625, 0, 20).length, 1, 'the turn')
assert.deepEqual(passes(back, 1000, 500, 20), [], 'not on the route')
near(grabbed(back, 1000, 8, 20, null)!, 200, 0.5)
near(grabbed(back, 1002, 5, 20, two[0].sec)!, 850, 1, 'again = the next pass')
near(grabbed(back, 1060, 5, 80, two[0].sec)!, 838, 1, 'also when the finger lands a bit further')
near(grabbed(back, 940, 5, 80, two[0].sec)!, 862, 1, 'or a bit before')
near(grabbed(back, 1000, 8, 20, two[1].sec)!, 200, 0.5, 'after the last pass the first')
near(grabbed(back, 500, 0, 20, two[0].sec)!, 100, 0.5, 'another place starts at its first pass')
assert.equal(grabbed(back, 1000, 500, 20, 200), null)
// Laps of a 400 m track
const laps = toTrack(Array.from({ length: 1051 }, (_, n) => ({ x: 600 * Math.cos(n / 105 * 2 * Math.PI), y: 600 * Math.sin(n / 105 * 2 * Math.PI), sec: n })), splits)!
assert.equal(passes(laps, 0, 600, 40).length, 10)
let lap: number | null = null
const seen = [0, 25, -25, 20, -20].map(dx => Math.floor((lap = grabbed(laps, dx, 600, 60, lap))! / 105))
assert.deepEqual(seen, [0, 1, 2, 3, 4], 'five holds, five laps')

// Sliding: the finger goes through the given places in small steps
const slide = (on: Track, h: Held, to: [number, number][], tol: number, step = 5) => {
  const secs = [h.sec]
  for (const [x, y] of to) {
    const { x: x0, y: y0 } = h, n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / step))
    for (let i = 1; i <= n; i++) secs.push((h = follow(on, h, x0 + (x - x0) * i / n, y0 + (y - y0) * i / n, tol)).sec)
  }
  return { h, secs }
}
const start = (sec: number, x: number, y = 0): Held => ({ sec, dir: 1, x, y })
near(slide(back, start(200, 1000), [[1500, 0]], 40).h.sec, 300, 1, 'forward')
near(slide(back, start(200, 1000), [[1500, 30]], 40).h.sec, 300, 1, 'also beside the route')
near(slide(back, start(200, 1000), [[1500, 0], [700, 0]], 40).h.sec, 140, 1, 'and back again, on the same pass')
near(slide(back, start(850, 1000), [[1200, 0]], 40).h.sec, 810, 1, 'the way back stays the way back')
near(slide(back, start(500, 2500), [[2625, 0], [2300, 0]], 40).h.sec, 590, 1, 'round the turn')
near(slide(back, start(500, 2500), [[2605, 0], [2300, 0]], 40).h.sec, 590, 1, 'also when the finger turns a little early')
near(slide(back, { ...start(560, 2450), dir: -1 }, [[2625, 0], [2300, 0]], 40).h.sec, 460, 1, 'and the other way round')
near(slide(back, start(20, 100), [[-300, 0]], 40).h.sec, 0, 1e-6, 'stops at the start')
near(slide(t, start(1040, t[1040].x), [[9000, 0]], 40).h.sec, 1050, 1e-6, 'and at the end')
const round = (a: number): [number, number] => [600 * Math.cos(a), 600 * Math.sin(a)]
const turns = slide(laps, start(210, 600), Array.from({ length: 80 }, (_, i) => round((i + 1) / 40 * 2 * Math.PI)), 60)
near(turns.h.sec, 420, 2, 'two laps with the finger = two laps of the run')
turns.secs.forEach((x, i) => { if (i) assert.ok(Math.abs(x - turns.secs[i - 1]) < 10, 'no jump to another lap') })
// A figure of eight: straight on where the route crosses itself
const eight = toTrack(Array.from({ length: 1051 }, (_, n) => { const a = n / 1050 * 2 * Math.PI; return { x: 2000 * Math.sin(a), y: 2000 * Math.sin(a) * Math.cos(a), sec: n } }), splits)!
const spot = (n: number): [number, number] => [eight[n].x, eight[n].y]
const cross = slide(eight, start(425, ...spot(425)), Array.from({ length: 20 }, (_, i) => spot(425 + 10 * (i + 1))), 40)
near(cross.h.sec, 625, 2, 'through the crossing')
cross.secs.forEach((x, i) => { if (i) assert.ok(Math.abs(x - cross.secs[i - 1]) < 15, 'no jump at the crossing') })

// A real finger wobbles: 3 pt sideways, a little along. tol = 24 pt. The same "random" numbers every time
let seed = 1
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const wobble = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())
/** Slides through `to` in steps of `step` pt, `n` times; how often it does not end near `sec`. */
const misses = (on: Track, from: Held, to: [number, number][], tol: number, step: number, sec: number, within: number, n = 60) => {
  const pt = tol / 24
  let wrong = 0
  for (let k = 0; k < n; k++) {
    let h = from, [x0, y0] = [from.x, from.y]
    for (const [x, y] of to) {
      const m = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (step * pt)))
      for (let i = 1; i <= m; i++) h = follow(on, h, x0 + (x - x0) * i / m + 0.3 * pt * wobble(), y0 + (y - y0) * i / m + 3 * pt * wobble(), tol)
      x0 = x; y0 = y
    }
    if (Math.abs(h.sec - sec) > within) wrong++
  }
  return wrong
}
const METER = 1 / 0.6, OUT = 10_000   // WORLD units; 6 km out, 3 m a second
const there = toTrack(Array.from({ length: 4001 }, (_, n) => ({ x: n <= 2000 ? n * 5 : 20_000 - n * 5, y: 0, sec: n })), Array.from({ length: 12 }, (_, i) => ({ km: i + 1, timeSec: 4000 / 12 })))!
for (const m of [15, 50, 200]) for (const step of [2, 8, 30]) {
  const tol = m * METER, far = 8 * tol, half = 4 * tol / 5, what = `tol ${m} m, steps of ${step} pt`
  const at: Held = { sec: 2000 - far / 5, dir: 1, x: OUT - far, y: 0 }, end: [number, number] = [OUT - far, 0]
  const turn = misses(there, at, [[OUT, 0], end], tol, step, 2000 + far / 5, half)
  const early = misses(there, at, [[OUT - tol / 3, 0], end], tol, step, 2000 + far / 5, half)
  const reverse = misses(there, at, [[OUT - 3 * tol, 0], end], tol, step, 2000 - far / 5, half)
  assert.ok(turn <= 6 && early <= 6, `round the turn with a real finger, ${what}: ${turn} and ${early} of 60 wrong`)
  assert.ok(reverse <= 6, `turning round before the turn stays on the way out, ${what}: ${reverse} of 60 wrong`)
}
// Past a side street the runner went up and down again (60 m deep): the dot goes on with the finger
const side = (n: number) => (n <= 400 ? [n * 5, 0] : n <= 420 ? [2000, (n - 400) * 5] : n <= 440 ? [2000, (440 - n) * 5] : [2000 + (n - 440) * 5, 0])
const spur = toTrack(Array.from({ length: 1041 }, (_, n) => ({ x: side(n)[0], y: side(n)[1], sec: n })), [{ km: 1, timeSec: 347 }, { km: 2, timeSec: 347 }, { km: 3, timeSec: 346 }])!
for (const m of [10, 15, 30]) assert.equal(misses(spur, start(300, 1500), [[2600, 0]], m * METER, 8, 560, 15), 0, `past a side street, tol ${m} m`)

// Heart rate from the chart line
assert.equal(hrAt([[100, 110], [150, 161]], t, 0), 105)
assert.equal(hrAt([[100, 110], [150, 161]], t, 1050), 156)
assert.equal(hrAt(null, t, 5), null)

// Speed: a 4-hour run
const big = line(14_400, n => 5 + Math.sin(n)), long = toTrack(big, Array.from({ length: 42 }, (_, i) => ({ km: i + 1, timeSec: 342 })))!
const at0 = performance.now(); paceShades(long); markers(long, 1); passes(long, 5000, 0, 20)
assert.ok(performance.now() - at0 < 200, 'fast enough to run on a touch')
console.log('track.check: all passed')
