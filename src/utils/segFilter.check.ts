// Run: node src/utils/segFilter.check.ts
import type { Effort, Segment, SubType } from '../types/index.ts'
import { applyFilter, kindsIn, NO_FILTER, totals, userEfforts, workOptions } from './segFilter.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const B: [number, number, number, number] = [0, 0, 1, 1]
const seg = (type: Segment['type'], km: number, sec: number, avgHr: number | null, goal?: { km?: number; sec?: number; effort: Effort; kind: 'work' | 'recovery' }): Segment =>
  ({ type, label: type, distanceKm: km, timeSec: sec, avgHr, ...(goal ? { goal: { ...goal, block: B } } : {}) })

// warm-up, 800 F, rec 90 s, 400 F, rec (float pace → 'main'), 400 S, cool-down
const run: Segment[] = [
  seg('warmup', 2, 600, 130),
  seg('rep', 0.81, 180, 170, { km: 0.8, effort: 'fast', kind: 'work' }),
  seg('rest', 0.2, 90, 150, { sec: 90, effort: 'rest', kind: 'recovery' }),
  seg('rep', 0.4, 85, 172, { km: 0.4, effort: 'fast', kind: 'work' }),
  seg('main', 0.25, 90, 155, { sec: 90, effort: 'steady', kind: 'recovery' }),
  seg('main', 0.4, 100, null, { km: 0.4, effort: 'steady', kind: 'work' }),
  seg('cooldown', 1, 360, 140),
]

// the user saved: 800 F / rest, 400 F / 90 s S-recovery, 400 S
const saved: SubType = { blocks: [{ reps: 1, steps: [
  { km: 0.8, effort: 'fast' }, { sec: 90, effort: 'rest' }, { km: 0.4, effort: 'fast' }, { km: 0.4, effort: 'steady' }] }] }
const eff = userEfforts(run, saved)
const none = userEfforts(run, null)

eq(eff, [null, 'fast', null, 'fast', null, 'steady', null], 'saved efforts land on the Work steps in order')
eq(none.every(e => e == null), true, 'nothing saved → no efforts (the app\'s guess in goal.effort never counts)')
eq(userEfforts(run, { blocks: [{ reps: 2, steps: [{ km: 0.4, effort: 'fast' }] }] }).every(e => e == null), true, 'count mismatch → none')
eq(kindsIn(run), ['work', 'recovery', 'warmup', 'cooldown'], 'all kinds, fixed order')
eq(kindsIn([run[1], run[3]]), [], 'one kind → no pills')
eq(workOptions(run, eff), { amounts: ['800 m', '400 m'], efforts: ['fast', 'steady'] }, 'work options')
eq(workOptions(run, none), { amounts: ['800 m', '400 m'], efforts: [] }, 'no saved sub-type → amount pills only')
eq(workOptions([run[1], run[2]], [null, null]), { amounts: [], efforts: [] }, 'one work value → no sub pills')
eq(applyFilter(run, NO_FILTER, eff).length, 7, 'no filter keeps all')
eq(applyFilter(run, { kind: 'recovery', amount: null, effort: null }, eff).map(r => r.n), [3, 5], 'float-pace recovery counts as recovery')
eq(applyFilter(run, { kind: 'work', amount: '400 m', effort: null }, eff).map(r => r.n), [4, 6], '400 m, original numbers')
eq(applyFilter(run, { kind: 'work', amount: '400 m', effort: 'fast' }, eff).map(r => r.n), [4], 'amount + effort')
eq(applyFilter(run, { kind: 'work', amount: null, effort: 'steady' }, eff).map(r => r.n), [6], 'effort only')

const t = totals([run[1], run[3]])   // 0.8 km (goal reached) + 0.4 km, 265 s
eq([+t.km.toFixed(2), t.sec, Math.round(t.pace), t.avgHr], [1.2, 265, 221, 171], 'totals: planned distance, time-weighted HR')
eq(totals([run[5]]).avgHr, null, 'no HR → null')
eq(totals([]).pace, 0, 'empty → pace 0')

const plainSaved: SubType = { blocks: [{ reps: 1, steps: [
  { km: 0.8, effort: 'work' }, { sec: 90, effort: 'rest' }, { km: 0.4, effort: 'work' }, { km: 0.4, effort: 'work' }] }] }
eq(workOptions(run, userEfforts(run, plainSaved)).efforts, [], 'plain Work saved → no effort pills')

// RA-6: mi mode pill text; a step planned in metres keeps its name, filtering matches the same text
const plannedM = run.map((s, i) => (i === 1 ? { ...s, goal: { ...s.goal!, planned: { value: 800, unit: 'm' as const } } } : s))
eq(workOptions(plannedM, eff, 'mi').amounts, ['800 m', '0.25 mi'], 'mi mode: Watch metres kept, others in miles')
eq(workOptions(run, eff, 'mi').amounts, ['0.5 mi', '0.25 mi'], 'mi mode pills')
eq(applyFilter(run, { kind: 'work', amount: '0.25 mi', effort: null }, eff, 'mi').map(r => r.n), [4, 6], 'mi pill filters the same steps')

console.log('segFilter.check: all passed')
