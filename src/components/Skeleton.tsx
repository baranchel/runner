// RA-87: the shape of a page while it loads, instead of a spinner. The pages' own skeletons are built from these parts and
// live next to the card they copy. Spec docs/superpowers/specs/2027-01-01-ui-ux-design.md §1.
import { useEffect, useState, type ReactNode } from 'react'
import { StyleSheet, Text, View, type DimensionValue, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg'
import { palette } from '../utils/tokens'

const SHOW_AFTER = 300, SWEEP_MS = 1500, BAND = 180

/** True once this has been on screen for `ms`, so that quick loads show nothing. */
export function useLate(ms: number): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLate(true), ms)
    return () => clearTimeout(t)
  }, [ms])
  return late
}

/** One grey shape: a line as high as text in `text` (it grows with larger text), or a box `h` high. */
export function Bone({ text, w = '100%', h, r = 6, style }: { text?: TextStyle; w?: DimensionValue; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  if (!text) return <View style={[s.bone, { width: w, height: h, borderRadius: r }, style]} />
  return (
    <View style={[{ width: w }, style]}>
      <Text style={[text, s.unseen]} numberOfLines={1}> </Text>
      <View style={[s.bone, s.line, { borderRadius: r }]} />
    </View>
  )
}

/** Around the shapes of one page or card list. One band of light crosses all of them together. */
export function Skeleton({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const on = useLate(SHOW_AFTER), still = useReducedMotion()
  const [width, setWidth] = useState(0)
  const at = useSharedValue(0)
  useEffect(() => {
    if (!on || still) return
    at.value = withRepeat(withTiming(1, { duration: SWEEP_MS, easing: Easing.linear }), -1)
    return () => cancelAnimation(at)
  }, [on, still, at])
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: -BAND + at.value * (width + BAND) }] }), [width])
  return (
    <View style={[style, { opacity: on ? 1 : 0 }]} accessible accessibilityLabel="Loading" pointerEvents="none" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {children}
      {on && !still && width > 0 && (
        <View style={[StyleSheet.absoluteFill, s.cut]}>
          <Animated.View style={[s.band, moved]}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={palette.card} stopOpacity={0} />
                  <Stop offset="0.5" stopColor={palette.card} stopOpacity={0.7} />
                  <Stop offset="1" stopColor={palette.card} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#sweep)" />
            </Svg>
          </Animated.View>
        </View>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  bone:   { backgroundColor: palette.fill },
  line:   { position: 'absolute', top: '14%', bottom: '14%', left: 0, right: 0 },
  unseen: { color: 'transparent' },
  cut:    { overflow: 'hidden' },
  band:   { width: BAND, height: '100%' },
})
