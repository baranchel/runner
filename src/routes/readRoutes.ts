// Apple Health → routes of runs that have none yet: new runs, and once all the older ones. Sending them to friends and coaches: uploadRoutes.ts.
import { healthIds, rowToRun } from '../db/merge'
import { getRunRow, loadRuns, routeState } from '../db/queries'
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

/** line null = no route; missing = one of several workouts has none (yet); undefined = one is not on this phone. */
async function fetchRoute(m: Health, uuids: string[]) {
  const parts = []
  let missing = false
  for (const u of uuids) {
    const w = await workout(m, u)
    if (!w) return undefined
    const mine = await w.getWorkoutRoutes()
    missing ||= mine.length === 0
    parts.push(...mine)
  }
  return { line: toRoute(parts), missing }
}

/** One run for the live map: a sharper line, and the time at every point. Not stored; keep the saved line when there is none.
 *  null = this workout has no route here; undefined = not readable now (locked phone, no Health). */
export async function fineRoute(uuids: string[]): Promise<Timed | null | undefined> {
  try {
    const m = await hk()
    if (!m) return undefined
    const all = [], fixes: Fix[] = []
    let before = 0   // active seconds of the workouts before this one (RA-66)
    for (const u of uuids) {
      const w = await workout(m, u)
      if (!w) return null
      const parts = await w.getWorkoutRoutes()
      const start = w.startDate.getTime(), end = w.endDate.getTime()
      const paused = pauses((w.events ?? []).map(e => ({ type: e.type, start: e.startDate, end: e.endDate })), end)
      const active = (t: number) => (t - start - pausedIn(paused, start, t)) / 1000   // the same active time as the import
      accurate(parts).forEach((l, i, list) => {
        const [x, y] = project(l.latitude, l.longitude), t = l.date.getTime()
        fixes.push({ x, y, sec: before + active(t), gap: i > 0 ? pausedIn(paused, list[i - 1].date.getTime(), t) > 0 : fixes.length > 0 })
      })
      all.push(...parts)
      before += active(end)
    }
    const line = toRoute(all, FINE)
    return line ? { line, fixes, sec: before } : null
  } catch { return undefined }
}

let reading = false, again = false
/** Called while it runs (a run was merged or undone): one more round afterwards. */
export async function readRoutes(stale: () => boolean) {
  if (reading) { again = true; return }
  reading = true
  try { do { again = false; await round(stale) } while (again && !stale()) } finally { reading = false }
}

async function round(stale: () => boolean) {
  const m = await hk()
  if (!m || stale()) return
  const { done, any } = routeState()
  const todo = loadRuns().map(rowToRun).filter(r => r.source === 'apple_health' && r.healthkitUuid && !done.has(r.id))   // newest first
  let errors = 0
  /** undefined = not known (not on this phone, error). */
  const read = async (uuids: string[]) => {
    try {
      return await fetchRoute(m, uuids)
    } catch (e) { errors++; console.warn('[routes] not read', e); return undefined }
  }

  // One route anywhere proves that access is on, so that an empty answer is real. Until then look at a few runs spread
  // over the whole history: the newest ones may all be treadmill runs.
  let found = any
  for (let i = 0; i < todo.length && !found && errors < MAX_ERRORS; i += Math.ceil(todo.length / PROBE)) {
    found = !!(await read(healthIds(todo[i])))?.line
    if (stale()) return
  }
  if (!found) return

  for (const r of todo) {
    if (errors >= MAX_ERRORS) return   // the next start tries again
    const got = await read(healthIds(r))
    if (stale()) return
    if (healthIds(rowToRun(getRunRow(r.id)!)).join() !== healthIds(r).join()) continue   // merged or undone meanwhile (RA-66)
    if (got && ((got.line && !got.missing) || Date.now() - Date.parse(r.startedAt ?? r.date) > LATE)) saveRoute(r.id, got.line)
  }
}
