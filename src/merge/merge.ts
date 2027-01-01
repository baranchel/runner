// RA-66: joining runs that were recorded in parts. Pure. Check: node src/merge/merge.check.ts. The numbers: src/healthkit/joinParts.ts.
import { rowToRun, runToRow, type RunRow } from '../db/merge.ts'
import type { Merge, Run, RunEdits, Segment } from '../types/index.ts'

const MAX_BREAK = 30 * 60       // s
const MAX_UNSURE = 2 * 3600     // s: a saved run has no end time, and pauses make it look shorter than it was. The real breaks are checked once Health was read
export const FAR = 'These runs are more than 30 minutes apart.'
export const UNREAD = "Couldn't read these runs from Apple Health. Nothing was changed."

const startOf = (r: Run) => (r.startedAt ? Date.parse(r.startedAt.replace(/(\.\d{3})\d+/, '$1')) : NaN)
const byStart = (a: Run, b: Run) => startOf(a) - startOf(b)

/** Why these runs can't be merged, or null. raceOf = the race whose result a run is. */
export function problem(ids: string[], runs: Run[], raceOf: (id: string) => string | null): string | null {
  const all = runs.filter(r => r.startedAt).sort(byStart), on = new Set(ids), mine = all.filter(r => on.has(r.id))
  if (ids.length < 2) return 'Select two or more runs.'
  if (mine.length < ids.length || mine.some(r => r.source !== 'apple_health' || !r.healthkitUuid)) return UNREAD
  if (mine.some(r => r.merge)) return 'One of these is already merged. Undo that first, then merge them all.'
  const race = mine.map(r => raceOf(r.id)).find(Boolean)
  if (race) return `This run is your result for ${race}. Merging would change your race time.`
  if (mine.some((r, i) => i > 0 && (startOf(r) - startOf(mine[i - 1])) / 1000 - mine[i - 1].timeSec > MAX_UNSURE)) return FAR
  const from = all.indexOf(mine[0])
  if (mine.some((r, i) => all[from + i] !== r)) return "There's another run between these. Select it too."
  return null
}
export const tooLong = (breaks: number[]) => breaks.some(s => s > MAX_BREAK)

const sum = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100

/** What the user set on the parts, for the merged run. rows: oldest first. */
export function userFields(rows: RunRow[]): Pick<RunRow, 'type_id' | 'shoe_id' | 'rpe' | 'notes' | 'needs_type' | 'sub_type' | 'edits'> {
  const shown = rows.map(rowToRun)
  const longest = shown.reduce((a, b) => (b.distanceKm > a.distanceKm ? b : a))
  const efforts = [...new Set(shown.flatMap(r => (r.rpe != null ? [r.rpe] : [])))]
  const edited = (k: keyof RunEdits) => rows.some(r => k in r.edits)
  const values = (k: 'distanceKm' | 'timeSec' | 'elevGain' | 'minHr' | 'maxHr') => shown.flatMap(r => (r[k] != null ? [r[k] as number] : []))
  const edits: RunEdits = {}
  for (const k of ['distanceKm', 'timeSec'] as const) if (edited(k)) edits[k] = sum(values(k))
  if (edited('elevGain')) edits.elevGain = values('elevGain').length ? sum(values('elevGain')) : null
  if (edited('avgHr')) {
    const hr = shown.filter(r => r.avgHr != null)
    edits.avgHr = hr.length ? Math.round(hr.reduce((n, r) => n + r.avgHr! * r.timeSec, 0) / hr.reduce((n, r) => n + r.timeSec, 0)) : null
  }
  if (edited('minHr')) edits.minHr = values('minHr').length ? Math.min(...values('minHr')) : null
  if (edited('maxHr')) edits.maxHr = values('maxHr').length ? Math.max(...values('maxHr')) : null
  if (longest.edits?.name) edits.name = longest.edits.name
  return {
    type_id: longest.typeId, shoe_id: longest.shoeId, sub_type: null,
    rpe: efforts.length === 1 ? efforts[0] : null,
    notes: shown.flatMap(r => (r.notes?.trim() ? [r.notes.trim()] : [])).join('\n\n') || null,
    needs_type: !longest.typeId && shown.some(r => r.needsType),
    edits,
  }
}

type Patch = { id: string } & Partial<RunRow>
/** One merge or undo. main goes to the cloud as a single update, and the cloud hides or shows the parts itself (trigger merge_changed):
 *  separate updates could fail one by one. The shoe is its own update: a shoe deleted elsewhere must not stop the rest. */
export interface Writes { main: Patch; shoe: string | null; parts: string[]; into: string | null }
// never touched by a merge: who the run is, and the photo (a changed photo's old file is gone, so undo must not bring it back)
const KEEP = new Set(['id', 'healthkit_uuid', 'date', 'started_at', 'source', 'photo', 'updated_at', 'merge', 'merged_into'])
const BOOL = new Set(['needs_type', 'indoor'])   // SQLite gives 1 / 0

/** The writes of a merge. rests = seconds stood still before each part. rows: the parts as stored, oldest first; chosen = type and shoe from the preview. */
export function mergeRows(rows: RunRow[], joined: Run, chosen: Pick<RunRow, 'type_id' | 'shoe_id'>, rests: number[]): Writes {
  const [main, ...rest] = rows, fields = userFields(rows)
  const next = Object.fromEntries(Object.entries({ ...runToRow(joined), ...fields, ...chosen }).filter(([k]) => !KEEP.has(k)))
  if (chosen.type_id) next.needs_type = false
  const before = Object.fromEntries(Object.keys(next).map(k => {
    const v = (main as unknown as Record<string, unknown>)[k] ?? null
    return [k, BOOL.has(k) && v != null ? Boolean(v) : v]
  }))
  const merge: Merge = { parts: rows.map((r, i) => ({ id: r.id, uuid: r.healthkit_uuid ?? r.id, km: rowToRun(r).distanceKm, sec: rowToRun(r).timeSec, rest: rests[i] ?? 0 })), before }
  delete next.shoe_id
  return { main: { id: main.id, ...next, merge } as Patch, shoe: chosen.shoe_id ?? null, parts: rest.map(r => r.id), into: main.id }
}

/** The writes of an undo: the run as it was; the parts show again. */
export function undoRows(main: RunRow): Writes {
  const { shoe_id, ...before } = main.merge!.before
  return { main: { id: main.id, ...before, merge: null } as Patch, shoe: (shoe_id as string | null) ?? null, parts: main.merge!.parts.slice(1).map(p => p.id), into: null }
}

/** What the user can call a part. */
export const LABELS: { type: Segment['type']; name: string }[] = [
  { type: 'main', name: 'Work' }, { type: 'warmup', name: 'Warm-up' }, { type: 'rest', name: 'Recovery' }, { type: 'cooldown', name: 'Cool-down' },
]
/** type null = no label: "Run 1" again. */
export const labelled = (segs: Segment[], part: number, type: Segment['type'] | null): Segment[] =>
  segs.map(s => (s.part !== part ? s : { ...s, type: type ?? 'main', label: LABELS.find(l => l.type === type)?.name ?? `Run ${part}` }))

/** Fresh segments with the labels the user gave the saved ones. */
export const sameLabels = (fresh: Segment[] | null, saved: Segment[] | null): Segment[] | null =>
  fresh && fresh.map(s => { const old = s.part && saved?.find(x => x.part === s.part); return old ? { ...s, type: old.type, label: old.label } : s })
