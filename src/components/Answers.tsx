// A question with two answers: two equal buttons side by side, the quiet one left, the main one right (Bar, 2027-01-01).
import { useEffect, type ReactNode } from 'react'
import { AccessibilityInfo, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Animated, { Easing, FadeIn, Keyframe } from 'react-native-reanimated'
import { buttons, font, palette, shape } from '../utils/tokens'
import { Icon, type IconName } from './Icon'
import { MyFace } from './MeButton'
import { Face } from './Person'

const LOOKS = {
  main:  { backgroundColor: palette.runningStrong, color: palette.onRunning },
  quiet: { backgroundColor: palette.fill, color: palette.ink },
  tint:  { backgroundColor: palette.runningTint, color: palette.runningDeep },
  card:  { backgroundColor: palette.card, color: palette.ink },   // on the grey page
} as const

export const Answers = ({ children }: { children: ReactNode }) => <View style={s.pair}>{children}</View>

/** `selected`: a choice that stays (true / false); leave it out for an answer. */
export function Big({ label, icon, look, selected, disabled, hint, onPress }: {
  label: string; icon?: IconName; look: keyof typeof LOOKS; selected?: boolean; disabled?: boolean; hint?: string; onPress: () => void
}) {
  const { color, backgroundColor } = LOOKS[look]
  return (
    <TouchableOpacity style={[s.big, { backgroundColor }, disabled && { opacity: 0.5 }]} activeOpacity={0.75} disabled={disabled} onPress={onPress}
      accessibilityRole="button" accessibilityState={{ selected, disabled }} accessibilityHint={hint}>
      {icon && <Icon name={icon} size={16} color={color} weight="semibold" />}
      <Text style={[font.bodyStrong, s.label, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>{label}</Text>
    </TouchableOpacity>
  )
}

/** In the place of an answer that can still be taken back. No onUndo = it is on its way. */
export function Undo({ text, onUndo }: { text: string; onUndo?: () => void }) {
  useEffect(() => { AccessibilityInfo.announceForAccessibility(`${text}. You can undo it for a few seconds.`) }, [])
  return (
    <Animated.View style={s.undo} entering={FadeIn.duration(200)}>
      <Text style={[font.support, { flex: 1 }]}>{text}</Text>
      {onUndo && <TouchableOpacity style={buttons.link} hitSlop={12} onPress={onUndo} accessibilityRole="button"><Text style={buttons.linkText}>Undo</Text></TouchableOpacity>}
    </Animated.View>
  )
}

const slide = (from: number) => new Keyframe({
  0:   { transform: [{ translateX: from }] },
  65:  { transform: [{ translateX: -from * 0.08 }], easing: Easing.out(Easing.cubic) },
  100: { transform: [{ translateX: 0 }] },
}).duration(550).delay(300)   // the page before it slides away first

/** A request I accepted: my photo and theirs come together. */
export function Together({ name, photo, title, sub, onPress }: { name: string; photo: string | null | undefined; title: string; sub: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.together} activeOpacity={0.7} onPress={onPress} accessibilityRole="button" accessibilityHint="Opens their page">
      <View style={s.faces}>
        <Animated.View entering={slide(-44)} style={s.face}><MyFace size={48} /></Animated.View>
        <Animated.View entering={slide(44)} style={[s.face, s.over]}><Face name={name} photo={photo} size={48} /></Animated.View>
      </View>
      <Text style={[font.bodyStrong, s.center]}>{title}</Text>
      <Text style={[font.caption, s.center]}>{sub}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  pair:     { flexDirection: 'row', gap: 10 },
  big:      { flex: 1, minHeight: 46, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label:    { flexShrink: 1 },
  undo:     { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 },
  together: { ...shape.card, alignItems: 'center', gap: 2 },
  faces:    { flexDirection: 'row', marginBottom: 6 },
  face:     { borderRadius: 27, borderWidth: 3, borderColor: palette.card },
  over:     { marginLeft: -14 },
  center:   { textAlign: 'center' },
})
