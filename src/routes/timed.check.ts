// Run: node src/routes/timed.check.ts
import assert from 'node:assert/strict'
import { asLine, capped, pack, thin, unpack } from './timed.ts'
import { atKm, atSec, endOf, markers, paceAt, toTrack, type Fix } from './track.ts'
import { WORLD, type Pt } from './route.ts'

const UNIT_M = 40_075_017 / WORLD * Math.cos(32 * Math.PI / 180)   // metres per unit, at Tel Aviv
// An hour on winding streets at a changing pace, GPS noise of about a metre, and a 5-minute pause with a walk aside
const fixes: Fix[] = []
let x = 1e6, y = 2e6
for (let s = 0; s <= 3600; s++) {
  const v = (3 + Math.sin(s / 140) * 0.5) / UNIT_M, a = Math.sin(s / 90) * 1.5 + Math.floor(s / 400) * Math.PI / 2
  x += v * Math.cos(a); y += v * Math.sin(a)
  fixes.push({ x: Math.round(x + Math.sin(s * 1.7)), y: Math.round(y + Math.cos(s * 2.3)), sec: s + 0.4, gap: s === 1801 })
  if (s === 1800) { for (let i = 0; i < 300; i++) fixes.push({ x: Math.round(x + i / 3), y: Math.round(y), sec: 1800.4, gap: true }); x += 100 }
}
const splits: { km: number; timeSec: number }[] = []
{ let d = 0, t0 = 0; for (let s = 1; s <= 3600; s++) { d += (3 + Math.sin(s / 140) * 0.5) / 1000; if (d >= splits.length + 1 || s === 3600) { splits.push({ km: s === 3600 ? d : splits.length + 1, timeSec: s - t0 }); t0 = s } } }

const small = unpack(JSON.parse(JSON.stringify(pack({ fixes, sec: 3600.4 }))))!
const full = toTrack(fixes, splits, 3600.4)!, t = toTrack(small.fixes, splits, small.sec)!
assert.ok(small.fixes.length < fixes.length / 4, `${small.fixes.length} points`)
assert.deepEqual([endOf(t).km, endOf(t).sec], [endOf(full).km, endOf(full).sec], 'the same end')
for (const s of splits) assert.ok(Math.abs(atKm(t, s.km).sec - atKm(full, s.km).sec) < 1e-6, 'markers agree with the Splits table')
markers(full, 1).forEach((m, i) => { const n = markers(t, 1)[i]; assert.ok(Math.hypot(n.x - m.x, n.y - m.y) * UNIT_M <= 10, `marker ${m.n}`) })
const off = Array.from({ length: 200 }, (_, i) => Math.abs(paceAt(t, i / 200 * endOf(t).km) - paceAt(full, i / 200 * endOf(t).km))).sort((a, b) => a - b)
assert.ok(off[190] <= 5, `pace ${off[190]}`)
assert.ok(atSec(t, 1800).x > 0)

// points
const kept = thin(fixes)
assert.deepEqual([kept[0].sec, kept.at(-1)!.sec], [0.4, 3600.4], 'first and last')
assert.ok(kept.every((f, i) => !i || f.sec - kept[i - 1].sec <= 10), 'at least every 10 s')
const p = kept.findIndex(f => f.gap)
assert.deepEqual([kept.filter(f => f.gap).length, kept[p - 1].sec, kept[p].sec], [1, 1800.4, 1801.4], 'both sides of the pause')

// hours on one spot still fit; a normal line is sent as it is
let seed = 1
const noise = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 12
const spot = Array.from({ length: 18_000 }, (): Pt => [Math.round(3e7 + noise()), Math.round(4e7 + noise())])
assert.ok(capped(spot).length <= 1500 && JSON.stringify(capped(spot)).length < 100_000, 'a line the server takes')
assert.deepEqual([capped(spot)[0], capped(spot).at(-1)], [spot[0], spot.at(-1)], 'the same ends')
const usual = spot.slice(0, 400)
assert.equal(capped(usual), usual)

// from the server
assert.deepEqual(small.line[0], [fixes[0].x, fixes[0].y])
for (const bad of [null, undefined, 'x', {}, { sec: 1, pts: [1, 2, 3], gaps: [] }, { sec: 1, pts: [1, 2, 3, 4, 'a', 6], gaps: [] }]) assert.equal(unpack(bad), null)
assert.deepEqual(asLine([[1, 2], [3, 4]]), [[1, 2], [3, 4]])
for (const bad of [null, undefined, [], [[1, 2]], [[1, 2], [3]], [[1, 2], ['3', 4]]]) assert.equal(asLine(bad), null)
console.log(`timed.check: all passed (${JSON.stringify(pack({ fixes, sec: 3600 })).length} bytes an hour, pace off ${off[190].toFixed(1)} s/km)`)
