// Run: node src/healthkit/late.check.ts
import assert from 'node:assert/strict'
import type { RunRow } from '../db/merge.ts'
import { isLate, latePatch, waitsForWatch } from './late.ts'

const MIN = 60_000, end = Date.parse('2026-12-25T18:00:00Z')
assert.equal(isLate(end, end + 59 * MIN), true)
assert.equal(isLate(end, end + 60 * MIN), false, 'an hour later the Watch has sent everything')

const split = (km: number) => ({ km, timeSec: 300, avgHr: null })
const saved = {
  id: 'a', healthkit_uuid: 'a', type_id: 't1', name: 'Mine', date: '2026-12-25', started_at: '2026-12-25T17:00:00.000Z',
  distance_km: 10, time_sec: 3600, avg_hr: null, max_hr: null, min_hr: null, elev_gain: 20, cadence: 170, stride_m: 1.1, calories: 600,
  source: 'apple_health', notes: 'felt good', splits: [split(1), split(2)], splits_mi: null, bests: null, segments: null, hr_hist: null, hr_curve: null,
  needs_type: false, shoe_id: 's1', sub_type: { blocks: [] }, rpe: 7, weather: null, edits: { name: 'Mine' },
} as unknown as RunRow
const fresh = {
  ...saved, type_id: null, name: 'Run', notes: null, needs_type: true, shoe_id: null, sub_type: null, rpe: null, edits: {},
} as RunRow

assert.deepEqual(latePatch(saved, fresh), {}, "nothing new in Health: nothing written, and never the user's own fields")
assert.deepEqual(latePatch(saved, { ...fresh, avg_hr: 150, max_hr: 170, splits: [split(1), split(2), split(3)] }),
  { avg_hr: 150, max_hr: 170, splits: [split(1), split(2), split(3)] }, 'late samples')
assert.deepEqual(latePatch(saved, { ...fresh, splits: [split(1)], cadence: null, stride_m: null, distance_km: 0 }), {}, 'less than before keeps what is saved')
assert.deepEqual(latePatch(saved, { ...fresh, splits: [{ avgHr: null, timeSec: 300, km: 1 }, split(2)] }), {}, 'the order of keys is no change')
const seg = (goal: object | null) => ({ type: 'fast', label: 'x', distanceKm: 1, timeSec: 300, ...(goal ? { goal } : {}) })
const planned = { ...saved, segments: [seg({ kind: 'work', km: 1 })] } as unknown as RunRow
assert.deepEqual(latePatch(planned, { ...fresh, segments: [seg(null)] } as unknown as RunRow), {}, 'a plan that could not be read again stays')

const app = { isWatch: false, end }, watch = { isWatch: true, end }
assert.equal(waitsForWatch([app], true, end + MIN), true)
assert.equal(waitsForWatch([app], false, end + MIN), false, 'runs with the phone only: nothing to wait for')
assert.equal(waitsForWatch([watch], true, end + MIN), false)
assert.equal(waitsForWatch([app], true, end + 60 * MIN), false, 'the Watch had its time')
console.log('late.check: ok')
