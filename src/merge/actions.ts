// RA-66: everything that reads or writes a merge. The rules: merge.ts; the numbers: ../healthkit/joinParts.ts.
import { create } from 'zustand'
import { useNews } from '../achievements/useAchievements'
import type { RunRow } from '../db/merge'
import { getEpoch, getRunRow, writeChange, writeMerge } from '../db/queries'
import { syncNow } from '../db/sync'
import { readAgainLater, readParts, routesAgain } from '../healthkit/importRuns'
import { breakSec, joinParts, restSec } from '../healthkit/joinParts'
import { moveReminders } from '../notify/remind'
import { checkShoeAlerts } from '../shoes/alerts'
import { useRunStore } from '../store/useRunStore'
import { useShoeStore } from '../store/useShoeStore'
import type { Run, Segment } from '../types'
import { FAR, labelled, mergeRows, tooLong, undoRows, UNREAD } from './merge'

/** What the preview shows. Not saved. */
export interface Draft { rows: RunRow[]; run: Run; breakSec: number; rests: number[] }
export const useDraft = create<{ draft: Draft | null }>(() => ({ draft: null }))

const SYNC_WAIT = 5000   // ms: offline the phone's own copy has to do

/** Reads the parts and fills the draft. Returns why not, or null. */
export async function prepare(ids: string[]): Promise<string | null> {
  const epoch = getEpoch()
  await Promise.race([syncNow(), new Promise(r => setTimeout(r, SYNC_WAIT))])   // notes or effort added on another phone
  const rows = ids.map(getRunRow).filter((r): r is RunRow => r != null)
  const parts = rows.length === ids.length ? await readParts(rows.map(r => r.healthkit_uuid ?? '')) : null
  if (!parts || getEpoch() !== epoch) return UNREAD
  const breaks = parts.slice(1).map((p, i) => breakSec(parts[i], p))
  if (tooLong(breaks)) return FAR
  const ordered = parts.map(p => rows.find(r => r.healthkit_uuid?.toLowerCase() === p.run.healthkitUuid)!)
  useDraft.setState({ draft: { rows: ordered, run: joinParts(parts), breakSec: breaks.reduce((a, b) => a + Math.max(0, b), 0), rests: [0, ...parts.slice(1).map((p, i) => restSec(parts[i], p))] } })
  return null
}

function saved(again: boolean) {
  useRunStore.getState().load()
  syncNow()
  routesAgain()
  checkShoeAlerts()
  if (again) useNews.getState().check()
}

/** The id of the merged run, or null when a part changed or went away while the preview was open. */
export function saveMerge(d: Draft, run: Run, chosen: Pick<RunRow, 'type_id' | 'shoe_id'>): string | null {
  const rows = d.rows.map(r => getRunRow(r.id))
  if (rows.some(r => !r || r.merge || r.merged_into)) return null
  const now = rows as RunRow[]
  writeMerge(mergeRows(now, run, chosen, d.rests))
  moveReminders(now.map(r => r.id), now[0].id)
  saved(true)
  return now[0].id
}

export function undoMerge(id: string) {
  const row = getRunRow(id)
  if (!row?.merge) return
  const w = undoRows(row), shoes = useShoeStore.getState().shoes
  writeMerge({ ...w, shoe: shoes.some(s => s.id === w.shoe) ? w.shoe : null })   // the old shoe may be deleted
  readAgainLater([id, ...w.parts])
  saved(false)
}

/** What a part is called (null = "Run 1" again). */
export function setLabel(id: string, part: number, type: Segment['type'] | null) {
  const row = getRunRow(id)
  if (!row?.merge || !row.segments) return
  writeChange('runs', 'update', { id, segments: labelled(row.segments, part, type) })
  useRunStore.getState().load()
  syncNow()
}
