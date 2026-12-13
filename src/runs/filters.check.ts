// Run: node src/runs/filters.check.ts
import type { Run, SubType } from '../types/index.ts'
import { miToKm, parseDist } from '../utils/units.ts'
import { activeCount, chips, clearGroup, fmtTime, keep, NO_FILTERS, parseTime, subOptions, UNCLASSIFIED, type RunFilters } from './filters.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const run = (id: string, typeId: string | null, km: number, sec: number) => ({ id, typeId, distanceKm: km, timeSec: sec, subType: null }) as unknown as Run
const runs = [run('a', 'int', 10, 2700), run('b', 'tmp', 8, 2400), run('c', null, 5, 1500), run('d', 'long', 21.1, 6600)]
const subKey = (r: Run) => ({ a: 'K800', b: 'K6KM' } as Record<string, string>)[r.id] ?? null
const ids = (f: RunFilters) => runs.filter(r => keep(r, f, subKey)).map(r => r.id)
const F = (p: Partial<RunFilters>): RunFilters => ({ ...NO_FILTERS, ...p })

eq(ids(NO_FILTERS), ['a', 'b', 'c', 'd'], 'no filters keep all')
eq(ids(F({ types: ['int', 'tmp'] })), ['a', 'b'], 'any of the ticked types')
eq(ids(F({ types: [UNCLASSIFIED, 'long'] })), ['c', 'd'], 'Unclassified = no type')
eq(ids(F({ types: ['int', 'tmp'], subKeys: ['K800'] })), ['a'], 'sub-type applies to every run (Tempo hidden)')
eq(ids(F({ km: [8, 12] })), ['a', 'b'], 'distance inclusive')
eq(ids(F({ km: [null, 8] })), ['b', 'c'], 'distance max only')
eq(ids(F({ km: [12, 8] })), ['a', 'b'], 'min > max swapped')
eq(ids(F({ sec: [2400, 3600] })), ['a', 'b'], 'time range')
eq(ids(F({ types: ['int', 'tmp'], km: [9, null] })), ['a'], 'groups combine with AND')

eq([parseTime('45'), parseTime('45:00'), parseTime('1:05:00'), parseTime(' 5:30 '), parseTime('')], [2700, 2700, 3900, 330, null], 'parseTime')
eq([parseTime('1:7x'), parseTime('5:75'), parseTime('1:60:00'), parseTime('0')], [null, null, null, null], 'parseTime rejects bad input')
eq([parseDist('8,5', 'km'), parseDist('12', 'km'), parseDist('', 'km'), parseDist('abc', 'km'), parseDist('0', 'km')], [8.5, 12, null, null, null], 'parseDist km')
eq([fmtTime(2700), fmtTime(3900), fmtTime(330)], ['45:00', '1:05:00', '5:30'], 'fmtTime')

eq([activeCount(NO_FILTERS), activeCount(F({ types: ['int'], km: [8, null], sec: [null, 3600] }))], [0, 3], 'activeCount = groups')
const names = { typeName: (id: string) => ({ int: 'Interval', tmp: 'Tempo', long: 'Long' } as Record<string, string>)[id] ?? 'Unclassified', subLabel: () => '6 × 800 m / 90 s' }
eq(chips(F({ types: ['int', 'tmp'], subKeys: ['K800'], km: [8, 12], sec: [2400, null] }), names).map(c => c.label),
  ['Interval, Tempo', '6 × 800 m / 90 s', '8–12 km', '≥ 40:00'], 'chip labels')
eq(chips(F({ types: ['int', 'tmp', 'long'], subKeys: ['x', 'y'], km: [null, 12], sec: [null, 3900] }), names).map(c => c.label),
  ['Interval +2', '2 sub-types', '≤ 12 km', '≤ 1:05:00'], 'chip labels, many')
eq(chips(F({ km: [miToKm(3), null] }), names, 'mi')[0].label, '≥ 3 mi', 'distance chip in miles')
eq(chips(F({ km: [5, 10] }), names, 'km')[0].label, '5–10 km', 'km chip unchanged')
eq(clearGroup(F({ types: ['int'], km: [8, 12] }), 'km'), F({ types: ['int'] }), 'clearGroup')

const s800: SubType = { blocks: [{ reps: 6, steps: [{ km: 0.8, effort: 'work' }, { sec: 90, effort: 'rest' }] }] }
const s6k: SubType = { blocks: [{ reps: 1, steps: [{ km: 6, effort: 'work' }] }] }
const sr = (id: string, typeId: string, sub: SubType) => ({ ...run(id, typeId, 10, 3000), subType: sub }) as Run
const subRuns = [sr('x', 'int', s800), sr('y', 'tmp', s6k), sr('z', 'int', s800)]
const eff = { x: s800, y: s6k, z: s800 }
eq(subOptions(subRuns, eff, ['int', 'tmp']).length, 2, 'sub-type options merged, no duplicates')
eq(subOptions(subRuns, eff, [UNCLASSIFIED]).length, 0, 'Unclassified has no sub-types')

console.log('filters.check: all passed')
