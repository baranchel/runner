// One hour after a run loaded: a reminder to classify and rate it, if that is still open. What it says: notify.ts.
import { guessType } from '../autotype/guess'
import { getEpoch, getMeta, setMeta } from '../db/queries'
import { unitsNow, useProfileStore } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import { useRunTypeStore } from '../store/useRunTypeStore'
import { remind } from './native'
import { reminderOf, routeOf, type Route } from './notify'

const WAITING = 'reminders'   // sync_state: { id, at }[], at = when to remind; the same for runs that loaded together
const HOUR = 3_600_000, DAY = 24 * HOUR
type Waiting = { id: string; at: number }
const waiting = (): Waiting[] => JSON.parse(getMeta(WAITING) || '[]')

/** New runs, just loaded. Loading the run store afterwards plans the message. */
export function remindLater(ids: string[]) {
  const at = Date.now() + HOUR
  if (ids.length) setMeta(WAITING, JSON.stringify([...waiting(), ...ids.map(id => ({ id, at }))]))
}

let last = Promise.resolve()   // one after the other: an older plan must not overwrite a newer one

/** RA-66: what was waiting for a part is now asked for the merged run, once. */
export function moveReminders(parts: string[], main: string) {
  const list = waiting(), mine = list.filter(x => parts.includes(x.id))
  if (!mine.length) return
  const next = [...list.filter(x => !parts.includes(x.id)), { id: main, at: Math.max(...mine.map(x => x.at)) }]
  setMeta(WAITING, JSON.stringify(next))
  for (const at of new Set(mine.map(x => x.at))) if (!next.some(x => x.at === at)) last = last.then(() => remind(`remind${at}`, at, null)).catch(() => {})   // planned for a part only
}

/** Called whenever a run or a setting changed: the message always asks for what is still missing. */
export function planReminders() {
  last = last.then(plan).catch(e => console.warn('[notify] reminder not planned', e))
}

async function plan() {
  const list = waiting(), epoch = getEpoch(), old = Date.now() - DAY
  if (!list.length) return
  if (list.some(x => x.at < old)) setMeta(WAITING, JSON.stringify(list.filter(x => x.at >= old)))
  for (const at of new Set(list.map(x => x.at))) {
    if (getEpoch() !== epoch) return   // logged out meanwhile
    const { runs } = useRunStore.getState(), mine = runs.filter(r => list.some(x => x.at === at && x.id === r.id))
    const open = mine.filter(r => r.needsType), guess = open.length === 1 ? guessType(open[0], runs, useRunTypeStore.getState().types) : null
    await remind(`remind${at}`, at, at < old ? null : reminderOf(mine, guess && guess.type, useProfileStore.getState().profile?.notify, unitsNow().dist))
  }
}

/** The button "Confirm type: Long". Saves what the New run card's Confirm saves; a run that got its type meanwhile keeps it. Returns the page to open. */
export function confirmType(data: unknown): Route {
  const x = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const { runs, setType, setSubType } = useRunStore.getState(), types = useRunTypeStore.getState().types
  const run = runs.find(r => r.id === x.run), type = types.find(t => t.id === x.type)
  if (!run || !type) return routeOf(null)
  if (run.needsType) {
    const guess = guessType(run, runs, types)
    setType([run.id], type.id)
    if (guess?.typeId === type.id && guess.blocks) setSubType(run.id, guess.blocks)
  }
  return run.rpe == null ? `/run/${run.id}/feel` : `/run/${run.id}`
}
