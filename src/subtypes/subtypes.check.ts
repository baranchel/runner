// Run: node src/subtypes/subtypes.check.ts
import type { Run, Segment, SubType } from '../types/index.ts'
import { presetGroup, hasTwins, reuse, workoutKey,
  NONE, PRESETS, amount, blockLabels, compress, defaultFor, detect, effectiveAll, fartlekIds, fromGoals, inUse, isFartlek, key, label, plain, repsSub, roundKm, workoutRows, fitsTile,
  labelRows, singleSub, stepsFromSegments, subProblem, tabFor, targetVsActual, withPlanned,
} from './subtypes.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const base: Run = {
  id: 'r1', healthkitUuid: 'r1', typeId: 't1', name: 'x', date: '2026-11-01', startedAt: null,
  distanceKm: 10.2, timeSec: 2900, avgHr: null, maxHr: null, minHr: null, elevGain: null, cadence: null, strideM: null,
  calories: null, source: 'apple_health', notes: null, segments: null, splits: [], splitsMi: null, weather: null,
  hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null,
}
const run = (o: Partial<Run>): Run => ({ ...base, ...o })
const seg = (type: Segment['type'], km: number, sec: number): Segment => ({ type, label: 'Step', distanceKm: km, timeSec: sec, avgHr: null })
const f = (km: number) => ({ km, effort: 'fast' as const })
const r = (sec: number) => ({ sec, effort: 'rest' as const })

// ─── labels ───
eq(amount({ km: 0.8, effort: 'work' }, 'mi'), '0.5 mi', 'no planned unit → user unit (mi)')
eq(amount({ km: 0.8, effort: 'work' }), '800 m', 'km mode unchanged')
eq(amount({ km: 0.8, effort: 'work', planned: { value: 800, unit: 'm' } }, 'mi'), '800 m', 'planned metres kept in mi mode')
eq(amount({ km: 1.609344, effort: 'work', planned: { value: 1, unit: 'mi' } }, 'km'), '1 mi', 'planned mile kept in km mode')
const miSub: SubType = { blocks: [{ reps: 3, steps: [{ km: 1.609344, effort: 'work', planned: { value: 1, unit: 'mi' } }] }] }
eq(label(miSub), '3 × 1 mi', 'label uses planned')
eq(key(miSub), key({ blocks: [{ reps: 3, steps: [{ km: 1.609344, effort: 'work' }] }] }), 'planned never changes the match key')
eq(label(repsSub(6, { km: 0.8 }, 90), 'mi'), '6 × 0.5 mi / 1:30 min', 'mi mode names in miles')
eq(label({ blocks: [{ reps: 1, steps: [f(0.4), f(0.8)] }] }, 'mi'), '0.25–0.5 mi', 'mi mode joined list')
eq(label(repsSub(5, { km: 1 }, 120)), '5 × 1 km / 2 min', 'whole minutes')
eq(label(singleSub({ sec: 3600 })), '60 min', 'single time')
eq(label(singleSub({ km: 21.1 })), '21.1 km', 'half')
eq(label({ blocks: [{ reps: 1, steps: [f(0.4), r(90), f(0.8), r(90), f(1.2), r(90), f(0.8), r(90), f(0.4)] }] }),
  '400–800–1200–800–400 m / 1:30 min', 'pyramid')
eq(label({ blocks: [{ reps: 2, steps: [f(0.4), f(0.8), f(1.2)] }] }), '2 × (400–800–1200 m)', 'ladder in sets')
const fartlek: SubType = { blocks: [{ reps: 5, steps: [{ sec: 120, effort: 'fast' }, { sec: 60, effort: 'steady' }, { sec: 60, effort: 'easy' }] }] }
eq(label(fartlek), '5 × (2 min F / 1 min S / 1 min E)', 'fartlek')
eq(label({ blocks: [{ reps: 1, steps: [{ sec: 150, effort: 'fast' }, r(45)] }] }), '2:30 min', 'a rest after the only step is no part of it')
eq(label({ blocks: [...repsSub(4, { km: 0.4 }, 60).blocks, ...singleSub({ km: 2 }).blocks] }),
  '4 × 400 m / 1 min + 2 km', 'two blocks')
eq(blockLabels({ blocks: [...repsSub(4, { km: 0.4 }, 60).blocks, ...singleSub({ km: 2 }).blocks] }),
  ['4 × 400 m / 1 min', '2 km'], 'one label per block')
eq([labelRows({ blocks: [...repsSub(4, { km: 0.4 }, 60).blocks, ...singleSub({ km: 2 }).blocks] }), labelRows(null), labelRows({ blocks: [] })],
  ['4 × 400 m / 1 min\n2 km', null, null], 'a row per block')
eq(blockLabels(NONE), [], 'none has no block labels')
// the run screen's workout: every way a session can look
const rowsOf = (x: Parameters<typeof workoutRows>[0]) => workoutRows(x).map(w => [w.work, w.rest])
eq(rowsOf(repsSub(5, { km: 0.8 }, 90)), [['5 × 800 m', '1:30 min']], 'reps and rest apart')
eq(rowsOf(singleSub({ sec: 3600 })), [['60 min', null]], 'one long step')
eq(rowsOf({ blocks: [{ reps: 1, steps: [f(0.4), r(90), f(0.8), r(90), f(1.2), r(90), f(0.8), r(90), f(0.4)] }] }), [['400–800–1200–800–400 m', '1:30 min']], 'pyramid')
eq(rowsOf({ blocks: [{ reps: 2, steps: [f(0.4), f(0.8), f(1.2)] }] }), [['2 × 400–800–1200 m', null]], 'ladder in sets')
eq(rowsOf(fartlek), [['5 × (2 min fast, 1 min steady, 1 min easy)', null]], 'fartlek in words')
eq(rowsOf({ blocks: [...repsSub(4, { km: 0.4 }, 60).blocks, { reps: 1, steps: [r(180)] }, ...singleSub({ km: 2 }).blocks] }), [['4 × 400 m', '1 min'], ['3 min rest', null], ['2 km', null]], 'blocks with a rest between')
eq([rowsOf(NONE), rowsOf(null)], [[], []], 'nothing')
eq([repsSub(10, { km: 0.4 }, 60), singleSub({ km: 21.1 }), repsSub(12, { km: 0.4 }, 60)].map(x => fitsTile(workoutRows(x))), [true, true, true], 'short ones fit a tile')
eq([fartlek, { blocks: [...repsSub(4, { km: 0.4 }, 60).blocks, ...singleSub({ km: 2 }).blocks] }].map(x => fitsTile(workoutRows(x))), [false, false], 'long ones get the whole width')
eq(label(NONE), null, 'none has no label')
eq(label(null), null, 'null has no label')

// ─── same workout, entered in different ways = one sub-type with one name; pace never counts ───
const w4 = { km: 0.4, effort: 'work' as const }
const base8 = repsSub(8, { km: 0.4 }, 90)
const oneByOne: SubType = { blocks: [{ reps: 1, steps: Array.from({ length: 8 }, (_, i) => (i < 7 ? [w4, r(90)] : [w4])).flat() }] }
const ways: [string, SubType][] = [
  ['step by step', oneByOne],
  ['7 + the last rep', { blocks: [{ reps: 7, steps: [w4, r(90)] }, { reps: 1, steps: [w4] }] }],
  ['4 + 4', { blocks: [{ reps: 4, steps: [w4, r(90)] }, { reps: 4, steps: [w4, r(90)] }] }],
  ['all Fast', { blocks: [{ reps: 8, steps: [f(0.4), r(90)] }] }],
  ['an old row with a pace', { blocks: [{ reps: 8, steps: [{ ...w4, paceSec: 225 } as typeof w4, r(90)] }] }],
]
for (const [name, sub] of ways) eq([key(sub), label(sub)], [key(base8), '8 × 400 m / 1:30 min'], name)
eq(inUse(ways.map(([id, subType]) => run({ id, subType })), Object.fromEntries(ways), 't1').length, 1, 'all ways → one entry')
eq([repsSub(8, { km: 0.4 }, 120), repsSub(8, { km: 0.4 }), repsSub(7, { km: 0.4 }, 90), repsSub(8, { km: 0.5 }, 90), repsSub(8, { sec: 90 }, 90)]
  .filter(x => key(x) === key(base8)).length, 0, 'another recovery, no recovery, reps, distance or time → another sub-type')
const mix: SubType = { blocks: [...repsSub(4, { km: 0.4 }, 60).blocks, ...repsSub(4, { km: 0.2 }, 60).blocks] }
const mixSteps: SubType = { blocks: [{ reps: 1, steps: mix.blocks.flatMap(b => Array.from({ length: 4 }, () => b.steps).flat()) }] }
eq(inUse([run({ id: 'l', subType: mixSteps }), run({ id: 's', subType: mix })], { l: mixSteps, s: mix }, 't1').map(x => label(x)),
  ['4 × 400 m / 1 min + 4 × 200 m / 1 min'], 'a mix: one entry, the shortest name')
eq(label({ blocks: [{ reps: 30, steps: [w4] }, { reps: 30, steps: [w4] }] }), '30 × 400 m + 30 × 400 m', 'never more than 50 reps')
// equal blocks back to back are joined; a block in between keeps them apart
const four = repsSub(4, { km: 0.4 }, 90).blocks[0]
const rest3 = { reps: 1, steps: [r(180)] }
const two = singleSub({ km: 2 }).blocks[0]
eq(label({ blocks: [four, four] }), '8 × 400 m / 1:30 min', 'back to back → joined')
eq(label({ blocks: [four, four, two] }), '8 × 400 m / 1:30 min + 2 km', 'back to back before another block → joined')
eq(label({ blocks: [four, rest3, four] }), '4 × 400 m / 1:30 min + 3 min + 4 × 400 m / 1:30 min', 'rest block between → apart')
eq(label({ blocks: [four, two, four] }), '4 × 400 m / 1:30 min + 2 km + 4 × 400 m / 1:30 min', 'work block between → apart')
eq([rest3, two].some(b => key({ blocks: [four, b, four] }) === key(base8)), false, 'a block between → another sub-type')
eq(key(repsSub(6, { km: 0.8 }, 90)) === key(repsSub(5, { km: 0.8 }, 90)), false, 'reps matter')
eq(key(NONE), null, 'none has no key')

// ─── blocks at different paces (Bar, 2026-12-18): apart in the name and the filter, one workout in Compare ───
const at = (reps: number, paceSec?: number) => ({ reps, steps: [{ ...w4, ...(paceSec ? { paceSec } : {}) }, r(90)] })
const rows2 = '4 × 400 m / 1:30 min\n4 × 400 m / 1:30 min'
const split44: SubType = { blocks: [at(4, 300), at(4, 280)] }
const split44Steps: SubType = { blocks: [{ reps: 1, steps: [300, 300, 300, 300, 280, 280, 280, 280].flatMap(p => at(1, p).steps) }] }
eq([labelRows(split44), labelRows(split44Steps)], [rows2, rows2], '5:00 then 4:40 → two blocks, no pace shown, also typed one by one')
eq(key(split44Steps), key(split44), 'same split, entered in two ways → one entry')
eq(key(split44) === key(base8), false, 'filter: 4 + 4 at two paces is not 8 × 400')
eq(workoutKey(split44), workoutKey(base8), 'compare: 4 + 4 at two paces is the same workout as 8 × 400')
eq(key({ blocks: [at(4, 310), at(4, 290)] }), key(split44), 'the same split at other paces → same sub-type')
eq([label({ blocks: [at(4, 300), at(4, 300)] }), label({ blocks: [at(4), at(4)] })], ['8 × 400 m / 1:30 min', '8 × 400 m / 1:30 min'], 'same pace or none → joined')
eq(labelRows({ blocks: [at(2, 300), at(2, 280), at(2, 300)] }), Array(3).fill('2 × 400 m / 1:30 min').join('\n'), 'back to the first pace → a third block')
eq(labelRows({ blocks: [at(3, 300), at(5, 280)] }), '3 × 400 m / 1:30 min\n5 × 400 m / 1:30 min', '3 + 5')
eq(labelRows({ blocks: [at(4, 300), at(4, 280), two] }), `${rows2}\n2 km`, 'two paces before another block')
eq(label({ blocks: [{ reps: 3, steps: [...at(1, 300).steps, ...at(1, 280).steps] }] }), '3 × (400–400 m / 1:30 min)', 'two paces inside one set: the set stays')
const ladder = (p?: number) => ({ blocks: [{ reps: 3, steps: [{ km: 0.8, effort: 'work' as const, ...(p ? { paceSec: p } : {}) }, r(90), { ...w4, ...(p ? { paceSec: p - 20 } : {}) }, r(90)] }] })
eq([key(ladder(300)), label(ladder(300))], [key(ladder()), label(ladder())], 'each distance at its own pace: the pace says nothing')
eq(inUse([run({ id: 'a', subType: split44 }), run({ id: 'b', subType: base8 })], { a: split44, b: base8 }, 't1').length, 2, 'two entries in Recent and Filters')
eq(reuse(split44), { blocks: [at(4), at(4)] }, 'picked from Recent: two blocks, paces to fill in')
eq(reuse(split44Steps), { blocks: [at(4), at(4)] }, 'picked from Recent: typed one by one → two blocks')
eq([hasTwins(reuse(split44)), hasTwins(split44), hasTwins(base8)], [true, false, false], 'equal blocks without a pace are pointed out')
eq(subProblem({ blocks: [at(4, -1)] }), 'Pace must be min:sec', 'bad pace refused')

// ─── rounding ───
eq([roundKm(10.2), roundKm(9.8), roundKm(21.3), roundKm(7.6), roundKm(7.8), roundKm(13.5), roundKm(13.3), roundKm(0.6)],
  [10, 10, 21.1, 7.5, 8, 13.5, 13.5, 1], 'roundKm: race distance, else nearest 0.5 km')

// ─── Watch steps → steps → blocks ───
const watch6x800: Segment[] = [seg('rest', 1.8, 600)]
for (let i = 0; i < 6; i++) watch6x800.push(seg('rep', 0.812, 180), seg('rest', 0.2, 92))
watch6x800.push(seg('rest', 1.5, 540))  // cool-down
eq(stepsFromSegments(watch6x800).length, 11, 'warm-up, last rest and cool-down dropped')
eq(compress(stepsFromSegments(watch6x800)), { reps: 6, steps: [{ km: 0.8, effort: 'fast' }, { sec: 90, effort: 'rest' }] }, 'steady 6 × 800')
const pyr = [f(0.4), r(90), f(0.8), r(90), f(1.2)]
eq(compress(pyr), { reps: 1, steps: pyr }, 'no repeat → one block')
eq(stepsFromSegments([seg('main', 3, 900), seg('main', 5, 1500)]).map(s => s.effort), ['steady', 'steady'], 'main → steady')

// ─── detect ───
eq(label(detect(run({ segments: watch6x800 }), null)), '6 × 800 m / 1:30 min', 'detect from Watch steps')
eq(detect(run({}), null), singleSub({ km: 10 }), 'no steps → rounded distance')
eq(detect(run({ typeId: null }), null), null, 'unclassified → none')
eq(detect(run({ distanceKm: 0.8 }), null), null, 'under 1 km → none')
const def6 = repsSub(6, { km: 0.8 }, 90)
eq(detect(run({}), def6), def6, 'no steps + multi-step type default → default')
eq(detect(run({}), singleSub({ km: 5 })), singleSub({ km: 10 }), 'single default ignored → own distance')

// ─── effective / defaults / in use ───
const runs = [
  run({ id: 'a', subType: def6 }),
  run({ id: 'b', subType: repsSub(6, { km: 0.8 }, 90) }),
  run({ id: 'c', subType: repsSub(5, { km: 1 }, 120) }),
  run({ id: 'd' }),
  run({ id: 'e', subType: NONE }),
  run({ id: 'u', typeId: null, subType: def6 }),
]
const eff = effectiveAll(runs)
eq(eff.a, def6, 'saved wins')
eq(eff.d, def6, 'detected: no steps → most-used type default')
eq(eff.e, NONE, 'None stays None')
eq(eff.u, null, 'unclassified run has none')
eq(key(defaultFor(runs, 't1')), key(def6), 'most used')
eq(inUse(runs, eff, 't1').map(s => label(s)), ['6 × 800 m / 1:30 min', '5 × 1 km / 2 min'], 'distinct, newest first, None skipped')

// ─── sheet tab ───
eq([tabFor(null), tabFor(NONE), tabFor(singleSub({ km: 10 })), tabFor(def6), tabFor(fartlek)],
  ['single', 'single', 'single', 'reps', 'builder'], 'tabFor')

// ─── validation ───
eq(subProblem(def6), null, 'valid')
eq(subProblem({ blocks: [{ reps: 0, steps: [f(1)] }] }) !== null, true, 'reps 0')
eq(subProblem({ blocks: [{ reps: 1, steps: [] }] }) !== null, true, 'empty block')
eq(subProblem({ blocks: [{ reps: 1, steps: [{ km: 1, sec: 60, effort: 'fast' }] }] }) !== null, true, 'both km and sec')
const presets = Object.values(PRESETS).flat() as SubType[]
eq(presets.every(p => subProblem(p) === null && label(p) !== null), true, 'presets valid')
eq(new Set(presets.map(key)).size, presets.length, 'no preset twice')
eq([label(PRESETS.Intervals[4]), label(PRESETS.Hills[0])], ['400–800–1200–800–400 m / 1:30 min', '8 × 30 sec / 1:30 min'], 'pyramid and hill names')
eq(['Interval', 'Fartlek', ' race ', 'Hills'].map(presetGroup), ['Intervals', 'Fartlek', 'Race', 'Hills'], 'a type opens on its own presets')
eq(['Long', 'Tempo', 'Easy'].map(presetGroup), [null, null, null], 'Long / Tempo / Easy: no group open')
eq(['Track Tuesday', undefined, 'constructor'].map(presetGroup), ['Intervals', 'Intervals', 'Intervals'], 'a type the user named: Intervals')

// ─── target vs actual ───
const g = (paceSec: number) => ({ km: 0.8, paceSec, effort: 'fast' as const, block: [0, 0, 2, 2] as [number, number, number, number] })
const planned = [{ ...seg('rep', 0.8, 176), goal: g(225) }, seg('rest', 0.2, 90), { ...seg('rep', 0.81, 186), goal: g(225) }]
eq(targetVsActual(planned), [{ n: 1, name: '800 meters', target: 225, actual: 220 }, { n: 2, name: '800 meters', target: 225, actual: 233 }], 'plan paces; ran pace on the planned 800 m (0.81 km in 186 s)')
const mixed = [{ ...seg('rep', 0.8, 176), goal: g(225) }, { ...seg('rep', 0.4, 82), goal: { ...g(210), km: 0.4 } }, { ...seg('rep', 0.81, 200), goal: { ...g(240), km: undefined, sec: 200 } }]
eq(targetVsActual(mixed).map(r => r.name), ['800 meters', '400 meters', '3:20 minutes'], 'rows named by the planned step')
// RA-6: a Watch step planned in metres keeps its name in mi mode; one without a planned unit follows the user's unit
const pm = [{ ...seg('rep', 0.8, 176), goal: { ...g(225), planned: { value: 800, unit: 'm' as const } } }, { ...seg('rep', 0.4, 82), goal: { ...g(210), km: 0.4 } }]
eq(targetVsActual(pm, 'mi').map(r => r.name), ['800 meters', '0.25 miles'], 'mi mode: planned metres kept, unplanned in miles')

// ─── review fixes: tolerant repeats, time reps, edge trim, all-steady, slow types, labels, validation ───
const wr = (n: number, rests: number[], km = 0.812, sec = 180) => {  // n reps, rests between them
  const out: Segment[] = []
  for (let i = 0; i < n; i++) { out.push(seg('rep', Array.isArray(km) ? km[i] : km, sec)); if (i < n - 1) out.push(seg('rest', 0.02, rests[i])) }
  return out
}
eq(label(detect(run({ segments: [seg('rest', 1.8, 600), ...wr(6, [88, 95, 68, 92, 90]), seg('rest', 1.5, 540)] }), null)),
  '6 × 800 m / 1:30 min', 'varying rests still repeat')
const timeReps: Segment[] = []
;[0.82, 0.76, 0.8, 0.74].forEach((km, i) => { timeReps.push(seg('rep', km, 180)); if (i < 3) timeReps.push(seg('rest', 0.2, 90)) })
eq(label(detect(run({ segments: [seg('rest', 1.8, 600), ...timeReps, seg('rest', 1.5, 540)] }), null)),
  '4 × 3 min / 1:30 min', 'time-based reps')
const asRep: Segment[] = [seg('rep', 2, 600)]
for (let i = 0; i < 6; i++) asRep.push(seg('rep', 0.8, 180), seg('rest', 0.02, 90))
asRep.push(seg('rep', 1.5, 495), seg('rest', 0, 60))
eq(label(detect(run({ segments: asRep }), null)), '6 × 800 m / 1:30 min', 'warm-up and cool-down typed as rep')
eq(detect(run({ distanceKm: 8.5, segments: [seg('main', 2, 600), seg('main', 5, 1400), seg('main', 1.5, 455)] }), null),
  singleSub({ km: 5 }), 'warm-up / tempo / cool-down all typed main → the 5 km tempo only')
eq(stepsFromSegments([seg('warmup', 2, 600), seg('rep', 0.8, 180), seg('cooldown', 0.1, 60), seg('rep', 0.8, 180), seg('cooldown', 2, 600)]).map(s => s.effort),
  ['fast', 'rest', 'fast'], 'warmup / cooldown are slow')
eq(label({ blocks: [{ reps: 1, steps: [{ sec: 120, effort: 'fast' }, { sec: 60, effort: 'easy' }] }] }), '2 min F / 1 min E', 'no parentheses for one rep')
eq(subProblem(repsSub(6, { km: 0.8 }, 90.5)), 'Time must be whole seconds', 'fractional rest')
eq(subProblem(singleSub({ sec: 60.5 })), 'Time must be whole seconds', 'fractional time')
eq(subProblem(singleSub({ km: 0.805 })), 'Distance: up to 2 decimals', 'km decimals')
eq(subProblem(singleSub({ km: 21.1 })), null, 'two decimals fine')

// ─── re-review: edge trim by pace, strict time reps, zero-km steps ───
const lab = (segs: Segment[]) => label(detect(run({ segments: segs }), null))
const reps3 = (): Segment[] => [seg('rep', 0.8, 180), seg('rest', 0.02, 90), seg('rep', 0.8, 180), seg('rest', 0.02, 90), seg('rep', 0.8, 180)]
eq(lab([...reps3(), seg('rest', 0.02, 90), seg('rep', 1.5, 495)]), '3 × 800 m / 1:30 min', 'slow cool-down typed rep is trimmed')
eq(lab([seg('rep', 2, 600), seg('rest', 0.02, 90), ...reps3()]), '3 × 800 m / 1:30 min', 'slow warm-up typed rep is trimmed')
eq(lab([seg('rep', 1.6, 360), seg('rest', 0.02, 90), ...reps3()]), '1600–800–800–800 m / 1:30 min', 'a real first rep at rep pace is kept')
const uneven: Segment[] = []
;[60, 80, 100].forEach(r => uneven.push(seg('rep', 0.4, 75), seg('rest', 0.02, r)))
uneven.push(seg('rep', 0.4, 75))
eq(lab(uneven)?.startsWith('2 ×'), false, 'uneven rests are not a false 2×')
eq(lab([seg('rep', 0.8, 180), seg('rest', 0.02, 90), seg('rep', 0.76, 190), seg('rest', 0.02, 90), seg('rep', 0.84, 197)]),
  '3 × 800 m / 1:30 min', 'durations 17 s apart are not a timed rep')
eq(lab([seg('rep', 0.8, 180), seg('rest', 0.02, 90), seg('rep', 0, 60), seg('rest', 0.02, 90), seg('rep', 0.8, 180)]) !== null, true, 'zero-km step does not crash')
eq(stepsFromSegments([seg('rep', 0, 60), seg('rep', 0.8, 180), seg('rest', 0.02, 90), seg('rep', 0.8, 180)]).length, 3, 'zero-km work step dropped')

// ─── final review: target rows vs trimmed Watch steps, tabFor effort, timed reps by duration ───
eq(tabFor(repsSub(5, { km: 1 }, 90)), 'reps', 'fast reps tab')
eq(tabFor({ blocks: [{ reps: 5, steps: [{ km: 1, effort: 'steady' }, { sec: 90, effort: 'rest' }] }] }), 'builder', 'steady reps → builder')
eq(tabFor({ blocks: [{ reps: 1, steps: [{ km: 1, effort: 'easy' }] }] }), 'builder', 'easy single → builder')
eq(lab([seg('rep', 0.85, 180), seg('rest', 0.02, 90), seg('rep', 0.95, 180), seg('rest', 0.02, 90), seg('rep', 1.0, 180)]),
  '3 × 3 min / 1:30 min', 'same time, different distance → timed reps')

// ─── round time vs round distance (Bar's 4′/1′ run) ───
const fourOne: Segment[] = [seg('rest', 2, 720)]
;[[0.98, 240], [1.03, 241], [0.95, 240], [1.01, 239], [0.99, 240]].forEach(([km, s], i) => {
  fourOne.push(seg('rep', km, s)); if (i < 4) fourOne.push(seg('rest', 0.15, 60))
})
fourOne.push(seg('rest', 1.5, 600))
eq(label(detect(run({ segments: fourOne }), null)), '5 × 4 min / 1 min', 'time goal: round, steady time beats a near-round distance')
const distGoal: Segment[] = []
;[[0.8, 178], [0.81, 184], [0.8, 181], [0.79, 186]].forEach(([km, s], i) => { distGoal.push(seg('rep', km, s)); if (i < 3) distGoal.push(seg('rest', 0.02, 90)) })
eq(label(detect(run({ segments: distGoal }), null)), '4 × 800 m / 1:30 min', 'distance goal: round, steady km beats a wandering time')
eq(stepsFromSegments([seg('rep', 0.93, 240), seg('rest', 0.1, 60), seg('rep', 0.68, 180)]).map(s => s.sec ?? s.km), [240, 60, 180], 'ladder of timed steps stays in time')
eq(label(detect(run({ distanceKm: 13.4, timeSec: 4150 }), null)), '13.5 km', 'single: nearest 0.5 km')
eq(label(detect(run({ distanceKm: 8.37, timeSec: 2703 }), null)), '45 min', 'single: time goal (45:03, 8.37 km) → 45 min')
eq(label(detect(run({ distanceKm: 8.5, timeSec: 2700 }), null)), '8.5 km', 'single: round distance wins over round time')
eq(label(detect(run({ distanceKm: 10.1, timeSec: 2700 }), null)), '10 km', 'single: race distance first')

// ─── tempo: warm-up and cool-down don't count ───
eq(label(detect(run({ distanceKm: 9.6, segments: [seg('rest', 2, 660), seg('rep', 6.03, 1560), seg('rest', 1.6, 540)] }), null)),
  '6 km', 'tempo with slow warm-up / cool-down → main set only')
eq(label(detect(run({ distanceKm: 7.9, segments: [seg('rest', 2, 660), seg('rep', 4.62, 1200), seg('rest', 1.3, 450)] }), null)),
  '20 min', 'timed tempo (20:00, 4.62 km) → 20 min')
eq(label(detect(run({ distanceKm: 8, segments: [seg('main', 3, 840), seg('main', 5, 1395)] }), null)),
  '8 km', 'steady steps at one pace, no warm-up → whole run')

// ─── RA-40: sub-type from plan goals ───
type G = NonNullable<Segment['goal']>
const gseg = (goal: G, km = 0.8, sec = 180): Segment => ({ type: goal.effort === 'rest' ? 'rest' : 'rep', label: 'x', distanceKm: km, timeSec: sec, avgHr: null, goal })
const warm: Segment = { type: 'warmup', label: 'Warm-up', distanceKm: 2, timeSec: 600, avgHr: null }
const plan800 = (its: number, done = its) => [warm, ...Array.from({ length: done }, (_, it) => [
  gseg({ km: 0.8, paceSec: 225, effort: 'fast', block: [0, it, its, 2] }),
  gseg({ sec: 90, effort: 'rest', block: [0, it, its, 2] }, 0.2, 90)]).flat()]
eq(label(detect(run({ segments: plan800(6) }), null)), '6 × 800 m / 1:30 min', 'goals: distance reps, the plan pace stays out')
eq(label(detect(run({ segments: plan800(6, 2) }), null)), '6 × 800 m / 1:30 min', 'goals: stopped early keeps planned reps')
const plan41 = Array.from({ length: 5 }, (_, it) => [
  gseg({ sec: 240, effort: 'fast', block: [0, it, 5, 2] }, 0.75, 240),
  gseg({ sec: 60, effort: 'rest', block: [0, it, 5, 2] }, 0.15, 60)]).flat()
eq(label(detect(run({ segments: plan41 }), null)), '5 × 4 min / 1 min', 'goals: time reps')
eq(label(fromGoals([gseg({ km: 0.25, effort: 'fast', block: [0, 0, 2, 1] }), gseg({ km: 0.25, effort: 'fast', block: [0, 1, 2, 1] })])),
  '2 × 250 m', 'goals: 250 m not rounded')
eq(detect(run({ segments: [warm, gseg({ km: 6, effort: 'steady', block: [0, 0, 1, 1] }, 6, 1500)] }), null),
  singleSub({ km: 6 }), 'goals: single steady step')
eq(label(fromGoals([0, 1, 2].flatMap(it => [
  gseg({ km: 1, effort: 'fast', block: [0, it, 3, 2] }), gseg({ km: 1, effort: 'easy', block: [0, it, 3, 2] })]))),
  '3 × (1 km F / 1 km E)', 'goals: fast / easy block')
eq(fromGoals([gseg({ km: 0.8, effort: 'fast', block: [0, 0, 6, 2] })]), null, 'goals: incomplete first iteration → guess')
eq(fromGoals(null), null, 'no segments')
eq(fromGoals([gseg({ km: 0.2, effort: 'fast', block: [0, 0, 51, 1] })]), null, 'goals: more than 50 reps → guess')
const twoB = fromGoals([
  gseg({ km: 0.4, effort: 'fast', block: [0, 0, 2, 2] }), gseg({ sec: 60, effort: 'rest', block: [0, 0, 2, 2] }),
  gseg({ km: 0.4, effort: 'fast', block: [0, 1, 2, 2] }), gseg({ sec: 60, effort: 'rest', block: [0, 1, 2, 2] }),
  gseg({ km: 0.2, effort: 'fast', block: [1, 0, 2, 2] }), gseg({ sec: 60, effort: 'rest', block: [1, 0, 2, 2] })])
eq(twoB!.blocks.map(b => b.reps), [2, 2], 'goals: two blocks')
eq(label(twoB), '2 × 400 m / 1 min + 2 × 200 m / 1 min', 'goals: two blocks label')
// a walk after the warm-up (own one-off block, or first step of one) isn't part of the session
const reps800 = [0, 1, 2].flatMap(it => [
  gseg({ km: 0.8, effort: 'fast', block: [1, it, 3, 2] }), gseg({ sec: 90, effort: 'rest', block: [1, it, 3, 2] })])
eq(label(fromGoals([gseg({ sec: 150, effort: 'rest', block: [0, 0, 1, 1] }), ...reps800])),
  '3 × 800 m / 1:30 min', 'goals: walk block after warm-up dropped')
eq(label(fromGoals([gseg({ sec: 150, effort: 'rest', block: [0, 0, 1, 2] }), gseg({ km: 2, effort: 'easy', block: [0, 0, 1, 2] }), ...reps800])),
  '2 km + 3 × 800 m / 1:30 min', 'goals: leading walk dropped, easy start kept')
eq(label(fromGoals([0, 1, 2].flatMap(it => [
  gseg({ sec: 60, effort: 'rest', block: [0, it, 3, 2] }), gseg({ km: 0.4, effort: 'fast', block: [0, it, 3, 2] })]))),
  '3 × 400 m / 1 min', 'goals: rest inside repeats kept, the one before the first rep not')
eq(fromGoals([gseg({ sec: 150, effort: 'rest', block: [0, 0, 1, 1] })]), null, 'goals: only a walk → guess')
eq(tabFor({ blocks: [{ reps: 6, steps: [{ km: 0.8, effort: 'fast' }, { km: 0.2, effort: 'rest' }] }] }), 'builder', 'distance recovery → builder')
// effort levels: a Fast + Steady plan (Bar's 8 / 2.5) → F / S, same key with or without a target pace
const fs = (paceSec?: number) => fromGoals([
  gseg({ sec: 480, ...(paceSec ? { paceSec } : {}), effort: 'fast', kind: 'work', block: [0, 0, 1, 2] }, 1.6, 480),
  gseg({ sec: 150, effort: 'steady', kind: 'work', block: [0, 0, 1, 2] }, 0.45, 150)])
eq(label(fs()), '8 min F / 2:30 min S', 'goals: fast + steady label')
eq(key(fs(300)), key(fs()), 'goals: fast + steady key ignores pace')

const planSplit = [0, 1].flatMap(b => [0, 1, 2, 3].flatMap(it => [
  gseg({ km: 0.4, paceSec: b ? 280 : 300, effort: 'fast', block: [b, it, 4, 2] }, 0.4, 115), gseg({ sec: 90, effort: 'rest', block: [b, it, 4, 2] })]))
eq(labelRows(detect(run({ segments: planSplit }), null)), rows2, 'Watch plan with two target paces → two blocks, past runs too')

// ─── plain Work effort (2026-12-09): F / S / E only on Fartlek or when the user sets them ───
const mixedFS: SubType = { blocks: [{ reps: 3, steps: [{ km: 0.8, effort: 'fast' }, { sec: 90, effort: 'rest' }, { km: 0.4, effort: 'steady' }] }] }
eq(plain(mixedFS), { blocks: [{ reps: 3, steps: [{ km: 0.8, effort: 'work' }, { sec: 90, effort: 'rest' }, { km: 0.4, effort: 'work' }] }] }, 'plain: F/S/E → work, rest kept')
eq(plain(plain(mixedFS)), plain(mixedFS), 'plain: idempotent')
eq(plain(NONE), NONE, 'plain: None stays None')
eq(label(plain(mixedFS)), '3 × (800–400 m / 1:30 min)', 'plain mixed reps read without letters')
eq(label({ blocks: [{ reps: 1, steps: [{ sec: 120, effort: 'work' }, { sec: 60, effort: 'easy' }] }] }), '2 min / 1 min E', 'work next to a hand-set effort: no stray space')
eq(repsSub(6, { km: 0.8 }, 90).blocks[0].steps[0].effort, 'work', 'Reps form builds work')
eq(singleSub({ km: 10 }).blocks[0].steps[0].effort, 'work', 'Single form builds work')
eq([tabFor(repsSub(6, { km: 0.8 }, 90)), tabFor(singleSub({ km: 10 }))], ['reps', 'single'], 'tabFor: work reps / single')
eq([tabFor({ blocks: [{ reps: 6, steps: [{ km: 0.8, effort: 'fast' }, { sec: 90, effort: 'rest' }] }] }),
    tabFor({ blocks: [{ reps: 1, steps: [{ km: 10, effort: 'steady' }] }] })], ['builder', 'builder'], 'tabFor: an effort opens in Builder (Reps / Single would save it as Work)')
eq([isFartlek('Fartlek'), isFartlek(' fartlek '), isFartlek('Interval'), isFartlek(undefined)], [true, true, false, false], 'isFartlek by name')
eq([...fartlekIds([{ id: 'a', name: 'Fartlek' }, { id: 'b', name: 'Interval' }])], ['a'], 'fartlekIds')

// detect: efforts guessed only on Fartlek
const fsG = [gseg({ sec: 120, effort: 'fast', kind: 'work', block: [0, 0, 3, 2] } as any, 0.5, 120),
             gseg({ sec: 60, effort: 'easy', kind: 'work', block: [0, 0, 3, 2] } as any, 0.2, 60)]
const fsRun = run({ segments: [0, 1, 2].flatMap(it => fsG.map(g => ({ ...g, goal: { ...g.goal!, block: [0, it, 3, 2] as [number, number, number, number] } }))) })
eq(label(detect(fsRun, null)), '3 × (2 min / 1 min)', 'not Fartlek: plain work, no letters')
// a Watch recovery as long as the work step never counts as a rep (Bar, 2026-12-19), also when its target pace makes it "easy"
for (const [amt, set, f] of [[{ km: 0.5 }, '5 × 500 m / 500 m', '5 × (500 m F / 500 m E)'], [{ sec: 120 }, '5 × 2 min / 2 min', '5 × (2 min F / 2 min E)']] as const) {
  const same = run({ segments: [0, 1, 2, 3, 4].flatMap(it => [
    gseg({ ...amt, effort: 'fast', kind: 'work', paceSec: 240, block: [0, it, 5, 2] } as any, 0.5, 120),
    gseg({ ...amt, effort: 'easy', kind: 'recovery', paceSec: 330, block: [0, it, 5, 2] } as any, 0.5, 165)]) })
  eq(label(detect(same, null)), set, 'equal work and recovery: 5 reps, not 10')
  eq(label(detect(same, null, true)), f, 'the same on Fartlek: the efforts keep them apart')
  for (const e of ['rest', 'fast', 'steady', 'easy'] as const) {
    const typed: SubType = { blocks: [{ reps: 5, steps: [{ ...amt, effort: 'work' }, { ...amt, effort: e }] }] }
    eq([blockLabels(typed).length, label(typed)!.startsWith('5 × '), key(typed) === key(repsSub(10, amt))], [1, true, false], `typed work + ${e}: kept apart`)
  }
}
eq(label(detect(fsRun, null, true)), '3 × (2 min F / 1 min E)', 'Fartlek: guessed efforts kept')
eq(detect(fsRun, null)!.blocks[0].steps.map(s => s.effort), ['work', 'work'], 'not Fartlek: saved as work')
const fRuns = [run({ id: 'x', typeId: 'fk', segments: fsRun.segments }), run({ id: 'y', typeId: 't1', segments: fsRun.segments })]
const effF = effectiveAll(fRuns, new Set(['fk']))
eq([label(effF.x), label(effF.y)], ['3 × (2 min F / 1 min E)', '3 × (2 min / 1 min)'], 'effectiveAll: Fartlek type guesses, others plain')
eq(effectiveAll([run({ id: 'z', subType: mixedFS })], new Set()).z, mixedFS, 'a saved sub-type is shown as saved (clean-up is the migration)')

// I2: a mile-planned Watch goal keeps its planned unit (label), the match key still comes from km
const mileGoals = (planned: boolean) => [0, 1, 2].map(it => gseg({ km: 1.61, effort: 'fast', block: [0, it, 3, 1], ...(planned ? { planned: { value: 1, unit: 'mi' as const } } : {}) }, 1.61, 480))
eq(label(fromGoals(mileGoals(true))), '3 × 1 mi', 'fromGoals: mile plan labelled in miles')
eq(key(fromGoals(mileGoals(true))!), key(fromGoals(mileGoals(false))!), 'fromGoals: planned never changes the key')

// RA-6: a saved sub-type (no planned unit) borrows the Watch plan's unit for display; key unchanged
{
  const planSegs = [0, 1, 2].map(i => ({ type: 'rep', label: 'Work · 800 m', distanceKm: 0.8, timeSec: 180, avgHr: null,
    goal: { km: 0.8, effort: 'work', kind: 'work', block: [0, i, 3, 1], planned: { value: 800, unit: 'm' } } })) as Segment[]
  const saved: SubType = { blocks: [{ reps: 3, steps: [{ km: 0.8, effort: 'work' }] }] }
  eq(label(saved, 'mi'), '3 × 0.5 mi', 'saved sub-type alone follows the user unit')
  eq(label(withPlanned(saved, planSegs), 'mi'), '3 × 800 m', 'saved sub-type borrows the plan unit')
  eq(key(withPlanned(saved, planSegs)), key(saved), 'borrowed unit never changes the key')
  eq(withPlanned(saved, null), saved, 'no plan: unchanged')
  eq(label(effectiveAll([run({ id: 'wp', typeId: 't', subType: saved, segments: planSegs })])['wp']!, 'mi'), '3 × 800 m', 'effectiveAll applies it')
}
console.log('subtypes.check: all passed')
