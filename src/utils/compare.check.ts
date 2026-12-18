// Run: node src/utils/compare.check.ts
import type { Run } from '../types'
import { COMPARE_METRICS, betterValue, distanceLabel, paceTakeaway } from './compare.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  if (actual !== expected) throw new Error(`${msg}: expected ${String(expected)}, got ${String(actual)}`)
}

const base: Run = {
  id: 'x', healthkitUuid: 'x', typeId: null, name: 'x', date: '2026-01-01', startedAt: null,
  distanceKm: 10, timeSec: 3000, avgHr: 150, maxHr: 170, minHr: 120,
  elevGain: 50, cadence: 170, strideM: null, calories: 600, source: 'apple_health', notes: null,
  segments: null, splits: [], splitsMi: null, weather: null, hrHist: null, hrCurve: null,
  needsType: false,
  shoeId: null,
  subType: null,
}
const run = (o: Partial<Run>): Run => ({ ...base, ...o })
const S: [number, number, number, number] = [114, 133, 152, 171]
const metric = (label: string) => {
  const m = COMPARE_METRICS.find(x => x.label === label)
  if (!m) throw new Error(`missing metric ${label}`)
  return m
}

eq(COMPARE_METRICS.length, 10, 'row count')
eq(betterValue(metric('Distance'), run({ distanceKm: 10 }), run({ distanceKm: 12 }), S), 'b', 'higher wins')
eq(betterValue(metric('Time'), run({ timeSec: 2900 }), run({ timeSec: 3000 }), S), 'a', 'lower wins')
eq(betterValue(metric('Avg pace'), run({ timeSec: 3000 }), run({ timeSec: 2900 }), S), 'b', 'faster pace wins')
eq(betterValue(metric('Avg HR'), run({ avgHr: 150 }), run({ avgHr: 150 }), S), null, 'tie')
eq(betterValue(metric('Calories'), run({ calories: 300 }), run({ calories: 600 }), S), null, 'none rule')
eq(betterValue(metric('Avg HR'), run({ avgHr: null }), run({ avgHr: 140 }), S), null, 'missing value')
eq(metric('Avg pace').get(run({ distanceKm: 0 }), S), null, 'zero distance pace')
eq(metric('Time').fmt(2892, { dist: 'km', temp: 'c' }), '48:12', 'time format')
eq([metric('Weather').fmt(20, { dist: 'km', temp: 'c' }), metric('Weather').fmt(20, { dist: 'mi', temp: 'f' })].join(), '20°C,68°F', 'weather follows the temperature unit')

eq(distanceLabel(run({ distanceKm: 8.02 }), run({ distanceKm: 7.98 })), 'Same distance, a fair comparison', 'same at 0.1 km')
eq(distanceLabel(run({ distanceKm: 8 }), run({ distanceKm: 8.5 })), 'Similar distance', 'within 10%')
eq(distanceLabel(run({ distanceKm: 5 }), run({ distanceKm: 12 })), 'Different distances', 'far apart')
eq(paceTakeaway(run({ date: '2026-11-14', timeSec: 3350 }), run({ timeSec: 3500 })), 'Nov 14 was 15 sec/km faster', 'A faster')
eq(paceTakeaway(run({ date: '2026-11-14', timeSec: 3500 }), run({ timeSec: 3350 })), 'Nov 14 was 15 sec/km slower', 'A slower')
eq(paceTakeaway(run({ timeSec: 3000 }), run({ timeSec: 3002 })), 'Same average pace', 'rounds to same')

eq(metric('Primary zone').get(run({ hrHist: { '140': 300, '160': 450 } }), S), 4, 'primary zone from histogram')

console.log('compare.check: all passed')
