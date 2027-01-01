// Run: node src/utils/stats.check.ts
import assert from 'node:assert/strict'
import { inLast30Days, weeksIn30Days } from './stats.ts'

const run = (date: string, distanceKm: number) => ({ date, distanceKm, timeSec: 0 }) as Parameters<typeof inLast30Days>[0][number]
const today = new Date(2027, 0, 1, 15)   // a Friday; the 30 days start on Thu, Dec 3
const runs = [run('2027-01-01', 5), run('2026-12-27', 10), run('2026-12-26', 7), run('2026-12-03', 3), run('2026-12-02', 99)]
const sun = weeksIn30Days(runs, today, 0), mon = weeksIn30Days(runs, today, 1)
assert.deepEqual(sun.map(w => [w.from.getMonth() + 1, w.from.getDate(), w.km]), [[12, 3, 3], [12, 6, 0], [12, 13, 0], [12, 20, 7], [12, 27, 15]])
assert.deepEqual(mon.map(w => w.from.getDate()), [3, 7, 14, 21, 28])
for (let d = 1; d <= 60; d++) for (const ws of [0, 1] as const) {
  const t = new Date(2026, 9, d), w = weeksIn30Days(runs, t, ws)
  assert.ok(w.length === 5 || w.length === 6, 'five or six weeks')
  assert.ok(Math.abs(w.reduce((s, x) => s + x.km, 0) - inLast30Days(runs, t).reduce((s, r) => s + r.distanceKm, 0)) < 1e-9, 'no run is lost')
}
console.log('stats.check: all passed')
