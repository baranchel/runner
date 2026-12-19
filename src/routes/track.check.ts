// Run: node src/routes/track.check.ts
import assert from 'node:assert/strict'
import { atKm, atSec, endOf, hrAt, markers, paceAt, paceShades, passes, SHADES, slice, tapped, toTrack as track, type Fix } from './track.ts'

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
near(tapped(back, 1000, 8, 20, null)!, 200, 0.5)
near(tapped(back, 1002, 5, 20, two[0].sec)!, 850, 1, 'again = the next pass')
near(tapped(back, 1060, 5, 80, two[0].sec)!, 838, 1, 'also when the finger lands a bit further')
near(tapped(back, 940, 5, 80, two[0].sec)!, 862, 1, 'or a bit before')
near(tapped(back, 1000, 8, 20, two[1].sec)!, 200, 0.5, 'after the last pass the first')
near(tapped(back, 500, 0, 20, two[0].sec)!, 100, 0.5, 'another place starts at its first pass')
assert.equal(tapped(back, 1000, 500, 20, 200), null)
// Laps of a 400 m track
const laps = toTrack(Array.from({ length: 1051 }, (_, n) => ({ x: 600 * Math.cos(n / 105 * 2 * Math.PI), y: 600 * Math.sin(n / 105 * 2 * Math.PI), sec: n })), splits)!
assert.equal(passes(laps, 0, 600, 40).length, 10)
let lap: number | null = null
const seen = [0, 25, -25, 20, -20].map(dx => Math.floor((lap = tapped(laps, dx, 600, 60, lap))! / 105))
assert.deepEqual(seen, [0, 1, 2, 3, 4], 'five taps, five laps')

// Heart rate from the chart line
assert.equal(hrAt([[100, 110], [150, 161]], t, 0), 105)
assert.equal(hrAt([[100, 110], [150, 161]], t, 1050), 156)
assert.equal(hrAt(null, t, 5), null)

// Speed: a 4-hour run
const big = line(14_400, n => 5 + Math.sin(n)), long = toTrack(big, Array.from({ length: 42 }, (_, i) => ({ km: i + 1, timeSec: 342 })))!
const at0 = performance.now(); paceShades(long); markers(long, 1); passes(long, 5000, 0, 20)
assert.ok(performance.now() - at0 < 200, 'fast enough to run on a tap')
console.log('track.check: all passed')
