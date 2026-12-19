// Apple Health → routes of runs that have none yet: new runs, and once all the older ones. Sending them to friends and coaches: uploadRoutes.ts.
import { rowToRun } from '../db/merge'
import { loadRuns, routeState } from '../db/queries'
import { hk } from '../healthkit/native'
import { pausedIn, pauses } from '../healthkit/mapWorkout'
import { accurate, FINE, project, toRoute } from './route'
import type { Timed } from './timed'
import type { Fix } from './track'
import { saveRoute } from './useRoute'

const DAY = 86_400_000
const LATE = 2 * DAY     // a Watch can deliver the route after the run, so "no route" is only believed later
const PROBE = 20         // Health never says that access was refused, it just returns nothing: then look at a few runs only
const MAX_ERRORS = 3     // locked phone: every run would fail

type Health = NonNullable<Awaited<ReturnType<typeof hk>>>
const workout = async (m: Health, uuid: string) =>
  (await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [uuid.toUpperCase()] } }))[0]

/** null = the workout has no route; undefined = the workout is not on this phone. */
async function fetchRoute(m: Health, uuid: string) {
  const w = await workout(m, uuid)
  return w ? toRoute(await w.getWorkoutRoutes()) : undefined
}

/** One run for the live map: a sharper line, and the time at every point. Not stored; keep the saved line when there is none.
 *  null = this workout has no route here; undefined = not readable now (locked phone, no Health). */
export async function fineRoute(uuid: string): Promise<Timed | null | undefined> {
  try {
    const m = await hk()
    if (!m) return undefined
    const w = await workout(m, uuid)
    if (!w) return null
    const parts = await w.getWorkoutRoutes(), line = toRoute(parts, FINE)
    if (!line) return null
    const start = w.startDate.getTime(), end = w.endDate.getTime()
    const paused = pauses((w.events ?? []).map(e => ({ type: e.type, start: e.startDate, end: e.endDate })), end)
    const active = (t: number) => (t - start - pausedIn(paused, start, t)) / 1000   // the same active time as the import
    const fixes = accurate(parts).map((l, i, all): Fix => {
      const [x, y] = project(l.latitude, l.longitude), t = l.date.getTime()
      return { x, y, sec: active(t), gap: i > 0 && pausedIn(paused, all[i - 1].date.getTime(), t) > 0 }
    })
    return { line, fixes, sec: active(end) }
  } catch { return undefined }
}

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
        return await fetchRoute(m, uuid)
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
