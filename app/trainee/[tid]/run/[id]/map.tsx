// A trainee's route for their coach: the same live map as the own runs, with the times their phone sent.
import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { traineeTrack } from '../../../../../src/api/routes'
import { unpack, type Timed } from '../../../../../src/routes/timed'
import { MapScreen } from '../../../../../src/run/MapScreen'
import { TraineeRuns, useRunSource, useSourceRoute } from '../../../../../src/run/RunSource'
import { palette, runTypeColor } from '../../../../../src/utils/tokens'

export default function TraineeMap() {
  return <TraineeRuns><Inner /></TraineeRuns>
}

function Inner() {
  const { tid, id } = useLocalSearchParams<{ tid: string; id: string }>()
  const { runs, typeMap } = useRunSource()
  const { route } = useSourceRoute(id)
  const run = runs.find(r => r.id === id), type = run?.typeId ? typeMap[run.typeId] : null
  const [timed, setTimed] = useState<Timed | null>(null)
  useEffect(() => {
    let on = true
    traineeTrack(tid, id).then(res => { if (on && res) setTimed(unpack(res.data)) })
    return () => { on = false }
  }, [tid, id])
  return <MapScreen run={run} color={type ? runTypeColor(type.hue) : palette.inkQuaternary} title="Route" line={route} timed={timed} />
}
