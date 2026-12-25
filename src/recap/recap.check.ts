// Run: node src/recap/recap.check.ts
import assert from 'node:assert/strict'
import type { Pt } from '../routes/route.ts'
import type { Run, RunType } from '../types/index.ts'
import { cardsOf, type Frame, type Look } from './cards.ts'
import { homeYear, recapYears, yearFacts } from './recap.ts'

let no = 0
const run = (date: string, distanceKm: number, more: Partial<Run> = {}): Run => ({
  id: `r${++no}`, healthkitUuid: '', typeId: null, name: 'Run', date, startedAt: `${date}T06:00:00Z`, distanceKm, timeSec: Math.round(distanceKm * 360),
  avgHr: null, maxHr: null, minHr: null, elevGain: null, cadence: null, strideM: null, calories: null, source: 'apple_health', notes: null, segments: null,
  splits: [], splitsMi: null, bests: {}, weather: null, hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...more,
})
const type = (id: string, name: string, hue: number): RunType => ({ id, name, hue, defaultShoeId: null })
const types = { l: type('l', 'Long', 220), i: type('i', 'Interval', 320) }

// when: the current year is there from 5 runs on, Home offers it from Dec 26 to Jan 14
const five = ['01-01', '02-01', '03-01', '04-01', '05-01'].map(d => run(`2026-${d}`, 5))
assert.deepEqual(recapYears(five, '2025-12-31'), [], 'a date in the future is no year yet')
assert.deepEqual(recapYears(five, '2026-05-01'), [{ year: 2026, runs: 5, km: 25 }])
assert.deepEqual(recapYears(five, '2027-06-01'), [{ year: 2026, runs: 5, km: 25 }])
assert.deepEqual(recapYears(five.slice(1), '2027-06-01'), [], 'four runs are too few')
assert.deepEqual(recapYears([...five, ...five.map(r => ({ ...r, date: r.date.replace('2026', '2024') }))], '2027-01-01').map(y => y.year), [2026, 2024])
assert.deepEqual(['2026-12-25', '2026-12-26', '2026-12-31', '2027-01-01', '2027-01-14', '2027-01-15'].map(homeYear), [null, 2026, 2026, 2026, 2026, null])
assert.equal(yearFacts(five, types, 2025, '2026-12-28'), null)
assert.equal(yearFacts(five, types, 2026, '2026-05-01')!.running, true)

// totals, ties, and the year before
const f = yearFacts(five, types, 2026, '2026-12-28')!
assert.equal(f.km, 25); assert.equal(f.runs, 5); assert.equal(f.running, true); assert.equal(f.sec, 9000)
assert.equal(f.month!.best, 0, 'a tie: the earlier month')
assert.equal(f.longest.date, '2026-01-01', 'a tie: the earlier run')
assert.equal(f.more, null); assert.equal(f.types, null); assert.deepEqual(f.bests, [], 'a first year has no new bests')
assert.equal(yearFacts(five, types, 2026, '2027-01-02')!.running, false)
const before = five.map(r => ({ ...r, id: 'b' + r.id, date: r.date.replace('2026', '2025'), startedAt: null, distanceKm: 4 }))
assert.deepEqual(yearFacts([...five, ...before], types, 2026, '2027-01-02')!.more, { km: 5, than: 2025 })
assert.equal(yearFacts([...five, ...before.map(r => ({ ...r, distanceKm: 9 }))], types, 2026, '2027-01-02')!.more, null, 'less is not mentioned')
assert.equal(yearFacts([...five, ...before.slice(1)], types, 2026, '2027-01-02')!.more, null, 'four runs are no year to compare with')
assert.equal(yearFacts(five.map(r => ({ ...r, date: '2026-05-0' + r.date[6] })), types, 2026, '2027-01-02')!.month, null, 'one month: no best month')
assert.equal(yearFacts([...five, run('2026-12-27', 50)], types, 2026, '2026-12-28')!.month!.running, true)

// favorite type: runs decide, then distance; a deleted type counts as none
const typed = [...Array.from({ length: 5 }, (_, i) => run(`2026-06-1${i}`, 5, { typeId: 'l' })), ...Array.from({ length: 5 }, (_, i) => run(`2026-07-1${i}`, 6, { typeId: 'i' }))]
const ty = yearFacts([...typed, run('2026-08-01', 5, { typeId: 'gone' })], types, 2026, '2027-01-02')!.types!
assert.deepEqual(ty, { list: [{ name: 'Interval', hue: 320, n: 5 }, { name: 'Long', hue: 220, n: 5 }], typed: 10 })
assert.equal(yearFacts(typed.slice(1), types, 2026, '2027-01-02')!.types, null, 'nine typed runs are too few')

// new bests: against every earlier run; slower ones and equal ones don't count
const old = run('2023-05-05', 10.1, { bests: { '5': 1700, '10': 3400 } })
const now = [...five.slice(1), run('2026-11-11', 15.5, { bests: { '5': 1633, '10': 3400, '15': 6753 } })]
assert.deepEqual(yearFacts([old, ...now.map(r => (r.bests?.['5'] ? r : { ...r, distanceKm: 3 }))], types, 2026, '2027-01-02')!.bests,
  [{ name: '5K', sec: 1633, before: 1700 }, { name: '15K', sec: 6753, before: null }])

// every frame of every card: no NaN; the finished one lies inside and is plain (while it moves, things may come from outside)
function sound(s: Frame, what: string, inside = true) {
  const ok = (x: number, y: number, rx: number, ry: number) => assert.ok(!inside ? Number.isFinite(x + y + rx + ry) : x - rx >= -0.01 && x + rx <= s.width + 0.01 && y - ry >= -0.01 && y + ry <= s.height + 0.01, `${what}: ${x}, ${y}, ${rx}`)
  for (const l of s.lines) { assert.ok(l.pts.length >= 4, what); for (let i = 0; i < l.pts.length; i += 2) ok(l.pts[i], l.pts[i + 1], l.width / 2, l.width / 2) }
  for (const t of s.texts) { assert.ok(!/NaN|Infinity|undefined/.test(t.text), `${what}: ${t.text}`); ok(t.x, t.y, t.text.length * t.size * 0.3, t.size * 0.6) }
}
const loop = Array.from({ length: 301 }, (_, i): Pt => [3e7 + 4000 * Math.cos(i / 150 * Math.PI), 2e7 + 2500 * Math.sin(i / 150 * Math.PI)])
const routes: (Pt[] | null)[] = [null, loop, [[3e7, 2e7], [3e7 + 20000, 2e7]], [[3e7, 2e7], [3e7, 2e7 + 20000]], [[3e7, 2e7], [3e7, 2e7], [3e7 + 5, 2e7 + 5]]]
const huge = Array.from({ length: 366 }, (_, i) => run(new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10), i ? 42.2 : 101.25, { typeId: i % 2 ? 'l' : 'i', bests: { '5': 1400, '10': 3000, '15': 5000, '21': 7000, '42': 15000, '50': 20000 } }))
const small = run('2023-01-01', 60, { bests: { '5': 1900, '10': 3900, '15': 6000, '21': 9000, '42': 19900, '50': 30000 } })
const years = [f, yearFacts([small, ...huge], types, 2024, '2025-01-02')!, yearFacts([old, ...typed, ...now], types, 2026, '2026-12-28')!]
assert.equal(years[1].days.length, 366); assert.equal(years[1].bests.length, 4)
assert.deepEqual(years[1].bests.map(b => b.name), ['15K', 'Half marathon', 'Marathon', '50K'], 'the longest four, short to long')
assert.equal(years[1].beaten, 6, 'the headline counts all of them')
assert.equal(cardsOf(years[1], 'bold', 'km', null).find(c => c.key === 'bests')!.at(Infinity).texts[1].text, '6')
for (const y of years) for (const look of ['bold', 'light'] as Look[]) for (const u of ['km', 'mi'] as const) for (const r of routes) for (const c of cardsOf(y, look, u, r)) {
  for (let t = 0; t <= c.ms; t += 90) sound(c.at(t), `${c.key} at ${t}`, false)
  const end = c.at(Infinity)
  sound(end, c.key)
  assert.ok(end.texts.every(t => t.opacity == null && t.scale == null), c.key + ' ends plain')
  assert.ok(!end.over?.length && !end.lines.some(l => l.width === 6 && l.color.length === 9), c.key + ' ends without confetti')
  assert.deepEqual(c.at(c.ms), end, `${c.key} is finished after ${c.ms} ms`)
}
for (const name of ['Long run with friends and dogs', 'MMMMMMMMMMMMMMMM', '長距離走長距離走長距離走長距離走長距離走']) {
  const c = cardsOf({ ...years[2], types: { typed: 20, list: [{ name, hue: 20, n: 15 }, { name, hue: 70, n: 5 }] } }, 'bold', 'km', null).find(c => c.key === 'type')!
  sound(c.at(Infinity), name)
  for (const t of c.at(Infinity).texts) assert.ok([...t.text].length <= 27, name + ' is cut')
}
const keys = (y: typeof f) => cardsOf(y, 'bold', 'km', null).map(c => c.key)
assert.deepEqual(keys(years[0]), ['all', 'year', 'longest', 'average', 'time', 'month'], 'five runs: no time of day')
assert.deepEqual(keys(years[2]), ['all', 'year', 'bests', 'longest', 'average', 'time', 'month', 'when', 'type'])
const first = cardsOf(years[1], 'bold', 'km', null)[1]
assert.equal(first.at(Infinity).texts[0].text, 'Distance in 2024')
assert.equal(first.at(Infinity).lines.length, 366 * 2, 'a leap year has 366 days')
assert.equal(first.at(0).lines.length, 0, 'it starts empty')
assert.match(cardsOf(f, 'bold', 'mi', null)[1].says, /^Distance in 2026 so far: 15\.5 mi, 5 runs$/)
assert.match(cardsOf(f, 'bold', 'km', null)[0].says, /Total time 2 h 30 min.*Average distance 5\.0 km, Average time 30:00/)
assert.equal(years[2].when!.timed, 15); assert.equal(years[2].when!.hours.reduce((a, b) => a + b), 15)
console.log('recap.check: all passed')
