// Run: node src/merge/merge.check.ts
import { timeForKm } from '../achievements/badges.ts'
import { rowToRun, runToRow, type RunRow } from '../db/merge.ts'
import type { Run } from '../types/index.ts'
import { labelled, LABELS, mergeRows, problem, sameLabels, tooLong, undoRows, userFields } from './merge.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const run = (id: string, min: number, km: number, sec: number, more: Partial<Run> = {}): Run => ({
  id, healthkitUuid: id, typeId: null, name: `Run: ${km.toFixed(1)}km`, date: '2026-12-28', startedAt: new Date(Date.parse('2026-12-28T06:00:00Z') + min * 60_000).toISOString(),
  distanceKm: km, timeSec: sec, avgHr: 140, maxHr: 160, minHr: 120, elevGain: 10, cadence: 170, strideM: null, calories: 100, source: 'apple_health', notes: null,
  segments: null, splits: [], splitsMi: null, weather: null, hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...more,
})
const row = (r: Run, more: Partial<RunRow> = {}): RunRow => ({ ...runToRow(r), notes: r.notes, rpe: null, sub_type: null, shoe_id: null, ...more })
const a = run('a', 0, 2, 990), b = run('b', 17, 5.05, 1801), c = run('c', 48, 1.51, 697), far = run('d', 600, 5, 1500)
const list = [far, c, b, a], none = () => null

// which runs
eq(problem(['a'], list, none), 'Select two or more runs.', 'one run')
eq(problem(['c', 'a', 'b'], list, none), null, 'three in a row, in any order')
eq(problem(['a', 'c'], list, none), "There's another run between these. Select it too.", 'one skipped')
eq(problem(['c', 'd'], list, none), 'These runs are more than 30 minutes apart.', 'hours apart')
eq(problem(['a', 'b'], [b, { ...a, merge: { parts: [], before: {} } }], none), 'One of these is already merged. Undo that first, then merge them all.', 'merged already')
eq(problem(['a', 'b'], list, id => (id === 'b' ? 'Tel Aviv 10K' : null)), 'This run is your result for Tel Aviv 10K. Merging would change your race time.', 'race result')
eq(problem(['a', 'b'], [{ ...b, source: 'strava' }, a], none) != null, true, 'only runs from Apple Health')
eq([tooLong([1800]), tooLong([5, 1801])], [false, true], 'the real breaks: up to 30 minutes each')

// the user's own fields
const easy = row(a, { type_id: 'easy', shoe_id: 's1', notes: 'Legs heavy', rpe: 6 }), tempo = row(b, { type_id: 'tempo', shoe_id: 's2', notes: 'Flew' }), cool = row(c, { needs_type: true })
const f = userFields([easy, tempo, cool])
eq([f.type_id, f.shoe_id, f.rpe, f.notes, f.needs_type, f.sub_type], ['tempo', 's2', 6, 'Legs heavy\n\nFlew', false, null], 'from the longest, one effort, all notes')
eq(userFields([easy, { ...tempo, rpe: 8 }]).rpe, null, 'two different efforts')
eq(userFields([easy, { ...tempo, rpe: 6 }]).rpe, 6, 'the same effort twice')
eq(userFields([row(a), { ...row(b), needs_type: true }]).needs_type, true, 'no type and one was waiting')
eq(f.edits, {}, 'nothing corrected')
eq(userFields([{ ...easy, edits: { distanceKm: 2.1 } }, tempo]).edits, { distanceKm: 7.15 }, 'a corrected distance goes into the total')
eq(userFields([{ ...easy, edits: { avgHr: 150, maxHr: 150 } }, tempo]).edits, { avgHr: Math.round((150 * 990 + 140 * 1801) / 2791), maxHr: 160 }, 'corrected heart rate')
eq(userFields([easy, { ...tempo, edits: { name: 'Park loop' } }]).edits, { name: 'Park loop' }, "the longest run's own name")
eq(userFields([{ ...easy, edits: { name: 'Warm-up' } }, tempo]).edits, {}, "a shorter run's name is not taken")

// merge → undo gives back the same rows
const joined = run('a', 0, 7.05, 2791, { segments: [{ type: 'main', label: 'Run 1', distanceKm: 2, timeSec: 990, avgHr: 128, part: 1 }, { type: 'main', label: 'Run 2', distanceKm: 5.05, timeSec: 1801, avgHr: 158, part: 2 }] })
const sqlite = { ...easy, needs_type: 0 as unknown as boolean, indoor: 1 as unknown as boolean }
const w = mergeRows([sqlite, tempo], joined, { type_id: 'tempo', shoe_id: null }, [0, 30])
eq([w.main.id, w.parts, w.into, w.shoe], ['a', ['b'], 'a', null], 'one update for the cloud; the part is hidden')
eq(['shoe_id', 'merged_into', 'photo'].some(k => k in w.main), false, 'the shoe is its own update, a photo is never touched')
const main = { ...sqlite, ...w.main, shoe_id: w.shoe } as RunRow
eq([rowToRun(main).distanceKm, main.type_id, main.shoe_id], [7.05, 'tempo', null], 'the merged run, with the choices of the preview')
eq(rowToRun(main).merge!.parts, [{ id: 'a', uuid: 'a', km: 2, sec: 990, rest: 0 }, { id: 'b', uuid: 'b', km: 5.05, sec: 1801, rest: 30 }], 'its parts')
const back = undoRows(main)
eq([back.main.id, back.parts, back.into, back.shoe], ['a', ['b'], null, 's1'], 'undo: the run itself, the part shows again, the old shoe')
const restored = { ...main, ...back.main, shoe_id: back.shoe } as RunRow
for (const k of Object.keys(easy) as (keyof RunRow)[]) if (k !== 'indoor') eq(restored[k] ?? null, easy[k] ?? null, `undo brings back ${k}`)
eq([restored.merge, restored.indoor, restored.needs_type], [null, true, false], 'real booleans: the cloud refuses 0 and 1')
eq(['photo', 'shoe_id'].some(k => k in back.main), false, "a photo is never put back: its file may be gone")

// best times only inside what was run in one go (badges.ts)
const long = (rest: number, more: Partial<Run> = {}): Run => run('m', 0, 6, 1800, { splits: [1, 2, 3, 4, 5, 6].map(km => ({ km, timeSec: 300, avgHr: null })), bests: {},
  merge: { parts: [{ id: 'm', uuid: 'm', km: 3, sec: 900, rest: 0 }, { id: 'n', uuid: 'n', km: 3, sec: 900, rest }], before: {} }, ...more })
eq([timeForKm(long(59), 4), timeForKm(long(60), 4), timeForKm(long(60), 3)], [1200, null, 900], 'any distance, as with the badges')
const fixed = { edits: { distanceKm: 6.6 }, distanceKm: 6.6 }
eq([timeForKm(long(1500, fixed), 5), timeForKm(long(5, fixed), 5)], [null, Math.round(1800 * 5 / 6.6)], 'a corrected distance makes no 5K across a rest')

// labels
eq(LABELS.map(l => l.name), ['Work', 'Warm-up', 'Recovery', 'Cool-down'], 'the labels')
const warm = labelled(joined.segments!, 1, 'warmup')
eq(warm.map(s => [s.type, s.label]), [['warmup', 'Warm-up'], ['main', 'Run 2']], 'a warm-up')
eq(labelled(warm, 1, null)[0].label, 'Run 1', 'no label again')
eq(labelled(warm, 2, 'rest')[1].type, 'rest', 'a recovery')
eq(sameLabels(joined.segments, warm)!.map(s => s.label), ['Warm-up', 'Run 2'], 'a second read keeps the labels')

console.log('merge.check: all passed')
