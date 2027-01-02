// Run: node src/utils/compare.check.ts
import type { Run } from '../types'
import type { FriendRun } from '../friends/friends'
import { COMPARE_METRICS, betterValue, distanceLabel, hiddenOf, hiddenText, metricsFor, nearest, noChart, ownSide, paceTakeaway, type CompareSide } from './compare.ts'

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
const side = (o: Partial<Run> = {}) => ownSide(run(o), S)
const dana = { id: 'd', username: 'dana', name: 'Dana Levi' }
const theirs = (o: Partial<Run> = {}, x: Partial<CompareSide> = {}): CompareSide => ({ run: run(o), zones: null, person: dana, hidden: [], ...x })
const metric = (label: string) => {
  const m = COMPARE_METRICS.find(x => x.label === label)
  if (!m) throw new Error(`missing metric ${label}`)
  return m
}

eq(COMPARE_METRICS.length, 10, 'row count')
eq(betterValue(metric('Distance'), side({ distanceKm: 10 }), side({ distanceKm: 12 })), 'b', 'higher wins')
eq(betterValue(metric('Time'), side({ timeSec: 2900 }), side({ timeSec: 3000 })), 'a', 'lower wins')
eq(betterValue(metric('Avg pace'), side({ timeSec: 3000 }), side({ timeSec: 2900 })), 'b', 'faster pace wins')
eq(betterValue(metric('Avg HR'), side({ avgHr: 150 }), side({ avgHr: 150 })), null, 'tie')
eq(betterValue(metric('Calories'), side({ calories: 300 }), side({ calories: 600 })), null, 'none rule')
eq(betterValue(metric('Avg HR'), side({ avgHr: null }), side({ avgHr: 140 })), null, 'missing value')
eq(metric('Avg pace').get(side({ distanceKm: 0 })), null, 'zero distance pace')
eq(metric('Time').fmt(2892, { dist: 'km', temp: 'c' }), '48:12', 'time format')
eq([metric('Weather').fmt(20, { dist: 'km', temp: 'c' }), metric('Weather').fmt(20, { dist: 'mi', temp: 'f' })].join(), '20°C,68°F', 'weather follows the temperature unit')

eq(distanceLabel(run({ distanceKm: 8.02 }), run({ distanceKm: 7.98 })), 'Same distance, a fair comparison', 'same at 0.1 km')
eq(distanceLabel(run({ distanceKm: 8 }), run({ distanceKm: 8.5 })), 'Similar distance', 'within 10%')
eq(distanceLabel(run({ distanceKm: 5 }), run({ distanceKm: 12 })), 'Different distances', 'far apart')
eq(paceTakeaway(side({ date: '2026-11-14', timeSec: 3350 }), side({ timeSec: 3500 })), 'Nov 14 was 15 sec/km faster', 'A faster')
eq(paceTakeaway(side({ date: '2026-11-14', timeSec: 3500 }), side({ timeSec: 3350 })), 'Nov 14 was 15 sec/km slower', 'A slower')
eq(paceTakeaway(side({ timeSec: 3000 }), side({ timeSec: 3002 })), 'Same average pace', 'rounds to same')

eq(metric('Primary zone').get(side({ hrHist: { '140': 300, '160': 450 } })), 4, 'primary zone from histogram')

// RA-53: my run with someone else's
eq(metricsFor(side()).length, 10, 'two own runs keep every row')
eq(metricsFor(theirs()).map(m => m.label).join(), 'Distance,Time,Avg pace,Avg HR,Max HR,Elevation,Cadence,Primary zone', 'rows with a person')
eq(betterValue(metric('Time'), side({ timeSec: 2900 }), theirs({ timeSec: 3000 })), 'a', 'time can be highlighted')
eq(betterValue(metric('Avg HR'), side({ avgHr: 150 }), theirs({ avgHr: 140 })), null, 'heart rate never between two people')
eq(metric('Primary zone').get(theirs({}, { zones: [0, 10, 300, 20, 0] })), 3, 'primary zone from the sent zones')
eq(metric('Primary zone').get(theirs()), null, 'no zones')
const sent = { splits: [], avgHr: null, elevGain: undefined } as unknown as FriendRun
eq(hiddenOf(sent).join(), 'elevation,cadence', 'null = shared without data, missing = not shared')
eq(hiddenText(theirs({}, { hidden: ['splits'] })), null, 'splits are not said under the table')
eq(hiddenText(theirs({}, { hidden: ['heart rate'] })), "Dana doesn't share heart rate.", 'one')
eq(hiddenText(theirs({}, { hidden: ['splits', 'heart rate', 'elevation', 'cadence'] })), "Dana doesn't share heart rate, elevation or cadence.", 'three')
eq(hiddenText(side()), null, 'own run')
const km = [{ km: 1, timeSec: 300 }] as Run['splits']
eq(noChart(side(), side(), 'km'), null, 'own runs always have the chart')
eq(noChart(side({ splits: km }), theirs({ splits: km }), 'km'), null, 'both have splits')
eq(noChart(side(), theirs({ splits: km }), 'km'), 'Your run has no splits.', 'mine has none')
eq(noChart(side(), theirs({}, { hidden: ['splits'] }), 'mi'), "Dana doesn't share splits, so there is no pace by mile.", 'not shared')
eq(noChart(side(), theirs(), 'km'), "Dana's run has no splits.", 'shared, none there')
eq(paceTakeaway(side({ timeSec: 3000 }), theirs({ timeSec: 3120 })), 'You were 12 sec/km faster than Dana', 'faster')
eq(paceTakeaway(side({ timeSec: 3120 }), theirs({ timeSec: 3000 }), 'mi'), 'You were 19 sec/mi slower than Dana', 'slower, miles')
eq(paceTakeaway(side(), theirs({ distanceKm: 0 })), null, 'no distance, no pace')
const ids = (rs: Run[]) => rs.map(r => r.id).join()
eq(ids(nearest([run({ id: 'a', distanceKm: 20 }), run({ id: 'b', distanceKm: 9, date: '2026-01-01' }), run({ id: 'c', distanceKm: 11, date: '2026-02-01' }), run({ id: 'd', distanceKm: 10.1 })], 10)), 'd,c,b', 'nearest, the newer first when equal')

console.log('compare.check: all passed')
