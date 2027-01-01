// Run: node src/db/sync.check.ts
/// <reference types="node" />
import type { Run } from '../types/index.ts'
import { readFileSync } from 'node:fs'
import { cloudKey, diffEdits, filterPulled, fromCloud, healthIds, rowToRun, runToRow } from './merge.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const raw: Run = {
  id: 'r1', healthkitUuid: 'r1', typeId: null, name: 'Easy: 10km', date: '2026-11-01',
  startedAt: '2026-11-01T05:00:00.000Z',
  distanceKm: 10, timeSec: 3600, avgHr: 140, maxHr: 160, minHr: 120,
  elevGain: 30, cadence: 170, strideM: null, calories: 600, source: 'apple_health', notes: null,
  segments: null, splits: [{ km: 1, timeSec: 360, avgHr: 140 }], splitsMi: null, weather: null, hrHist: null, hrCurve: null,
  needsType: false,
  shoeId: null,
  subType: null,
}

// rowToRun applies edits on top, keeps the rest
const row = { ...runToRow(raw), edits: { distanceKm: 10.2, avgHr: 150 } }
const merged = rowToRun(row)
eq(merged.distanceKm, 10.2, 'edited distance wins')
eq(merged.avgHr, 150, 'edited HR wins')
eq(merged.timeSec, 3600, 'untouched field keeps HealthKit value')
eq(merged.splits, raw.splits, 'json columns pass through')
eq(rowToRun(runToRow(raw)).distanceKm, 10, 'no edits changes nothing')
eq(runToRow(raw).started_at, '2026-11-01T05:00:00.000Z', 'startedAt → started_at')
eq(rowToRun(runToRow(raw)).startedAt, '2026-11-01T05:00:00.000Z', 'started_at → startedAt')
eq(rowToRun({ ...runToRow(raw), started_at: undefined as unknown as null }).startedAt, null, 'missing started_at → null')

// diffEdits keeps only values that differ from HealthKit
eq(diffEdits(raw, {}, { name: 'Easy: 10km', distanceKm: 10.2 }), { distanceKm: 10.2 }, 'unchanged field not stored')
eq(diffEdits(raw, { distanceKm: 10.2 }, { distanceKm: 10 }), {}, 'editing back to original removes the edit')
eq(diffEdits(raw, { avgHr: 150 }, { distanceKm: 10.2 }), { avgHr: 150, distanceKm: 10.2 }, 'earlier edits kept')
eq(diffEdits(raw, {}, { avgHr: null }), { avgHr: null }, 'clearing a value is an edit')

// filterPulled skips rows that still have unsent local changes
eq(filterPulled([{ id: 'a' }, { id: 'b' }], new Set(['b'])).map(r => r.id), ['a'], 'pending row skipped')

// profiles: cloud key is user_id, local key is id
eq(cloudKey('profiles'), 'user_id', 'profiles keyed by user_id')
eq(cloudKey('runs'), 'id', 'runs keyed by id')
eq(fromCloud('profiles', [{ user_id: 'u1', first_name: 'Bar' }]), [{ user_id: 'u1', first_name: 'Bar', id: 'u1' }], 'user_id → id')
eq(fromCloud('runs', [{ id: 'r1' }]), [{ id: 'r1' }], 'other tables unchanged')

// RA-39: needs_type round-trips; SQLite gives 1/0, the cloud gives booleans
eq(runToRow({ ...raw, needsType: true }).needs_type, true, 'needsType → needs_type')
eq(rowToRun({ ...runToRow(raw), needs_type: 1 as unknown as boolean }).needsType, true, 'SQLite 1 → true')
eq(rowToRun({ ...runToRow(raw), needs_type: 0 as unknown as boolean }).needsType, false, 'SQLite 0 → false')
eq(rowToRun({ ...runToRow(raw), needs_type: true }).needsType, true, 'cloud true → true')
eq(rowToRun({ ...runToRow(raw), needs_type: undefined as unknown as boolean }).needsType, false, 'missing → false')

// RA-8: shoe_id round-trips
eq(runToRow({ ...raw, shoeId: 's1' }).shoe_id, 's1', 'shoeId → shoe_id')
eq(rowToRun({ ...runToRow(raw), shoe_id: 's1' }).shoeId, 's1', 'shoe_id → shoeId')
eq('shoe_id' in runToRow(raw), false, 'no shoe → column left out of the insert')
eq(rowToRun({ ...runToRow(raw), shoe_id: undefined as unknown as null }).shoeId, null, 'missing shoe_id → null')

// RA-42: sub_type round-trips and is never part of a HealthKit insert (a re-import can't overwrite it)
eq('sub_type' in runToRow({ ...raw, subType: { blocks: [] } }), false, 'sub-type left out of the insert')
eq(rowToRun({ ...runToRow(raw), sub_type: { blocks: [] } }).subType, { blocks: [] }, 'sub_type → subType')
eq(rowToRun(runToRow(raw)).subType, null, 'missing sub_type → null')
// RA-43: the run's stride round-trips; an old row without the column reads as null
eq(rowToRun(runToRow({ ...raw, strideM: 1.12 })).strideM, 1.12, 'stride_m → strideM')
eq(rowToRun({ ...runToRow(raw), stride_m: undefined as unknown as null }).strideM, null, 'missing stride_m → null')
// RA-6: mile splits round-trip; an old row / cloud payload without the column reads as null (never clears local data on its own)
eq(rowToRun(runToRow({ ...raw, splitsMi: [{ km: 1.61, timeSec: 580, avgHr: 150 }] })).splitsMi, [{ km: 1.61, timeSec: 580, avgHr: 150 }], 'splits_mi → splitsMi')
eq(rowToRun({ ...runToRow(raw), splits_mi: undefined as unknown as null }).splitsMi, null, 'missing splits_mi → null')
// RA-37: the fastest stretches round-trip; an old row reads as null = not measured
eq(rowToRun(runToRow({ ...raw, bests: { '5': 1471 } })).bests, { '5': 1471 }, 'bests → bests')
eq(rowToRun({ ...runToRow(raw), bests: undefined }).bests, null, 'missing bests → null')

// RA-79: the user's effort is never part of a HealthKit insert; RA-77: indoor is, and SQLite gives it back as 1 / 0
eq('rpe' in runToRow({ ...raw, rpe: 7 }), false, 'effort left out of the insert')
eq(rowToRun({ ...runToRow(raw), rpe: 7 }).rpe, 7, 'rpe → rpe')
eq(rowToRun(runToRow(raw)).rpe, null, 'missing rpe → null')
eq(runToRow({ ...raw, indoor: true }).indoor, true, 'indoor is inserted')
eq([1, 0, true, false, null, undefined].map(v => rowToRun({ ...runToRow(raw), indoor: v as boolean | null }).indoor),
  [true, false, true, false, null, null], 'indoor from SQLite and from the cloud')

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
// Tripwire: if any of these change, a HealthKit re-import could overwrite the user's type.
eq(src('../healthkit/importRuns.ts').includes("writeChange('runs', 'insert'"), true, 'import is insert-only')
eq(src('./queries.ts').includes('INSERT OR IGNORE INTO ${tbl}'), true, 'local insert ignores existing rows')
eq(src('./queries.ts').includes('splits_mi'), true, 'splits_mi is a synced runs column')
eq(src('./queries.ts').includes("'bests'"), true, 'bests is a synced runs column')
eq(src('./queries.ts').includes("'badges_seen'"), true, 'badges_seen is a synced profile column')
eq(src('./queries.ts').includes("'photo', 'updated_at'"), true, 'photo is a synced profile column')
eq(src('./queries.ts').includes('JSON.parse(r.badges_seen'), true, 'badges_seen is parsed on load')
eq(src('../healthkit/importRuns.ts').includes('badges_seen'), false, 'the import never writes badges_seen itself')
eq(/\brpe\b/.test(src('../healthkit/importRuns.ts')), false, 'the import never writes the effort')
eq(/update'[^\n]*\bnotes\b/.test(src('../healthkit/importRuns.ts')), false, 'no backfill writes the notes')
eq(src('./queries.ts').includes("'rpe', 'indoor'"), true, 'rpe and indoor are synced runs columns')
eq(src('./schema.ts').includes("key = 'pulled:runs'"), true, 'runs are pulled again after the update')
eq(src('./queries.ts').includes("'weather', 'photo', 'merge', 'merged_into', 'edits'"), true, 'run photo is a synced column')
eq(/\bphoto\b/.test(src('../healthkit/importRuns.ts')), false, 'the import never writes the photo')
eq(rowToRun({ ...runToRow(raw), photo: 'a/b.jpg' }).photo, 'a/b.jpg', 'photo → photo')
eq('photo' in runToRow({ ...raw, photo: 'a/b.jpg' }), false, 'photo left out of the insert')
eq(src('./queries.ts').includes("'runs_from'"), true, 'runs_from is a synced profile column')
eq(src('./queries.ts').match(/forget\(tbl, /g)?.length, 2, 'both ways to write a run drop its parsed copy')
eq(src('./queries.ts').includes('parsed.clear()'), true, 'logout drops the parsed runs')
eq(src('./queries.ts').match(/FROM runs (?!WHERE)/g), null, 'every read of runs is filtered (runs_from, or one id)')
// RA-23: targets sync, and a logout leaves none behind
eq(src('./sync.ts').includes("'targets'"), true, 'targets are pulled')
eq(src('./queries.ts').includes('DELETE FROM targets;'), true, 'logout clears the targets')
// RA-54: who set a target reaches the phone, also when an older app pulled it before
eq(src('./queries.ts').includes("'set_by', 'notice'"), true, 'set_by and notice are synced target columns')
eq(src('./schema.ts').includes("key = 'pulled:targets'"), true, 'targets are pulled again after the update')
// Routes show where someone lives: never in the outbox or the sync, gone after a logout
eq(src('./queries.ts').includes('DELETE FROM routes;') && src('./queries.ts').includes('clearPictures()'), true, 'logout clears routes and map pictures')
eq([src('./sync.ts'), src('../api/sync.ts')].some(x => /route/i.test(x)), false, 'routes never go through the sync or the outbox')
eq(src('./queries.ts').includes("'celebrated_on'"), true, 'celebrated_on is a synced column')
eq(src('../api/sync.ts').includes('ignoreDuplicates: true'), true, 'cloud insert ignores existing rows')

// RA-67: races are only pulled, my races sync, a logout clears both
eq(src('./sync.ts').includes("'races', 'my_races'"), true, 'races are pulled before my races')
eq(src('./queries.ts').includes('DELETE FROM races; DELETE FROM my_races;'), true, 'logout clears the races')
eq(src('../store/useRaceStore.ts').includes("writeChange('races'"), false, 'the shared list is never written by the app')

// RA-66: merged runs. An import never writes these two, and a part stays out of every list
eq(['merge', 'merged_into'].some(k => k in runToRow(raw)), false, 'merge columns left out of the insert')
eq(src('./queries.ts').includes("'photo', 'merge', 'merged_into', 'edits'"), true, 'merge columns are synced')
eq(src('./queries.ts').includes('merged_into IS NULL'), true, 'loadRuns leaves the parts out')
eq(src('./schema.ts').includes("ADD COLUMN merged_into TEXT; DELETE FROM sync_state WHERE key = 'pulled:runs'"), true, 'runs are pulled again: an older app version may have dropped the two columns')
eq(src('../healthkit/importRuns.ts').includes('...hiddenRuns()'), true, 'parts of merged runs are never imported again')
eq(src('../healthkit/importRuns.ts').match(/!r\.merge\b/g)?.length, 5, 'no backfill reads a merged run')
eq(src('../healthkit/importRuns.ts').match(/fill\(r\.id, /g)?.length, 5, 'nor writes into one that was merged meanwhile')
const two = { parts: [{ id: 'a', uuid: 'a', km: 1, sec: 300, rest: 0 }, { id: 'b', uuid: 'b', km: 1, sec: 300, rest: 9 }], before: {} }
eq([healthIds({ healthkitUuid: 'a', merge: null }), healthIds({ healthkitUuid: 'a', merge: two }), healthIds({ healthkitUuid: '' })], [['a'], ['a', 'b'], []], 'the workouts a run is made of')

eq(src('./sync.ts').includes("setMeta('pulled:runs', '')"), true, 'a refused merge takes the runs from the cloud')
eq(src('./queries.ts').includes("{ id, merged_into"), false, 'a part is never sent: the cloud hides it with the merged run')

console.log('sync.check: all passed')
