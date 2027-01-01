// A run's route on a street map. Without the picture (offline, an older build) the line stays on a plain background.
import { useEffect, useMemo, useState } from 'react'
import { AppState, Image, StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { Circle, Path, Svg } from 'react-native-svg'
import { mapPicture, savedPicture } from '../routes/picture'
import { frame, type Pt } from '../routes/route'
import { DOT_MS, DRAW_MS, PAGE_IN } from '../utils/motion'
import { palette } from '../utils/tokens'
import { Icon } from './Icon'

const SETTLE_MS = 250   // rows that only fly past while scrolling don't ask for a new map

/** `detail`: the big map on the run screen, with the full Apple Maps look and start / finish dots.
 *  `draw` (with detail): the line draws itself the first time this run's map shows while the app is open (RA-78). */
export function RouteMap({ runId, route, color, width, height, radius = 10, line = 4, detail = false, draw = false, top = 0, bottom = 0 }: {
  runId: string; route: Pt[] | null; color: string; width: number; height: number; radius?: number; line?: number; detail?: boolean; draw?: boolean; top?: number; bottom?: number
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
          {draw ? <DrawnRoute key={runId} runId={runId} d={f.d} length={f.length} ends={f.ends} color={color} width={width} height={height} line={line} /> : <Svg width={width} height={height}>
            <Path d={f.d} fill="none" stroke={palette.card} strokeWidth={line * 1.8} strokeLinecap="round" strokeLinejoin="round" />
            <Path d={f.d} fill="none" stroke={color} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
            {detail && (  // the finish is smaller and on top: both show when a run ends where it began
              <>
                <Circle cx={f.ends[0][0]} cy={f.ends[0][1]} {...START} />
                <Circle cx={f.ends[1][0]} cy={f.ends[1][1]} {...END} />
              </>
            )}
          </Svg>}
        </>
      ) : <Icon name="figure.run" size={24} color={palette.inkTertiary} />}
    </View>
  )
}

const START = { r: 8.5, fill: palette.routeStart, stroke: palette.card, strokeWidth: 2.5 } as const
const END = { r: 5, fill: palette.routeEnd, stroke: palette.card, strokeWidth: 2.5 } as const
const Line = Animated.createAnimatedComponent(Path), Dot = Animated.createAnimatedComponent(Circle)
const drawn = new Set<string>()   // the runs whose route has drawn itself since the app was opened

function DrawnRoute({ runId, d, length, ends, color, width, height, line }: {
  runId: string; d: string; length: number; ends: [Pt, Pt]; color: string; width: number; height: number; line: number
}) {
  const still = useReducedMotion()
  const [play] = useState(() => !still && !drawn.has(runId))
  const at = useSharedValue(play ? 0 : 1), dot = useSharedValue(play ? 0 : 1)
  useEffect(() => {
    drawn.add(runId)
    if (!play) return
    at.value = withDelay(PAGE_IN, withTiming(1, { duration: DRAW_MS, easing: Easing.inOut(Easing.cubic) }))
    dot.value = withDelay(PAGE_IN + DRAW_MS, withTiming(1, { duration: DOT_MS, easing: Easing.out(Easing.back(2.5)) }))
  }, [play, runId, at, dot])
  const long = length + line   // a little more than the line, so that no gap is left at its end
  const path = useAnimatedProps(() => ({ strokeDashoffset: long * (1 - at.value) }), [long])
  const end = useAnimatedProps(() => ({ r: END.r * dot.value, opacity: dot.value > 0 ? 1 : 0 }))
  const dash = [long, long]
  return (
    <Svg width={width} height={height}>
      <Line d={d} fill="none" stroke={palette.card} strokeWidth={line * 1.8} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} animatedProps={path} />
      <Line d={d} fill="none" stroke={color} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} animatedProps={path} />
      <Circle cx={ends[0][0]} cy={ends[0][1]} {...START} />
      <Dot cx={ends[1][0]} cy={ends[1][1]} {...END} animatedProps={end} />
    </Svg>
  )
}

const s = StyleSheet.create({
  tile: { overflow: 'hidden', backgroundColor: palette.fillSoft, alignItems: 'center', justifyContent: 'center' },
})
