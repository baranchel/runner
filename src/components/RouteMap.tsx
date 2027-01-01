// A run's route on a street map. Without the picture (offline, an older build) the line stays on a plain background.
import { useEffect, useMemo, useState } from 'react'
import { AppState, Image, StyleSheet, View } from 'react-native'
import { Circle, Path, Svg } from 'react-native-svg'
import { mapPicture, savedPicture } from '../routes/picture'
import { frame, type Pt } from '../routes/route'
import { palette } from '../utils/tokens'
import { Icon } from './Icon'

const SETTLE_MS = 250   // rows that only fly past while scrolling don't ask for a new map

/** `detail`: the big map on the run screen, with the full Apple Maps look and start / finish dots. */
export function RouteMap({ runId, route, color, width, height, radius = 10, line = 4, detail = false, top = 0, bottom = 0 }: {
  runId: string; route: Pt[] | null; color: string; width: number; height: number; radius?: number; line?: number; detail?: boolean; top?: number; bottom?: number
}) {
  const f = useMemo(() => route && frame(route, width, height, line * 3, top, bottom), [route, width, height, line, top, bottom])
  const name = `${runId}-${Math.round(width)}x${Math.round(height)}${top || bottom ? `-${Math.round(top)}-${Math.round(bottom)}` : ''}${detail ? '-full' : ''}`
  const saved = useMemo(() => (f ? savedPicture(name) : null), [f, name])
  const [made, setMade] = useState<{ name: string; uri: string } | null>(null)
  const uri = saved ?? (made?.name === name ? made.uri : null)
  const missing = !uri
  useEffect(() => {
    if (!f || !missing) return
    let on = true
    const ask = () => { mapPicture(name, f.rect, width, height, detail, () => on).then(uri => { if (on && uri) setMade({ name, uri }) }) }
    const wait = setTimeout(ask, SETTLE_MS)
    // no network at launch: ask again when the app comes back to the front (Home's rows stay mounted)
    const sub = AppState.addEventListener('change', s => { if (s === 'active') ask() })
    return () => { on = false; clearTimeout(wait); sub.remove() }
  }, [f, missing, name, width, height, detail])

  return (
    <View style={[s.tile, { width, height, borderRadius: radius }]}>
      {f ? (
        <>
          {uri && <Image source={{ uri }} style={StyleSheet.absoluteFill} />}
          <Svg width={width} height={height}>
            <Path d={f.d} fill="none" stroke={palette.card} strokeWidth={line * 1.8} strokeLinecap="round" strokeLinejoin="round" />
            <Path d={f.d} fill="none" stroke={color} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
            {detail && (  // the finish is smaller and on top: both show when a run ends where it began
              <>
                <Circle cx={f.ends[0][0]} cy={f.ends[0][1]} r={8.5} fill={palette.routeStart} stroke={palette.card} strokeWidth={2.5} />
                <Circle cx={f.ends[1][0]} cy={f.ends[1][1]} r={5} fill={palette.routeEnd} stroke={palette.card} strokeWidth={2.5} />
              </>
            )}
          </Svg>
        </>
      ) : <Icon name="figure.run" size={24} color={palette.inkTertiary} />}
    </View>
  )
}

const s = StyleSheet.create({
  tile: { overflow: 'hidden', backgroundColor: palette.fillSoft, alignItems: 'center', justifyContent: 'center' },
})
