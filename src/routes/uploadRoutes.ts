// Sends the routes that a friend or coach may see, and nothing else. The server says what is missing, so nothing is
// remembered here and nothing goes through the outbox. It deletes them itself when nobody may see them any more.
import { routesMissing, saveRoutes, type RouteRow } from '../api/routes'
import { healthIds, rowToRun } from '../db/merge'
import { getEpoch, loadRuns, readRoute, routeState } from '../db/queries'
import { fineRoute } from './readRoutes'
import { capped, pack } from './timed'

const LINES = 20, TIMED = 5   // runs per call: times are bigger, and a call has 10 s
const MAX_ERRORS = 3          // Apple Health can't be read (locked phone): send the lines only

let busy = false, again = false
let noTimes = new Set<string>(), noTimesEpoch = -1   // sent without times: tried again at the next app start, not at every return to the app

/** Safe to call any time: after an import, and after a choice that may need routes.
 *  fresh = a coach was approved or told: what was sent without times before may be gone from the server. */
export async function uploadRoutes(fresh = false): Promise<void> {
  if (fresh) noTimes.clear()
  if (busy) { again = true; return }
  busy = true
  do {
    again = false
    try { await once() } catch (e) { console.warn('[routes] not sent', e) }
  } while (again)
  busy = false
}

async function once() {
  const epoch = getEpoch(), stale = () => getEpoch() !== epoch   // logged out meanwhile
  if (noTimesEpoch !== epoch) { noTimes = new Set(); noTimesEpoch = epoch }
  const res = await routesMissing()
  if (!res || stale()) return
  const { need } = res.data, timed = need === 'track'
  if (!timed) noTimes.clear()
  if (need === 'none') return
  const { done } = routeState(), uuids = new Map(loadRuns().map(rowToRun).map(r => [r.id, healthIds(r)]))
  // only runs this phone has looked up: for the others it can't say whether there is a route
  const todo = res.data.runs.filter(id => done.has(id) && uuids.has(id) && !(timed && noTimes.has(id)))
  const size = timed ? TIMED : LINES
  let errors = 0
  for (let i = 0; i < todo.length; i += size) {
    const rows: RouteRow[] = []
    for (const run of todo.slice(i, i + size)) {
      const line = readRoute(run), ids = uuids.get(run)
      if (!line) { rows.push({ run, line: null, track: null, full: true }); continue }
      const fine = timed && ids?.length && errors < MAX_ERRORS ? await fineRoute(ids) : null
      if (stale()) return
      if (fine === undefined) errors++   // not for a workout that is gone from Health: the others can still be read
      rows.push({ run, line: capped(line), track: fine ? pack(fine) : null, full: !!fine })
    }
    const now = await saveRoutes(rows)
    if (!now || stale()) return   // offline: the next start goes on
    if (timed) rows.forEach(r => { if (!r.full) noTimes.add(r.run) })
    if (now.data !== need) { if (now.data !== 'none') again = true; return }   // a friend or coach came or went
  }
}
