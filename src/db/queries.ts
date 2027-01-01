// All local reads/writes. Every user change goes through writeChange (local row + outbox, one transaction).
import type { SQLiteBindValue } from 'expo-sqlite'
import { Image } from 'expo-image'
import { db } from './schema'
import { JSON_COLS, filterPulled, type RunRow } from './merge'
import type { ProfileRow } from '../utils/profile'
import type { ShoeRow } from '../shoes/shoes'
import type { TargetRow } from '../targets/targets'
import { canon } from '../healthkit/late'
import { clearPictures, forgetPicture } from '../routes/picture'
import type { Pt } from '../routes/route'
import type { MyRaceRow, Race } from '../races/races'

export type Table = 'runs' | 'run_types' | 'profiles' | 'shoes' | 'targets' | 'races' | 'my_races'
export interface RunTypeRow { id: string; name: string; hue: number; deleted: number; default_shoe_id: string | null }
export interface PendingOp { seq: number; tbl: Table; row_id: string; kind: OpKind; patch: string }
export type OpKind = 'insert' | 'update' | 'delete'

const COLS: Record<Table, readonly string[]> = {
  runs: ['id', 'healthkit_uuid', 'type_id', 'name', 'date', 'started_at', 'distance_km', 'time_sec', 'avg_hr', 'max_hr',
    'min_hr', 'elev_gain', 'cadence', 'stride_m', 'calories','source', 'notes', 'splits', 'splits_mi', 'bests', 'segments', 'hr_hist', 'hr_curve', 'needs_type', 'shoe_id', 'sub_type', 'rpe', 'indoor', 'weather', 'photo', 'merge', 'merged_into', 'edits', 'updated_at'],
  run_types: ['id', 'name', 'hue', 'deleted', 'default_shoe_id', 'updated_at'],
  profiles: ['id', 'unit', 'temp_unit', 'weight_unit', 'height_unit', 'week_start', 'first_name', 'last_name', 'dob', 'sex', 'height_cm', 'weight_kg', 'resting_hr',
    'vo2max', 'hr_max', 'hr_max_manual', 'zone_method', 'lthr', 'zone_bounds', 'insights_layout', 'badges_seen', 'runs_from', 'username', 'zone_starts', 'notify', 'photo', 'updated_at'],
  shoes: ['id', 'brand', 'model', 'name', 'color', 'in_use_from', 'limit_km', 'extra_km', 'retired',
    'alert_level', 'card_dismissed', 'updated_at'],
  targets: ['id', 'kind', 'period', 'repeats', 'goal_km', 'goal_runs', 'goal_sec', 'starts_on', 'due_on', 'ended_on',
    'position', 'celebrated_on', 'set_by', 'notice', 'deleted', 'updated_at'],
  races: ['id', 'name', 'date', 'confirmed', 'city', 'code', 'country', 'country_name', 'tz', 'surface', 'distances', 'website', 'photo', 'photo_credit', 'cancelled', 'updated_at'],
  my_races: ['id', 'race_id', 'status', 'distance_km', 'target_sec', 'run_id', 'no_run', 'name', 'date', 'city', 'start_time', 'website', 'added_at', 'deleted', 'updated_at'],
}

// JS value → SQLite value: objects/arrays as JSON text, booleans as 0/1
function toSql(v: unknown): SQLiteBindValue {
  if (v === undefined || v === null) return null
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'object') return JSON.stringify(v)
  return v as SQLiteBindValue
}

function parseRun(r: Record<string, unknown>): RunRow {
  const out: Record<string, unknown> = { ...r }
  for (const c of JSON_COLS) out[c] = r[c] == null ? (c === 'edits' ? {} : null) : JSON.parse(r[c] as string)
  return out as unknown as RunRow
}

// ─── Reads ───────────────────────────────────────────────────────────────────

/** The signed-in user's profile (the phone holds one user's data), or null before the first pull. */
export function loadProfile(): ProfileRow | null {
  const r = db.getFirstSync<Record<string, unknown>>('SELECT * FROM profiles LIMIT 1')
  if (!r) return null
  return {
    ...r,
    hr_max_manual: r.hr_max_manual === 1,
    zone_bounds: r.zone_bounds == null ? null : JSON.parse(r.zone_bounds as string),
    zone_starts: r.zone_starts == null ? null : JSON.parse(r.zone_starts as string),
    insights_layout: r.insights_layout == null ? null : JSON.parse(r.insights_layout as string),
    notify: r.notify == null ? null : JSON.parse(r.notify as string),
    badges_seen: r.badges_seen == null ? null : JSON.parse(r.badges_seen as string),
  } as unknown as ProfileRow
}

/** Every run the user wants to see. Runs before profiles.runs_from stay stored but are left out here, so no screen, stat or backfill sees them; nor does one see the parts of a merged run (RA-66). */
export function loadRuns(): RunRow[] {
  const shown = "FROM runs WHERE merged_into IS NULL AND date >= COALESCE((SELECT runs_from FROM profiles LIMIT 1), '')"
  const ids = db.getAllSync<{ id: string }>(`SELECT id ${shown} ORDER BY date DESC, started_at DESC`).map(r => r.id)
  const missing = ids.filter(id => !parsed.has(id))
  if (missing.length > 20) for (const r of db.getAllSync<Record<string, unknown>>(`SELECT * ${shown}`)) parsed.set(r.id as string, parseRun(r))
  else for (const id of missing) parsed.set(id, getRunRow(id)!)
  return ids.map(id => parsed.get(id)!)
}

// Reading and parsing every run takes long on a phone and used to happen twice per change: rows stay parsed until written to.
// Every write to `runs` must call forget(). The rows are shared: never change one in place.
const parsed = new Map<string, RunRow>()
const forget = (tbl: Table, id: string) => { if (tbl === 'runs') parsed.delete(id) }

export function getRunRow(id: string): RunRow | null {
  const r = db.getFirstSync<Record<string, unknown>>('SELECT * FROM runs WHERE id = ?', [id])
  return r ? parseRun(r) : null
}

/** RA-66: runs that are part of a merged one. Only the import needs them: they are saved already. */
export const hiddenRuns = () =>
  db.getAllSync<{ id: string; started_at: string | null; time_sec: number }>('SELECT id, started_at, time_sec FROM runs WHERE merged_into IS NOT NULL')

export const loadRunTypes = (): RunTypeRow[] =>
  db.getAllSync<RunTypeRow>('SELECT * FROM run_types WHERE deleted = 0')   // the store puts them in order

export const loadShoes = (): ShoeRow[] =>
  db.getAllSync<Record<string, unknown>>('SELECT * FROM shoes ORDER BY in_use_from DESC')
    .map(r => ({ ...r, retired: r.retired === 1 }) as unknown as ShoeRow)

export const loadTargets = (): TargetRow[] =>
  db.getAllSync<Record<string, unknown>>('SELECT * FROM targets WHERE deleted = 0 ORDER BY position')
    .map(r => ({ ...r, repeats: r.repeats === 1 }) as unknown as TargetRow)

/** The shared list, from the last sync. */
export const loadRaces = (): Race[] =>
  db.getAllSync<Record<string, unknown>>('SELECT * FROM races ORDER BY date, name')
    .map(r => ({ ...r, confirmed: r.confirmed === 1, cancelled: r.cancelled === 1, distances: JSON.parse(r.distances as string) }) as unknown as Race)
export const loadMyRaces = (): MyRaceRow[] =>
  db.getAllSync<Record<string, unknown>>('SELECT * FROM my_races WHERE deleted = 0')
    .map(r => ({ ...r, no_run: r.no_run === 1 }) as unknown as MyRaceRow)

// ─── Writes ──────────────────────────────────────────────────────────────────

/** Offline before the first pull there is no local profile row yet; an update needs one. The cloud row always exists (signup trigger). */
export const ensureProfileRow = (userId: string) =>
  db.runSync('INSERT OR IGNORE INTO profiles (id) VALUES (?)', [userId])

/** RA-71: the server already has the photo, so only the phone's copy changes; a queued upload could undo a newer one. */
export function setLocalPhoto(userId: string, path: string | null) {
  ensureProfileRow(userId)
  db.runSync('UPDATE profiles SET photo = ? WHERE id = ?', [path, userId])
}

/** RA-70: like setLocalPhoto, the server already has it. */
export function setLocalRunPhoto(id: string, path: string | null) {
  forget('runs', id)
  db.runSync('UPDATE runs SET photo = ? WHERE id = ?', [path, id])
}

function upsertLocal(tbl: Table, row: Record<string, unknown>) {
  forget(tbl, row.id as string)
  const cols = COLS[tbl].filter(c => c in row)  // drops cloud-only columns such as user_id
  db.runSync(
    `INSERT INTO ${tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
     ON CONFLICT(id) DO UPDATE SET ${cols.filter(c => c !== 'id').map(c => `${c} = excluded.${c}`).join(',')}`,
    cols.map(c => toSql(row[c])),
  )
}

/**
 * A user change: update the local row and queue it for upload, atomically.
 * insert = add if missing (an existing row is left alone and nothing is queued);
 * update = set only the given columns; delete = remove the row (RA-8 shoes only).
 */
export function writeChange(tbl: Table, kind: OpKind, row: Change) {
  db.withTransactionSync(() => write(tbl, kind, row))
}
/** RA-66: a merge or an undo, all or nothing. Only the run itself and its shoe are sent; the cloud hides and shows the parts by itself. */
export function writeMerge(w: { main: Change; shoe: string | null; parts: string[]; into: string | null }) {
  db.withTransactionSync(() => {
    for (const id of w.parts) {
      forget('runs', id)
      db.runSync('UPDATE runs SET merged_into = ? WHERE id = ?', [w.into, id])
    }
    write('runs', 'update', w.main)
    if ((getRunRow(w.main.id)?.shoe_id ?? null) !== w.shoe) write('runs', 'update', { id: w.main.id, shoe_id: w.shoe })
  })
}
type Change = { id: string } & Record<string, unknown>
function write(tbl: Table, kind: OpKind, row: Change) {
  forget(tbl, row.id)
  if (tbl === 'runs' && 'merge' in row) forgetRoute(row.id)
  if (kind === 'delete') {
    db.runSync(`DELETE FROM ${tbl} WHERE id = ?`, [row.id])
  } else if (kind === 'insert') {
    const cols = COLS[tbl].filter(c => c in row)
    const res = db.runSync(
      `INSERT OR IGNORE INTO ${tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      cols.map(c => toSql(row[c])),
    )
    if (res.changes === 0) return
  } else {
    const cols = COLS[tbl].filter(c => c !== 'id' && c in row)
    if (cols.length === 0) return
    db.runSync(`UPDATE ${tbl} SET ${cols.map(c => `${c} = ?`).join(',')} WHERE id = ?`,
      [...cols.map(c => toSql(row[c])), row.id])
  }
  db.runSync('INSERT INTO pending_ops (tbl, row_id, kind, patch) VALUES (?, ?, ?, ?)',
    [tbl, row.id, kind, JSON.stringify(row)])
}

/**
 * Rows from the cloud. Rows with unsent local *updates* are skipped (local wins until pushed).
 * A pending *insert* for a row the cloud already has can never win (the push is ignored as a duplicate),
 * so the cloud row is applied and that insert op dropped.
 */
export function applyPulled(tbl: Table, rows: Record<string, unknown>[]) {
  // a pending update or delete wins over the pulled row until it is pushed
  const updating = new Set(pendingOps().filter(o => o.tbl === tbl && o.kind === 'update').map(o => o.row_id))
  // deleted here: never re-add, even if the delete op failed
  for (const r of db.getAllSync<{ row_id: string }>("SELECT row_id FROM pending_ops WHERE tbl = ? AND kind = 'delete'", [tbl])) updating.add(r.row_id)
  // RA-66: a merge or undo that isn't sent yet: the cloud doesn't know about its parts
  const merging = tbl !== 'runs' ? [] : pendingOps().filter(o => o.tbl === 'runs' && o.kind === 'update').map(o => ({ id: o.row_id, patch: JSON.parse(o.patch) as Partial<RunRow> })).filter(o => 'merge' in o.patch)
  for (const r of rows) if (merging.some(o => r.merged_into === o.id || o.patch.merge?.parts.some(p => p.id === r.id))) updating.add(r.id as string)
  db.withTransactionSync(() => {
    for (const r of filterPulled(rows as ({ id: string } & Record<string, unknown>)[], updating)) {
      if (tbl === 'runs' && canon(r.merge ?? null) !== canon(getRunRow(r.id)?.merge ?? null)) forgetRoute(r.id)   // merged or undone on another phone
      upsertLocal(tbl, r)
      db.runSync("DELETE FROM pending_ops WHERE tbl = ? AND row_id = ? AND kind = 'insert'", [tbl, r.id])
    }
  })
}

// ─── Routes (never in the outbox; what a friend or coach may see is sent by src/routes/uploadRoutes.ts) ───

export function readRoute(runId: string): Pt[] | null {
  const p = db.getFirstSync<{ points: string }>('SELECT points FROM routes WHERE run_id = ?', [runId])?.points
  return p ? JSON.parse(p) : null
}
export const writeRoute = (runId: string, pts: Pt[] | null) =>
  db.runSync('INSERT OR REPLACE INTO routes (run_id, points) VALUES (?, ?)', [runId, pts ? JSON.stringify(pts) : ''])
let routesDropped = 0
/** Changes when a saved route was dropped: useRoute() then reads again. */
export const routeEpoch = () => routesDropped
/** RA-66: merged or undone, so this run's route is another one. readRoutes() makes it again. */
function forgetRoute(runId: string) {
  routesDropped++
  db.runSync('DELETE FROM routes WHERE run_id = ?', [runId])
  forgetPicture(runId)
}
/** null = not looked up yet, '' = no name known. */
export const readPlace = (runId: string): string | null =>
  db.getFirstSync<{ place: string | null }>('SELECT place FROM routes WHERE run_id = ?', [runId])?.place ?? null
export const writePlace = (runId: string, place: string) =>
  db.runSync('UPDATE routes SET place = ? WHERE run_id = ?', [place, runId])
/** Runs already looked up, and whether any had a route. */
export function routeState(): { done: Set<string>; any: boolean } {
  const rows = db.getAllSync<{ run_id: string; has: number }>("SELECT run_id, points <> '' AS has FROM routes")
  return { done: new Set(rows.map(r => r.run_id)), any: rows.some(r => r.has === 1) }
}

// ─── Outbox ──────────────────────────────────────────────────────────────────

/** Ops still to send, oldest first. Failed ops (rejected by the server) are kept but skipped. */
export const pendingOps = (): PendingOp[] =>
  db.getAllSync<PendingOp>('SELECT seq, tbl, row_id, kind, patch FROM pending_ops WHERE failed = 0 ORDER BY seq')
export const pendingCount = () =>
  db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM pending_ops WHERE failed = 0')?.n ?? 0
export const deleteOp = (seq: number) => db.runSync('DELETE FROM pending_ops WHERE seq = ?', [seq])
export const markOpFailed = (seq: number) => db.runSync('UPDATE pending_ops SET failed = 1 WHERE seq = ?', [seq])

// ─── Meta (last pull time per table, owner of the local data) ────────────────

export const getMeta = (key: string) =>
  db.getFirstSync<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [key])?.value ?? null
export const setMeta = (key: string, value: string) =>
  db.runSync('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', [key, value])

let epoch = 0
/** Bumped by clearAll(); a sync that started before a logout stops writing. */
export const getEpoch = () => epoch

/** Log out: the next user of this phone must see nothing of this one. */
export function clearAll() {
  epoch++
  parsed.clear()
  db.execSync('DELETE FROM runs; DELETE FROM run_types; DELETE FROM profiles; DELETE FROM shoes; DELETE FROM targets; DELETE FROM races; DELETE FROM my_races; DELETE FROM routes; DELETE FROM pending_ops; DELETE FROM sync_state;')
  clearPictures()
  Image.clearDiskCache().catch(() => {})  // RA-70: other people's run photos
}
