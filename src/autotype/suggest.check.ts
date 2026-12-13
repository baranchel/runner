// Run: node src/autotype/suggest.check.ts
import type { Effort, Run, RunType, Segment } from '../types/index.ts'
import { shape, suggestType } from './suggest.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const type = (id: string, name: string): RunType => ({ id, name, hue: 0, defaultShoeId: null })
const T = [type('race', 'Race'), type('tempo', 'Tempo'), type('hills', 'Hills'), type('easy', 'Easy'),
  type('long', 'Long'), type('fartlek', 'Fartlek'), type('int', 'Interval')]

let n = 0
const base: Run = {
  id: 'x', healthkitUuid: 'x', typeId: null, name: 'Run', date: '2026-11-20', startedAt: null,
  distanceKm: 8, timeSec: 2840, avgHr: 142, maxHr: null, minHr: null, elevGain: null, cadence: null, strideM: null,
  calories: null, source: 'apple_health', notes: null, segments: null, splits: [], splitsMi: null, weather: null,
  hrHist: null, hrCurve: null, needsType: true, shoeId: null, subType: null,
}
const run = (o: Partial<Run>): Run => ({ ...base, id: `r${++n}`, ...o })

const work = (g: { km?: number; sec?: number }, effort: Effort = 'fast'): Segment => ({
  type: 'rep', label: 'Work', distanceKm: g.km ?? 0.2, timeSec: g.sec ?? 60, avgHr: null,
  goal: { ...g, effort, kind: 'work', block: [0, 0, 1, 1] },
})
const rec = (sec: number): Segment => ({
  type: 'rest', label: 'Recovery', distanceKm: 0.2, timeSec: sec, avgHr: null,
  goal: { sec, effort: 'rest', kind: 'recovery', block: [0, 0, 1, 1] },
})
const plain = (type: Segment['type'], km: number): Segment => ({ type, label: 'x', distanceKm: km, timeSec: km * 360, avgHr: null })
const reps = (count: number, w: () => Segment, r: () => Segment) => Array.from({ length: count }, () => [w(), r()]).flat()

// Usual (5 runs in the 8 weeks before 2026-11-20): 8 km, 350 s/km, 140 bpm
const history = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']
  .map(date => run({ date, distanceKm: 8, timeSec: 2800, avgHr: 140, needsType: false }))

// ─── shape ───
const intervals = { distanceKm: 8, timeSec: 2700, elevGain: 20, segments: reps(6, () => work({ km: 0.8 }), () => rec(90)) }
const hillReps = { distanceKm: 6, timeSec: 2200, elevGain: 120, segments: reps(8, () => work({ sec: 60 }), () => rec(90)) }
const fartlek = { distanceKm: 9, timeSec: 2900, segments: reps(5, () => work({ sec: 120 }, 'fast'), () => work({ sec: 60 }, 'easy')) }
const tempo = { distanceKm: 9, timeSec: 2900, segments: [plain('warmup', 2), work({ km: 6 }, 'steady'), plain('cooldown', 1)] }
const easyPlan = { segments: [work({ km: 8 }, 'easy')] }
eq(shape(run(intervals)), 'interval', 'shape: work + recovery')
eq(shape(run(fartlek)), 'mixed', 'shape: changing efforts, no rest')
eq(shape(run(tempo)), 'steady', 'shape: one work step')
eq(shape(run(easyPlan)), 'none', 'shape: all-easy plan counts as no plan')
eq(shape(run({})), 'none', 'shape: no segments')

// ─── plan shape ───
eq(suggestType(run(intervals), [], T), { typeId: 'int', reason: 'Repeats with recoveries' }, 'interval')
eq(suggestType(run(hillReps), [], T), { typeId: 'hills', reason: 'Short repeats with climbing' }, 'hills')
eq(suggestType(run({ ...hillReps, elevGain: null }), [], T)?.typeId, 'int', 'hills without elevation → interval')
eq(suggestType(run({ ...hillReps, elevGain: 20 }), [], T)?.typeId, 'int', 'flat short reps → interval')
eq(suggestType(run(fartlek), [], T), { typeId: 'fartlek', reason: 'Changing efforts, no rest' }, 'fartlek')
eq(suggestType(run(tempo), history, T), { typeId: 'tempo', reason: 'Steady block after a warm-up' }, 'tempo')
eq(suggestType(run({ segments: [work({ km: 6 }, 'steady')] }), history, T)?.reason, 'One steady block', 'tempo, no warm-up')
eq(suggestType(run(tempo), [], T), null, 'tempo needs history to know "faster than usual"')
// plan.ts marks every single work step 'steady', even when run easy: "warm-up + 6 km" at 355 s/km is Easy, not Tempo
const easyOneStep = { distanceKm: 9, timeSec: 3195, avgHr: 142,
  segments: [plain('warmup', 2), { ...work({ km: 6 }, 'steady'), timeSec: 2130 }, plain('cooldown', 1)] }
eq(shape(run(easyOneStep)), 'steady', 'real single-step plan shape')
eq(suggestType(run(easyOneStep), history, T)?.typeId, 'easy', 'easy one-step plan → Easy, not Tempo')

// ─── history (no plan) ───
eq(suggestType(run({ distanceKm: 13, timeSec: 4680, avgHr: 145 }), history, T),
  { typeId: 'long', reason: '1.6× your usual distance' }, 'long')
eq(suggestType(run({}), history, T), { typeId: 'easy', reason: 'Your usual pace and heart rate' }, 'easy')
eq(suggestType(run(easyPlan), history, T)?.typeId, 'easy', 'all-easy plan → history rules')
eq(suggestType(run({ distanceKm: 10.05, timeSec: 3000, avgHr: 170 }), history, T),
  { typeId: 'race', reason: 'Race distance, faster than usual' }, 'race')
eq(suggestType(run({ distanceKm: 7, timeSec: 2310, avgHr: 160 }), history, T), null, 'faster, not race / long → no guess')
eq(suggestType(run({ avgHr: null }), history, T), null, 'easy needs HR')
eq(suggestType(run({}), history.slice(0, 2), T), null, 'under 3 runs of history → no guess')
eq(suggestType(run({ date: '2026-12-31' }), history, T), null, 'history older than 56 days ignored')

// ─── learned ───
const R = [...T, type('rec', 'Recovery')]
const typed = (typeId: string, count: number, o: Partial<Run> = {}) =>
  Array.from({ length: count }, (_, i) => run({ date: `2026-11-1${i}`, distanceKm: 8, timeSec: 2900, avgHr: 140, typeId, needsType: false, ...o }))
eq(suggestType(run({}), [...history, ...typed('rec', 3)], R),
  { typeId: 'rec', reason: 'Like your last 3 Recovery runs' }, 'learned custom type')
eq(suggestType(run({}), [...history, ...typed('rec', 2), ...typed('easy', 2)], R)?.typeId, 'easy',
  'no ⅔ agreement → rules')
eq(suggestType(run({}), [...history, ...typed('rec', 2), ...typed('easy', 1)], R)?.typeId, 'rec', '2 of 3 agree → learned')
eq(suggestType(run({}), [...history, ...typed('rec', 2)], R)?.typeId, 'easy', 'under 3 similar → rules')
eq(suggestType(run({}), [...history, ...typed('rec', 3, { distanceKm: 12, timeSec: 4350 })], R)?.typeId, 'easy',
  'distance too different → not similar')
eq(suggestType(run(intervals), typed('fartlek', 3, intervals), T)?.typeId, 'fartlek', 'learned beats plan rule')
eq(suggestType(run(intervals), typed('gone', 3, intervals), T)?.typeId, 'int', 'deleted type is not an example')
eq(suggestType(run(intervals), typed('int', 3, fartlek), T)?.reason, 'Repeats with recoveries', 'other shape is not similar')

// ─── type names ───
const renamed = [...T.filter(t => t.id !== 'int'), type('reps', 'Reps')]
eq(suggestType(run(intervals), [], renamed), null, 'renamed Interval → no rule answer')
eq(suggestType(run(intervals), typed('reps', 3, intervals), renamed),
  { typeId: 'reps', reason: 'Like your last 3 Reps runs' }, 'renamed type learned')
eq(suggestType(run(intervals), [], [...T.filter(t => t.id !== 'int'), type('i2', ' interval ')])?.typeId, 'i2',
  'name match ignores case and spaces')
eq(suggestType(run(hillReps), [], T.filter(t => t.id !== 'hills'))?.typeId, 'int', 'no Hills type → Interval')

console.log('suggest.check: all passed')
