// Pure data logic for the DB layer (no React Native imports, so `node src/db/sync.check.ts` can run it).
import type { Merge, Run, RunEdits, SubType } from '../types/index.ts'

/** Columns holding JSON: TEXT in SQLite, jsonb in Postgres. */
export const JSON_COLS = ['splits', 'splits_mi', 'segments', 'hr_hist', 'hr_curve', 'weather', 'edits', 'sub_type', 'bests', 'merge'] as const

/** A run as stored (same snake_case columns locally and in the cloud), JSON columns parsed. */
export interface RunRow {
  id: string
  healthkit_uuid: string | null
  type_id: string | null
  name: string
  date: string
  started_at: string | null
  distance_km: number
  time_sec: number
  avg_hr: number | null
  max_hr: number | null
  min_hr: number | null
  elev_gain: number | null
  cadence: number | null
  stride_m: number | null
  calories: number | null
  source: Run['source']
  notes: string | null
  splits: Run['splits']
  splits_mi?: Run['splits'] | null  // RA-6
  bests?: Run['bests']  // RA-37: fastest stretch per badge distance (HealthKit-derived)
  segments: Run['segments']
  hr_hist: Run['hrHist']
  hr_curve: Run['hrCurve']
  needs_type: boolean
  shoe_id?: string | null  // left out of HealthKit inserts while null
  sub_type?: SubType | null  // RA-42: never in HealthKit inserts
  rpe?: number | null         // RA-79: never in HealthKit inserts
  indoor?: boolean | null     // RA-77: HealthKit-derived
  weather: Run['weather']
  photo?: string | null       // RA-70: never in HealthKit inserts
  merge?: Merge | null        // RA-66: made from several runs; never in HealthKit inserts
  merged_into?: string | null // RA-66: part of that run, hidden; never in HealthKit inserts
  edits: RunEdits
  updated_at?: string | null
}

/** Stored row → what screens show: HealthKit values with the user's edits on top. */
export function rowToRun(r: RunRow): Run {
  return {
    id: r.id, healthkitUuid: r.healthkit_uuid ?? '', typeId: r.type_id, name: r.name, date: r.date, startedAt: r.started_at ?? null,
    distanceKm: r.distance_km, timeSec: r.time_sec, avgHr: r.avg_hr, maxHr: r.max_hr, minHr: r.min_hr,
    elevGain: r.elev_gain, cadence: r.cadence, strideM: r.stride_m ?? null, calories: r.calories ?? null, source: r.source, notes: r.notes,
    splits: r.splits, splitsMi: r.splits_mi ?? null, bests: r.bests ?? null, segments: r.segments, hrHist: r.hr_hist ?? null, hrCurve: r.hr_curve ?? null,
    needsType: (r.needs_type as unknown) === 1 || r.needs_type === true, weather: r.weather,
    shoeId: r.shoe_id ?? null,
    subType: r.sub_type ?? null,
    rpe: r.rpe ?? null,
    photo: r.photo ?? null,
    merge: r.merge ?? null,
    indoor: r.indoor == null ? null : Boolean(r.indoor),  // SQLite: 1 / 0
    ...r.edits,
    edits: r.edits,
  }
}

/** Run (without edits) → row. Used for HealthKit imports. */
export function runToRow(r: Run): RunRow {
  return {
    id: r.id, healthkit_uuid: r.healthkitUuid || null, type_id: r.typeId, name: r.name, date: r.date, started_at: r.startedAt,
    distance_km: r.distanceKm, time_sec: r.timeSec, avg_hr: r.avgHr, max_hr: r.maxHr, min_hr: r.minHr,
    elev_gain: r.elevGain, cadence: r.cadence, stride_m: r.strideM, calories: r.calories, source: r.source, notes: r.notes,
    splits: r.splits, splits_mi: r.splitsMi ?? null, bests: r.bests ?? null, segments: r.segments, hr_hist: r.hrHist, hr_curve: r.hrCurve, needs_type: r.needsType, ...(r.shoeId ? { shoe_id: r.shoeId } : {}), weather: r.weather,
    indoor: r.indoor ?? null,
    edits: {},
  }
}

/** The Apple Health workouts a run is made of, oldest first: one, or the parts of a merged run (RA-66). */
export const healthIds = (r: Pick<Run, 'healthkitUuid' | 'merge'>): string[] =>
  r.merge ? r.merge.parts.map(p => p.uuid) : r.healthkitUuid ? [r.healthkitUuid] : []

/** New edits after saving `patch`: a field equal to the HealthKit value is dropped (= not edited). */
export function diffEdits(raw: Run, current: RunEdits, patch: RunEdits): RunEdits {
  const next: Record<string, unknown> = { ...current }
  for (const [k, v] of Object.entries(patch)) {
    if (v === raw[k as keyof Run]) delete next[k]
    else next[k] = v
  }
  return next as RunEdits
}

/** Pulled rows minus those with unsent local changes (the local change wins until it is pushed). */
export function filterPulled<T extends { id: string }>(rows: T[], pendingIds: Set<string>): T[] {
  return rows.filter(r => !pendingIds.has(r.id))
}

/** Column that identifies a row in the cloud. profiles has no id: one row per user, keyed by user_id. */
export const cloudKey = (tbl: string): 'id' | 'user_id' => (tbl === 'profiles' ? 'user_id' : 'id')

/** Pulled cloud rows → local shape (every local table is keyed by id). */
export const fromCloud = (tbl: string, rows: Record<string, unknown>[]): Record<string, unknown>[] =>
  cloudKey(tbl) === 'id' ? rows : rows.map(r => ({ ...r, id: r.user_id }))
