// RA-79: ten steps to slide over or tap, 1 at the bottom. `onHold`: while a finger is on it the page around must not scroll.
import { useRef } from 'react'
import { PanResponder, StyleSheet, Text, View } from 'react-native'
import Animated, { Keyframe } from 'react-native-reanimated'
import { EFFORT, effortText, stepAt } from '../run/feel'
import { effortColors, font, palette } from '../utils/tokens'

const H = 240
const STEPS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
// `entering` animations are skipped by iOS with Reduce Motion: the number is just there
const pop = new Keyframe({ 0: { transform: [{ scale: 0.75 }] }, 60: { transform: [{ scale: 1.08 }] }, 100: { transform: [{ scale: 1 }] } }).duration(260)

export function EffortSteps({ value, onChange, onHold }: { value: number | null; onChange: (v: number) => void; onHold: (on: boolean) => void }) {
  const touched = useRef(false)   // a saved value stands still when the sheet opens
  const now = useRef({ value, onChange, onHold })
  now.current = { value, onChange, onHold }   // the responder is made once; this keeps it on the current props
  const go = (v: number) => {
    if (v === now.current.value) return
    touched.current = true
    now.current.onChange(v)
  }
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => { now.current.onHold(true); go(stepAt(e.nativeEvent.locationY, H)) },
    onPanResponderMove: e => go(stepAt(e.nativeEvent.locationY, H)),
    onPanResponderRelease: () => now.current.onHold(false),
    onPanResponderTerminate: () => now.current.onHold(false),
  })).current

  return (
    <View
      style={s.row}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Effort"
      accessibilityValue={{ text: value ? effortText(value) : 'Not set' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => go(Math.max(1, Math.min(10, (value ?? 0) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
    >
      <View style={s.steps} {...pan.panHandlers}>
        {/* no touches on the steps themselves: locationY must be measured from the top of the whole control */}
        {STEPS.map(n => (
          <Animated.View key={n} pointerEvents="none" style={[s.step, {
            width: `${46 + (n - 1) * 6}%`,
            backgroundColor: value && n <= value ? effortColors[value - 1] : palette.fill,
            transitionProperty: 'backgroundColor', transitionDuration: 200,
          }]} />
        ))}
      </View>
      <View style={s.text}>
        {value ? (
          <>
            <Animated.Text key={value} entering={touched.current ? pop : undefined} maxFontSizeMultiplier={1.3} style={s.number}>{value}</Animated.Text>
            <Text style={font.section}>{EFFORT[value - 1][0]}</Text>
            <Text style={font.support}>{EFFORT[value - 1][1]}</Text>
          </>
        ) : <Text style={font.support}>Slide or tap a step</Text>}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center', gap: 20 },
  steps:  { width: 112, height: H, gap: 4 },
  step:   { flex: 1, borderRadius: 7 },
  text:   { flex: 1, gap: 4 },
  number: { ...font.hero, fontSize: 64, lineHeight: 72, alignSelf: 'flex-start' },
})
