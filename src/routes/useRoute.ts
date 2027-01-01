// Routes as the screens read them: from SQLite when first shown, again when the import finds one.
import { create } from 'zustand'
import { getEpoch, readRoute, routeEpoch, writeRoute } from '../db/queries'
import type { Pt } from './route'

const useSaved = create<{ at: Record<string, number> }>(() => ({ at: {} }))   // run id → changes when its route is saved
const stamp = () => `${getEpoch()}:${routeEpoch()}`
let cache = new Map<string, Pt[] | null>(), cacheStamp = stamp()

/** The run's route, or null (no GPS, not read yet, another user's run). */
export function useRoute(runId: string): Pt[] | null {
  useSaved(s => s.at[runId])
  if (cacheStamp !== stamp()) { cache = new Map(); cacheStamp = stamp() }   // logged out, or a run was merged or undone
  let pts = cache.get(runId)
  if (pts === undefined) cache.set(runId, (pts = readRoute(runId)))
  return pts
}

/** pts null = Apple Health has no route for this run. */
export function saveRoute(runId: string, pts: Pt[] | null) {
  writeRoute(runId, pts)
  cache.delete(runId)
  if (pts) useSaved.setState(s => ({ at: { ...s.at, [runId]: Date.now() } }))
}
