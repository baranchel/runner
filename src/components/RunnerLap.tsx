// RA-74: known progress. The runner does one lap of the track; done = a full lap with a check. Spec 2027-01-01-ui-ux-design §2.
import { useCallback, useEffect, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedProps, useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue, withTiming, type FrameInfo, type SharedValue } from 'react-native-reanimated'
import { Circle, G, Path, Svg } from 'react-native-svg'
import { lapSpot, PACE, sideRunner } from '../utils/runner'
import { palette } from '../utils/tokens'
import { Icon } from './Icon'
import { TrackLap } from './TrackOval'

const Line = Animated.createAnimatedComponent(Path), Head = Animated.createAnimatedComponent(Circle)

/** How far the runner's legs are. Counts on the drawing thread, so it goes on while the app works. */
export function useSteps(running: boolean): SharedValue<number> {
  const step = useSharedValue(1.2)   // a good moment of the stride for the still picture
  const clock = useFrameCallback(useCallback((f: FrameInfo) => { 'worklet'; step.value += Math.min(50, f.timeSincePreviousFrame ?? 0) / 1000 * PACE }, [step]), false)
  useEffect(() => { clock.setActive(running) }, [running, clock])
  return step
}

const GLIDE = 400
/** `done` 0–1 never goes back. `finished` = the work is over: a check instead of `children`. The runner needs room above the track (`size`) and a little
 *  at both ends, which is drawn over whatever is beside the lap. */
export function RunnerLap({ done, width, stroke, size, label, finished = false, children }: {
  done: number; width: number; stroke: number; size: number; label: string; finished?: boolean; children?: ReactNode
}) {
  const height = Math.round(width / 2), still = useReducedMotion()
  const at = useSharedValue(0), step = useSteps(!still && !finished)
  useEffect(() => {
    const to = finished ? 1 : Math.min(1, Math.max(0, done))
    at.value = withTiming(Math.max(at.value, to), { duration: GLIDE, easing: Easing.out(Easing.quad) })
  }, [done, finished, at])
  const figure = useDerivedValue(() => sideRunner(lapSpot(at.value, width, height, stroke), step.value, size), [width, height, stroke, size])
  const line = useAnimatedProps(() => ({ d: figure.value.d }))
  const head = useAnimatedProps(() => ({ cx: figure.value.x, cy: figure.value.y }))
  const k = size / 30
  return (
    <View style={{ width, height: height + size, paddingTop: size }} accessible accessibilityRole="progressbar" accessibilityLabel={finished ? `${label}, done` : label}
      accessibilityValue={{ min: 0, max: 100, now: finished ? 100 : Math.round(done * 100) }}>
      <View style={{ width, height }}>
        {(finished || children) && <View style={[StyleSheet.absoluteFill, s.inside]}>
          {finished ? <Icon name="checkmark" size={height * 0.28} color={palette.success} weight="bold" /> : children}
        </View>}
      </View>
      <Svg width={width + size} height={height + size} style={[s.over, { left: -size / 2 }]}>
        <G x={size / 2} y={size}>
          <TrackLap width={width} height={height} stroke={stroke} at={at} />
          {!still && !finished && <>
            <Line animatedProps={line} fill="none" stroke={palette.card} strokeWidth={6.5 * k} strokeLinecap="round" strokeLinejoin="round" />
            <Head animatedProps={head} r={4.2 * k} fill={palette.card} />
            <Line animatedProps={line} fill="none" stroke={palette.ink} strokeWidth={3 * k} strokeLinecap="round" strokeLinejoin="round" />
            <Head animatedProps={head} r={2.6 * k} fill={palette.ink} />
          </>}
        </G>
      </Svg>
    </View>
  )
}

const s = StyleSheet.create({
  inside: { alignItems: 'center', justifyContent: 'center' },
  over:   { position: 'absolute', top: 0 },
})
