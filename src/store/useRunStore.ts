import { create } from 'zustand'
import { diffEdits, rowToRun, type RunRow } from '../db/merge'
import { getRunRow, loadRuns, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { validRpe, type Feel } from '../run/feel'
import { checkShoeAlerts } from '../shoes/alerts'
import { defaultFill } from '../shoes/shoes'
import { subProblem } from '../subtypes/subtypes'
import type { Run, RunEdits, SubType } from '../types'
import { keepList } from '../utils/keep'
import { useRunTypeStore } from './useRunTypeStore'
import { activeShoes, useShoeStore } from './useShoeStore'

type State = {
  runs: Run[]  // newest first, edits already applied
  load: () => void
  reset: () => void
  editRun: (id: string, patch: RunEdits) => void
  /** RA-39: set the type of one or many runs; also answers the Dashboard "needs a type" card. Never renames. */
  setType: (ids: string[], typeId: string | null) => void
  /** RA-8: set the shoe of one or many runs (null clears). Can raise a shoe alert. */
  setShoe: (ids: string[], shoeId: string | null) => void
  /** RA-42: save a run's sub-type (NONE = "None"; null = back to detected). Refuses an invalid one. */
  setSubType: (id: string, sub: SubType | null) => void
  /** RA-79 / RA-80: effort and note, only the fields given (null clears). Refuses an effort outside 1–10. */
  setFeel: (id: string, patch: Feel) => void
}

// one Run per stored row (rows stay the same object until they are written to)
const made = new WeakMap<RunRow, Run>()
const toRun = (r: RunRow): Run => {
  let run = made.get(r)
  if (!run) made.set(r, (run = rowToRun(r)))
  return run
}

export const useRunStore = create<State>((set, get) => ({
  runs: [],
  // unchanged runs keep their object, so only what changed is drawn again
  load: () => set(s => ({ runs: keepList(s.runs, loadRuns().map(toRun)) })),
  reset: () => set({ runs: [] }),

  editRun: (id, patch) => {
    const row = getRunRow(id)
    if (!row) return
    const edits = diffEdits(rowToRun({ ...row, edits: {} }), row.edits, patch)
    writeChange('runs', 'update', { id, edits })
    get().load()
    syncNow()
  },

  // ponytail: one outbox op + one HTTP update per run (like the first import); bulk RPC only if it proves slow
  setType: (ids, typeId) => {
    // RA-8: a run without a shoe takes the type's default shoe (never replaces an existing one)
    const def = typeId ? useRunTypeStore.getState().typeMap[typeId]?.defaultShoeId : null
    const active = new Set(activeShoes(useShoeStore.getState().shoes).map(s => s.id))
    for (const id of ids) {
      const row = getRunRow(id)  // SQLite, not memory: an existing shoe must never be replaced
      const current = row?.shoe_id ?? null
      const shoe = defaultFill(current, def, active)
      // RA-42: a new type makes the old sub-type meaningless → back to detected
      const clearSub = row != null && row.type_id !== typeId && row.sub_type != null
      writeChange('runs', 'update', { id, type_id: typeId, needs_type: false, ...(clearSub ? { sub_type: null } : {}) })
      // own op: if the shoe's push ever fails, the type change still reaches the cloud
      if (shoe !== current) writeChange('runs', 'update', { id, shoe_id: shoe })
    }
    get().load()
    syncNow()
    checkShoeAlerts()
  },

  setShoe: (ids, shoeId) => {
    for (const id of ids) writeChange('runs', 'update', { id, shoe_id: shoeId })
    get().load()
    syncNow()
    checkShoeAlerts()
  },

  setSubType: (id, sub) => {
    if (sub && subProblem(sub)) return
    writeChange('runs', 'update', { id, sub_type: sub })
    get().load()
    syncNow()
  },
  setFeel: (id, patch) => {
    if (Object.keys(patch).length === 0 || (patch.rpe !== undefined && !validRpe(patch.rpe))) return
    writeChange('runs', 'update', { id, ...patch })
    get().load()
    syncNow()
  },
}))
