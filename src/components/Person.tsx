import { useRef, useState, type ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native'
import { useHeaderHeight } from 'expo-router/react-navigation'
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated'
import { initials } from '../friends/friends'
import { buttons, font, palette } from '../utils/tokens'

/** Initials circle · name · small line; children sit on the right. */
export function PersonRow({ name, sub, style, children }: { name: string; sub?: ReactNode; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <View style={[s.row, style]}>
      <View style={s.avatar}><Text style={s.initials}>{initials(name)}</Text></View>
      <View style={s.text}>
        <Text style={font.bodyStrong} numberOfLines={1}>{name}</Text>
        {sub ? <Text style={font.caption} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  )
}

/** How far a page is scrolled (0 = top) and where its big name ends. */
export interface Scrolled { y: SharedValue<number>; nameEnd: SharedValue<number> }

/** For a page with PersonTop: give `onScroll` to its Reanimated list and `scrolled` to PersonTop. `under` = the big name
 *  is under the bar, so the bar shows it. The list needs contentInsetAdjustmentBehavior="automatic" and a see-through bar. */
export function usePersonScroll() {
  const now = useHeaderHeight(), tallest = useRef(0)
  tallest.current = Math.max(tallest.current, now)   // iOS 27 may make the bar smaller while scrolling
  const bar = tallest.current                        // the list rests at minus this
  const y = useSharedValue(0), nameEnd = useSharedValue(Number.MAX_SAFE_INTEGER)   // until it is measured, the name is never under
  const [under, setUnder] = useState(false)
  const onScroll = useAnimatedScrollHandler(e => { y.value = e.contentOffset.y + bar }, [bar])
  useAnimatedReaction(() => y.value > nameEnd.value, (now, was) => { if (now !== (was ?? false)) runOnJS(setUnder)(now) })
  return { onScroll, scrolled: { y, nameEnd } as Scrolled, under }
}

const BIG = 84
/** The top of a person's page and of More: big initials, name, username, and who they are to me. Scrolling up shrinks the circle:
 *  its lower edge goes with the page, so the circle seems to stay below the bar and get smaller. */
export function PersonTop({ name, username, role, scrolled }: { name: string; username?: string; role?: string; scrolled: Scrolled }) {
  const { y, nameEnd } = scrolled
  const still = useReducedMotion()
  const circle = useAnimatedStyle(() => (still ? {} : {
    opacity: interpolate(y.value, [BIG * 0.6, BIG], [1, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(y.value, [0, BIG], [1, 0.1], Extrapolation.CLAMP) }],
  }), [still])
  const fade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [nameEnd.value - 30, nameEnd.value], [1, 0], Extrapolation.CLAMP) }))
  return (
    <View style={s.top}>
      <Animated.View style={[s.avatar, s.big, circle]}><Text style={[s.initials, s.bigInitials]}>{initials(name)}</Text></Animated.View>
      <Animated.Text style={[font.number, s.center, fade]} accessibilityRole="header"
        onLayout={e => { nameEnd.value = e.nativeEvent.layout.y + e.nativeEvent.layout.height }}>{name || 'Your profile'}</Animated.Text>
      {!!username && <Text style={font.support}>@{username}</Text>}
      {!!role && <Text style={[font.support, s.center]}>{role}</Text>}
    </View>
  )
}

/** Ends a friendship or coaching; at the end of a person's page. */
export const RemoveButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={s.remove} accessibilityRole="button"><Text style={s.removeText}>{label}</Text></TouchableOpacity>
)

export function Small({ label, onPress, main }: { label: string; onPress: () => void; main?: boolean }) {
  return (
    <TouchableOpacity style={main ? buttons.primary : buttons.link} onPress={onPress} activeOpacity={0.8} hitSlop={8} accessibilityRole="button">
      <Text style={main ? buttons.primaryText : buttons.linkText}>{label}</Text>
    </TouchableOpacity>
  )
}

export const COACH_SEES = 'A coach sees all your runs: maps with the start and end and where you were at each moment, charts, splits, heart rate, how hard it felt, notes, shoe. Never your Apple Health data. A coach can also set targets for you.'

const s = StyleSheet.create({
  row:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar:   { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center' },
  initials: { ...font.bodyStrong, fontSize: 15 },
  text:     { flex: 1, gap: 2 },
  top:      { alignItems: 'center', gap: 4, paddingVertical: 8 },
  big:      { width: BIG, height: BIG, borderRadius: BIG / 2, marginBottom: 6, transformOrigin: 'bottom' },
  bigInitials: { fontSize: 30 },
  center:   { textAlign: 'center' },
  remove:   { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  removeText: { ...font.link, color: palette.danger },
})
