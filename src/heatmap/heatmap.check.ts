// Run: node src/heatmap/heatmap.check.ts
import assert from 'node:assert/strict'
import { heat, layout, pick } from './heatmap.ts'

const today = '2026-12-18'   // a Friday
const r = (date: string, distanceKm: number) => ({ date, distanceKm })
const on = (h: ReturnType<typeof heat>, d: string) => h.days.find(x => x.date === d)!

// Month: December 2026 starts on a Tuesday
const m = heat([r('2026-12-01', 5), r('2026-12-08', 10), r('2026-12-08', 2), r('2026-12-15', 20), r('2026-11-30', 8)], 'month', today, 1)
assert.deepEqual([m.days.length, m.cols, m.rows], [31, 7, 5])
assert.deepEqual([on(m, '2026-12-01').col, on(m, '2026-12-01').row, on(m, '2026-12-31').row], [1, 0, 4], 'Monday first')
assert.equal(on(heat([], 'month', today, 0), '2026-12-01').col, 2, 'Sunday first')
assert.deepEqual(m.stats, { weeks: 3, longestKm: 20, daysRun: 3 }, 'longest = one run, not a day; two runs on one day = one day')
assert.equal(on(m, '2026-12-08').km, 12)
assert.deepEqual([on(m, '2026-12-01').level, on(m, '2026-12-08').level, on(m, '2026-12-15').level, on(m, '2026-12-02').level], [2, 3, 4, 0])
assert.deepEqual([on(m, '2026-12-18').future, on(m, '2026-12-19').future], [false, true])

// 20 weeks and a year end today, in the last column
const w = heat([r('2026-12-18', 5), r('2026-12-10', 5), r('2026-11-24', 5), r('2020-01-01', 99)], '20w', today, 1)
assert.deepEqual([w.cols, w.rows, w.days.length, w.days[0].date], [20, 7, 19 * 7 + 5, '2026-08-03'])
assert.deepEqual([on(w, today).col, on(w, today).row], [19, 4])
assert.deepEqual(w.stats, { weeks: 2, longestKm: 5, daysRun: 3 }, 'runs before the view do not count')
assert.equal(on(w, today).level, 4, 'equal days share the top level')
assert.deepEqual(w.months.map(x => x.month), [7, 8, 9, 10, 11])
assert.equal(heat([], 'year', today, 0).cols, 53)
assert.deepEqual(heat([], 'year', today, 1).stats, { weeks: 0, longestKm: 0, daysRun: 0 })

// Taps
const l = layout(w, '20w', 311)
assert.ok(Math.abs(20 * l.cw + 19 * l.gap - 311) < 1e-9, 'fills the width')
const at = (d: { col: number; row: number }, g = l) => [d.col * (g.cw + g.gap) + g.cw / 2, g.top + d.row * (g.ch + g.gap) + g.ch / 2] as const
assert.equal(pick(w.days, l, ...at(on(w, '2026-12-17')))?.date, today, 'next to a run → the run')
assert.equal(pick(w.days, l, ...at(on(w, '2026-09-01')))?.date, '2026-09-01', 'no run near → the day itself')
const lm = layout(m, 'month', 311)
assert.equal(pick(m.days, lm, ...at(on(m, '2026-12-02'), lm))?.date, '2026-12-02', 'Month: exactly the tapped day')
assert.equal(pick(m.days, lm, ...at(on(m, '2026-12-25'), lm)), null, 'not a future day')
assert.deepEqual([on(heat([r(today, 0)], 'month', today, 1), today).level, heat([r(today, 0)], 'month', today, 1).stats.daysRun], [0, 0], 'a 0 km run is no run')

// RA-64: the type of a day = its longest run's
const t = (date: string, distanceKm: number, typeId: string | null) => ({ date, distanceKm, typeId })
const y = heat([t('2026-12-01', 3, 'easy'), t('2026-12-01', 12, 'long'), t('2026-12-01', 5, 'race'), t('2026-12-02', 9, null), t('2026-12-02', 4, 'easy'), t('2026-12-03', 0, 'easy')], 'month', today, 1)
const typeOn = (d: string) => [on(y, d).typeId, on(y, d).runs]
assert.deepEqual(typeOn('2026-12-01'), ['long', 3], 'the longest run wins, wherever it is in the list')
assert.deepEqual(typeOn('2026-12-02'), [null, 2], 'the longest run has no type')
assert.deepEqual([typeOn('2026-12-03'), typeOn('2026-12-04')], [[null, 0], [null, 0]], 'no run')
console.log('heatmap.check: all passed')
