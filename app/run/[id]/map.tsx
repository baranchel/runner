// The live map of one of the user's own runs.
import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { healthIds } from '../../../src/db/merge'
import { fineRoute } from '../../../src/routes/readRoutes'
import type { Timed } from '../../../src/routes/timed'
import { usePlace } from '../../../src/routes/usePlace'
import { useRoute } from '../../../src/routes/useRoute'
import { MapScreen } from '../../../src/run/MapScreen'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { palette, runTypeColor } from '../../../src/utils/tokens'

export default function RunMap() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const type = useTypeMap()[run?.typeId ?? '']
  const line = useRoute(id)
  const place = usePlace(id, line)
  // The saved line is simplified for small pictures and has no times: read the whole route again.
  const [timed, setTimed] = useState<Timed | null>(null)
  const uuids = run ? healthIds(run).join() : ''   // text, so the effect runs only when they change
  useEffect(() => {
    if (!uuids) return
    let on = true
    fineRoute(uuids.split(',')).then(r => { if (on && r) setTimed(r) })
    return () => { on = false }
  }, [uuids])
  return <MapScreen run={run} color={type ? runTypeColor(type.hue) : palette.inkQuaternary} title={place || 'Route'} line={line} timed={timed} />
}
