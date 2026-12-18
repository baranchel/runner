// The one moment of motion (spec §7): when a new run arrives, Home's big numbers roll to their new value.
import { useEffect, useState } from 'react'
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useRunStore } from '../store/useRunStore'
import { newRunArrived } from '../utils/arrival'

export const ROLL_MS = 900
export const MAX_SCALE = 1.6   // largest text growth inside the track oval, whose height is fixed

/** Goes up by one each time a new run arrives while the screen is open. */
export function useArrivals(): number {
  const runs = useRunStore(s => s.runs)
  const [seen, setSeen] = useState({ runs, n: 0 })
  if (seen.runs !== runs) setSeen({ runs, n: seen.n + (newRunArrived(seen.runs, runs) ? 1 : 0) })
  return seen.n
}

/** Plain text, except for the second after `roll` changed: then each digit rolls from its old value. */
export function RollingNumber({ text, roll, style }: { text: string; roll: number; style: StyleProp<TextStyle> }) {
  const { fontScale } = useWindowDimensions()
  const [now, setNow] = useState({ text, roll, from: null as string | null })
  if (now.text !== text || now.roll !== roll) setNow({ text, roll, from: roll !== now.roll && now.text !== text ? now.text : null })
  useEffect(() => {
    if (now.from == null) return
    const t = setTimeout(() => setNow(x => ({ ...x, from: null })), ROLL_MS + 100)
    return () => clearTimeout(t)
  }, [now.from, now.roll])

  // ponytail: a very long number can't shrink while it rolls, so it just changes
  if (now.from == null || text.length * Math.min(fontScale, MAX_SCALE) > 16) return <Text style={style} maxFontSizeMultiplier={MAX_SCALE} numberOfLines={1} adjustsFontSizeToFit>{text}</Text>
  const from = now.from
  return (
    <View style={s.row} accessible accessibilityLabel={text}>
      {[...text].map((c, i) => {
        const right = text.length - i   // matched from the right, so "9.8" → "12.3" keeps tenths on tenths
        const old = from[from.length - right]
        return c >= '0' && c <= '9'
          ? <Digit key={`${now.roll}-${right}`} from={old >= '0' && old <= '9' ? Number(old) : 0} to={Number(c)} style={style} />
          : <Text key={`${now.roll}-${right}`} style={style} maxFontSizeMultiplier={MAX_SCALE}>{c}</Text>
      })}
    </View>
  )
}

function Digit({ from, to, style }: { from: number; to: number; style: StyleProp<TextStyle> }) {
  const { fontScale } = useWindowDimensions()
  const line = Math.round((StyleSheet.flatten(style)?.fontSize ?? 17) * 1.2)
  const h = line * Math.min(fontScale, MAX_SCALE)   // lineHeight grows with the user's text size, so the window must too
  const at = useSharedValue(from)
  useEffect(() => { at.value = withTiming(to, { duration: ROLL_MS, easing: Easing.out(Easing.cubic) }) }, [to, at])
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: -at.value * h }] }), [h])
  return (
    <View style={{ height: h, overflow: 'hidden' }}>
      <Text style={[style, { lineHeight: line, opacity: 0 }]} maxFontSizeMultiplier={MAX_SCALE}>0</Text>
      <Animated.View style={[s.column, move]}>
        {Array.from({ length: 10 }, (_, d) => <Text key={d} style={[style, { lineHeight: line, height: h }]} maxFontSizeMultiplier={MAX_SCALE}>{d}</Text>)}
      </Animated.View>
    </View>
  )
}

const s = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center' },
  column: { position: 'absolute', top: 0, left: 0, right: 0 },
})
