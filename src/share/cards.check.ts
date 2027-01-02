// Run: node src/share/cards.check.ts
import assert from 'node:assert/strict'
import { BADGES, type RunBadge } from '../achievements/badges.ts'
import type { Pt } from '../routes/route.ts'
import type { Run, Segment } from '../types/index.ts'
import { badgeScene, raceScene, splitsScene, workoutScene } from './cards.ts'
import type { Scene } from './scene.ts'

/** Everything lies inside the picture, texts by a generous guess of their width; no NaN; texts on one height don't touch. */
function good(s: Scene | null, what: string): Scene {
  assert.ok(s, what)
  for (const l of s.lines) for (let i = 0; i < l.pts.length; i += 2) assert.ok(l.pts[i] >= 0 && l.pts[i] <= s.width && l.pts[i + 1] >= 0 && l.pts[i + 1] <= s.height, `${what}: ${l.pts[i]}, ${l.pts[i + 1]}`)
  const half = (t: Scene['texts'][number]) => [...t.text].length * t.size * 0.3
  for (const t of s.texts) assert.ok(t.x - half(t) >= 0 && t.x + half(t) <= s.width && t.y - t.size * 0.6 >= 0 && t.y + t.size * 0.6 <= s.height && t.size >= 6, `${what}: "${t.text}" ${t.size} at ${t.x}, ${t.y}`)
  for (const [i, a] of s.texts.entries()) for (const b of s.texts.slice(i + 1) as Scene['texts']) {
    const apart: boolean = Math.abs(a.x - b.x) >= (half(a) + half(b)) * 0.93 || Math.abs(a.y - b.y) >= (a.size + b.size) * 0.5
    assert.ok(apart, `${what}: "${a.text}" and "${b.text}" touch`)
  }
  assert.ok(!s.texts.some(t => /bpm|NaN|Infinity|undefined|null/.test(t.text)), what)
  return s
}
const line = Array.from({ length: 100 }, (_, i): Pt => [3e7 + 4000 * Math.cos(i / 50 * Math.PI), 2e7 + 2500 * Math.sin(i / 50 * Math.PI)])
const splits = (n: number, rest = 0, slow = 300) => [...Array.from({ length: n }, (_, i) => ({ km: i + 1, timeSec: slow + (i * 37) % 50, avgHr: 150 })), ...(rest ? [{ km: n + rest, timeSec: slow * rest, avgHr: 150 }] : [])]
const run = (n: number, rest = 0, slow = 300) => ({ name: 'Morning run', date: '2027-01-01', distanceKm: n + rest, timeSec: splits(n, rest, slow).reduce((s, x) => s + x.timeSec, 0), splits: splits(n, rest, slow), splitsMi: null, segments: null }) satisfies Partial<Run>

// Splits
for (const n of [2, 5, 10, 12, 13, 14, 15, 21, 30, 42, 100]) for (const l of [line, null]) for (const u of ['km', 'mi'] as const) for (const slow of [200, 300, 700]) {
  const s = good(splitsScene(run(n, 0.4, slow), l, '#3A9D5D', u), `splits ${n} ${slow} ${u}`)
  assert.equal(s.lines.filter(x => x.fill).length, n, 'a bar per full km; the 0.4 at the end is none')
}
assert.equal(splitsScene(run(1, 0.9), line, '#3A9D5D', 'km'), null, 'one km is no comparison')
assert.equal(splitsScene({ ...run(0), splits: [] }, null, '#3A9D5D', 'km'), null)
good(splitsScene({ ...run(10), name: 'A very long name somebody gave to a run with the whole running group in the park' }, line, '#3A9D5D', 'km'), 'long name')

// Achievement: every badge, every place
for (const badge of BADGES) for (const place of [1, 2, 3, null] as const) for (const value of badge.family === 'distance' ? [1361, 21_600] : badge.key === 'longKm' ? [100.25] : [14_400]) {
  const won: RunBadge = { badge, place, earned: true, value }
  good(badgeScene([won], run(10), 'mi'), `${badge.key} ${place}`)
}
const fastest = (place: 1 | 2 | null) => badgeScene([{ badge: BADGES[0], place, earned: true, value: 1361 }], run(10), 'km')!.texts.map(t => t.text)
assert.deepEqual(fastest(1).slice(0, 4), ['5K', 'My fastest 5K', '22:41', '4:32/km'])
assert.equal(fastest(2)[1], 'My 2nd fastest 5K'); assert.equal(fastest(null)[1], 'My first 5K')
assert.equal(badgeScene([], run(10), 'km'), null)

// Workout
const rep = (type: Segment['type'], km: number, sec: number): Segment => ({ type, label: '', distanceKm: km, timeSec: sec, avgHr: 160 })
const sets = (n: number): Segment[] => [rep('warmup', 2, 700), ...Array.from({ length: n }, (_, i) => [rep('rep', 0.8, 200 + i % 5), rep('rest', 0.2, 90)]).flat(), rep('cooldown', 1, 360)]
const row = (work: string, rest: string | null = null) => ({ work, rest })
for (const n of [2, 5, 8, 16, 17, 40]) for (const blocks of [[row('5 × 800 m', '1:30 min')], [row('5 × (2 min fast, 1 min steady, 1 min easy)')], [row('4 × 400 m', '1 min'), row('4 × 200 m', '45 sec'), row('2 km'), row('1 km')]])
  good(workoutScene({ ...run(12), segments: sets(n) }, 'Interval', blocks, 'km'), `workout ${n}, ${blocks.length} blocks`)
assert.equal(workoutScene({ ...run(12), segments: sets(5) }, 'Interval', [row('5 × 800 m')], 'km')!.lines.length, 5, 'only work steps')
assert.equal(workoutScene({ ...run(12), segments: sets(1) }, 'Tempo', [row('20 min')], 'km'), null)
assert.equal(workoutScene({ ...run(12), segments: sets(5) }, 'Easy', [], 'km'), null)

// Race
for (const name of ['Jerusalem Marathon', 'Ten', 'The International Sea of Galilee Winter Half Marathon and Family Run', 'Donaudampfschifffahrtsgesellschaftslauf'])
  for (const l of [line, null]) good(raceScene({ name }, { ...run(42), timeSec: 15_138 }, l, 'km'), name)
assert.equal(raceScene(undefined, run(42), line, 'km'), null)
console.log('cards.check: all passed')
