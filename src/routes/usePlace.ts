// The place name of a run's route, looked up the first time the run is opened. Only on this phone, like the route.
import { useEffect, useMemo, useState } from 'react'
import { getEpoch, readPlace, writePlace } from '../db/queries'
import { lookUp } from './picture'
import { placeName, samples } from './place'
import type { Pt } from './route'

const running = new Map<string, Promise<string | null>>()   // the card and the live map ask for the same run

function find(runId: string, route: Pt[]): Promise<string | null> {
  const busy = running.get(runId)
  if (busy) return busy
  const epoch = getEpoch()
  const job = lookUp(samples(route)).then(marks => {
    if (!marks || getEpoch() !== epoch) return null   // logged out meanwhile: the route is gone too
    const name = placeName(marks)
    writePlace(runId, name)
    return name
  }).finally(() => running.delete(runId))
  running.set(runId, job)
  return job
}

/** '' = not known (yet). A failed lookup is not saved, so the next opening asks again. */
export function usePlace(runId: string, route: Pt[] | null): string {
  const [found, setFound] = useState<{ runId: string; name: string } | null>(null)
  const saved = useMemo(() => (route ? readPlace(runId) : null), [runId, route])
  useEffect(() => {
    if (!route || saved != null) return
    let on = true
    find(runId, route).then(name => { if (on && name != null) setFound({ runId, name }) })
    return () => { on = false }
  }, [runId, route, saved])
  return saved ?? (found?.runId === runId ? found.name : '')
}
