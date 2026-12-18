// Apple Health → routes of runs that have none yet: new runs, and once all the older ones. Never uploaded.
import { rowToRun } from '../db/merge'
import { loadRuns, routeState } from '../db/queries'
import { hk } from '../healthkit/native'
import { toRoute } from './route'
import { saveRoute } from './useRoute'

const DAY = 86_400_000
const LATE = 2 * DAY     // a Watch can deliver the route after the run, so "no route" is only believed later
const PROBE = 20         // Health never says that access was refused, it just returns nothing: then look at a few runs only
const MAX_ERRORS = 3     // locked phone: every run would fail

let reading = false
export async function readRoutes(stale: () => boolean) {
  const m = await hk()
  if (reading || !m || stale()) return
  reading = true
  try {
    const { done, any } = routeState()
    const todo = loadRuns().map(rowToRun).filter(r => r.source === 'apple_health' && r.healthkitUuid && !done.has(r.id))   // newest first
    let errors = 0
    /** null = the workout has no route; undefined = not known (not on this phone, error). */
    const read = async (uuid: string) => {
      try {
        const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [uuid.toUpperCase()] } })
        return w ? toRoute(await w.getWorkoutRoutes()) : undefined
      } catch (e) { errors++; console.warn('[routes] not read', e); return undefined }
    }

    // One route anywhere proves that access is on, so that an empty answer is real. Until then look at a few runs spread
    // over the whole history: the newest ones may all be treadmill runs.
    let found = any
    for (let i = 0; i < todo.length && !found && errors < MAX_ERRORS; i += Math.ceil(todo.length / PROBE)) {
      found = !!(await read(todo[i].healthkitUuid))
      if (stale()) return
    }
    if (!found) return

    for (const r of todo) {
      if (errors >= MAX_ERRORS) return   // the next start tries again
      const route = await read(r.healthkitUuid)
      if (stale()) return
      if (route) saveRoute(r.id, route)
      else if (route === null && Date.now() - Date.parse(r.startedAt ?? r.date) > LATE) saveRoute(r.id, null)
    }
  } finally { reading = false }
}
