// A friend's route, when they share it: the plain line only, there are no times to show.
import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { friendRun } from '../../../../src/api/friends'
import type { FriendRun } from '../../../../src/friends/friends'
import { asLine } from '../../../../src/routes/timed'
import { Gone } from '../../../../src/run/RunSource'
import { MapScreen } from '../../../../src/run/MapScreen'
import { palette, runTypeColor } from '../../../../src/utils/tokens'

export default function FriendMap() {
  const { owner, id } = useLocalSearchParams<{ owner: string; id: string }>()
  const [run, setRun] = useState<FriendRun | null | 'failed'>()   // undefined = loading; loaded again, so a map that isn't shared any more doesn't open
  useEffect(() => {
    let on = true
    friendRun(owner, id).then(res => { if (on) setRun(res ? res.data : 'failed') })
    return () => { on = false }
  }, [owner, id])
  const line = run && run !== 'failed' ? asLine(run.route) : null
  if (run !== undefined && !line) return <Gone text={run === 'failed' ? "Couldn't load the map. Check your connection and try again." : "This map isn't available any more."} />
  const hue = run && run !== 'failed' ? run.typeHue : null
  return <MapScreen simple color={hue != null ? runTypeColor(hue) : palette.running} title="Route" line={line} timed={null} />
}
