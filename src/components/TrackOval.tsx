// The app's signature shape (spec §4): progress towards a target as a lap of a running track, clockwise from the top.
// What is left is hatched. `roll` changes only when a new run arrives (useArrivals): then the lap runs to its new value.
import { useEffect, useRef, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import { Path, Svg } from 'react-native-svg'
import { stadium } from '../utils/chart'
import { palette } from '../utils/tokens'
import { ROLL_MS } from './Rolling'

const Lap = Animated.createAnimatedComponent(Path)

export function TrackOval({ pct, width, height, stroke, roll = 0, children }: {
  pct: number; width: number; height: number; stroke: number; roll?: number; children?: ReactNode
}) {
  const share = Math.min(1, Math.max(0, pct / 100))
  const at = useSharedValue(share)
  const last = useRef(roll)
  useEffect(() => {
    const arrived = roll !== last.current
    last.current = roll
    // Reduce Motion: withTiming jumps to the end by itself
    at.value = arrived ? withTiming(share, { duration: ROLL_MS, easing: Easing.out(Easing.cubic) }) : share
  }, [share, roll, at])

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        <TrackLap width={width} height={height} stroke={stroke} at={at} />
      </Svg>
      {children && <View style={[StyleSheet.absoluteFill, s.inside, { paddingHorizontal: height * 0.3 }]}>{children}</View>}
    </View>
  )
}

/** The track and how much of it is done (`at`, 0–1), to draw inside an Svg. Also for the runner that loads (RA-74). */
export function TrackLap({ width, height, stroke, at }: { width: number; height: number; stroke: number; at: SharedValue<number> }) {
  const { d, length } = stadium(width, height, stroke)
  // a round cap would draw a dot at 0
  const lap = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - at.value), strokeOpacity: at.value > 0 ? 1 : 0 }), [length])
  return (
    <>
      <Path d={d} fill="none" stroke={palette.runningTint} strokeWidth={stroke} />
      <Path d={d} fill="none" stroke={palette.runningPale} strokeWidth={stroke} strokeDasharray={[1.5, 4.5]} />
      <Lap d={d} fill="none" stroke={palette.running} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={[length, length]} animatedProps={lap} />
    </>
  )
}

const s = StyleSheet.create({
  inside: { alignItems: 'center', justifyContent: 'center' },
})
