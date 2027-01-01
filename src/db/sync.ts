// syncNow(): push the outbox, then pull what changed in the cloud. Safe to call any time, any number of times.
import { pullSince, pushOp } from '../api/sync'
import { applyPulled, deleteOp, getEpoch, getMeta, markOpFailed, pendingOps, setMeta, type Table } from './queries'

const TABLES: Table[] = ['profiles', 'shoes', 'run_types', 'runs', 'targets', 'races', 'my_races']  // shoes before types/runs, races before my_races: they point at them

const listeners = new Set<() => void>()
/** Called after a pull changed local data (stores reload). */
export function onPulled(cb: () => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

let running: Promise<void> | null = null
let again = false

/** Single-flight: a call during a sync makes it run once more afterwards instead of in parallel. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    try { do { again = false; await syncOnce() } while (again) } catch (e) { console.warn('[sync] failed', e) }
  })().finally(() => { running = null })
  return running
}

// epoch: clearAll() (logout) bumps it; a sync that started earlier must not write into the next user's data.
async function syncOnce() {
  const start = getEpoch()
  const refused = new Set<string>()
  for (const op of pendingOps()) {
    if (op.tbl === 'runs' && refused.has(op.row_id)) { deleteOp(op.seq); continue }   // meant for a merged run that there isn't
    const res = await pushOp(op.tbl, op.kind, op.row_id, JSON.parse(op.patch))
    if (getEpoch() !== start) return
    if (res === 'retry') return  // offline or temporary: keep this op and the rest for next time
    if (res === 'ok') deleteOp(op.seq)
    else if (op.tbl === 'runs' && 'merge' in JSON.parse(op.patch)) {   // RA-66: merged or undone on another phone meanwhile: take all runs as the cloud has them
      deleteOp(op.seq)
      setMeta('pulled:runs', '')
      refused.add(op.row_id)
    } else markOpFailed(op.seq)
  }

  let changed = false
  for (const tbl of TABLES) {
    const key = `pulled:${tbl}`
    const rows = await pullSince(tbl, getMeta(key))
    if (getEpoch() !== start) return
    if (!rows) return
    if (rows.length === 0) continue
    applyPulled(tbl, rows)
    setMeta(key, String(rows[rows.length - 1].updated_at))  // rows are ordered by updated_at
    changed = true
  }
  setMeta('synced', '1')  // RA-37: every table was pulled once this login → the phone has the whole history
  if (changed) listeners.forEach(cb => cb())
}
