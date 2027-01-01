// RA-74: nobody knows how long it takes. The runner from behind on a track that never ends, so it never looks almost done.
// Look: docs/superpowers/specs/ra-74-mockups/endless-unknown-progress.html, A (Bar, 2026-12-24).
import { StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedProps, useDerivedValue, useReducedMotion, type DerivedValue } from 'react-native-reanimated'
import { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg'
import { backRunner, TRACK, trackBars, type Back } from '../utils/runner'
import { font, palette, shape } from '../utils/tokens'
import { useSteps } from './RunnerLap'
import { useLate } from './Skeleton'

const Line = Animated.createAnimatedComponent(Path), Head = Animated.createAnimatedComponent(Circle), Oval = Animated.createAnimatedComponent(Ellipse)
const { w, h, horizon, mid, far, near } = TRACK
const LANES = [-1, -1 / 3, 1 / 3, 1].map(x => `M${mid + x * far} ${horizon}L${mid + x * near} ${h}`).join('')
const GROUND = `M${mid - far} ${horizon}H${mid + far}L${mid + near} ${h}H${mid - near}Z`

function Runner() {
  const step = useSteps(!useReducedMotion())
  const now = useDerivedValue(() => backRunner(step.value))
  const bars = useAnimatedProps(() => ({ d: trackBars(step.value / 6) }))
  const legs = useAnimatedProps(() => ({ d: now.value.legs }))
  const arms = useAnimatedProps(() => ({ d: now.value.arms }))
  const body = useAnimatedProps(() => ({ d: now.value.body }))
  const head = useAnimatedProps(() => ({ cy: now.value.headY }))
  const shadow = useAnimatedProps(() => ({ rx: now.value.shadow }))
  return (
    <Svg width={w} height={h} accessibilityElementsHidden>
      <Defs>
        <LinearGradient id="far" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={palette.page} stopOpacity={1} />
          <Stop offset="1" stopColor={palette.page} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={GROUND} fill={palette.running} />
      <Line animatedProps={bars} fill={palette.runningStrong} fillOpacity={0.45} />
      <Path d={LANES} stroke={palette.card} strokeWidth={2.5} />
      <Rect y={horizon - 1} width={w} height={34} fill="url(#far)" />
      <Oval animatedProps={shadow} cx={mid} cy={135} ry={4} fill={palette.ink} fillOpacity={0.25} />
      <Line animatedProps={legs} fill="none" stroke={palette.ink} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
      <Sole now={now} i={0} />
      <Sole now={now} i={1} />
      <Line animatedProps={arms} fill="none" stroke={palette.ink} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
      <Line animatedProps={body} fill={palette.ink} stroke={palette.ink} strokeWidth={4} strokeLinejoin="round" />
      <Head animatedProps={head} cx={mid} r={8.5} fill={palette.ink} />
    </Svg>
  )
}

function Sole({ now, i }: { now: DerivedValue<Back>; i: 0 | 1 }) {
  const props = useAnimatedProps(() => { const x = now.value.soles[i]; return { cx: x.x, cy: x.y, opacity: x.show } }, [i])
  return <Oval animatedProps={props} rx={4.2} ry={5} fill={palette.card} stroke={palette.ink} strokeWidth={2} />
}

const LABEL = 'Getting your runs'
/** A page of its own, after half a second: after login, and while the import doesn't know the number of runs yet. */
export function GettingRuns() {
  if (!useLate(500)) return <View style={shape.screen} />
  return (
    <View style={[shape.screen, s.page]} accessible accessibilityLabel={LABEL}>
      <Runner />
      <Text style={font.support}>{LABEL}</Text>
    </View>
  )
}

const s = StyleSheet.create({
  page: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
})
