import type { ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native'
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

/** The top of a person's page: big initials, name, username, and who they are to me. */
export function PersonTop({ name, username, role }: { name: string; username?: string; role: string }) {
  return (
    <View style={s.top}>
      <View style={[s.avatar, s.big]}><Text style={[s.initials, s.bigInitials]}>{initials(name)}</Text></View>
      <Text style={[font.number, s.center]} accessibilityRole="header">{name}</Text>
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

export const COACH_SEES = 'A coach sees all your runs: maps with the start and end and where you were at each moment, charts, splits, heart rate, notes, shoe. Never your Apple Health data. A coach can also set targets for you.'

const s = StyleSheet.create({
  row:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar:   { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center' },
  initials: { ...font.bodyStrong, fontSize: 15 },
  text:     { flex: 1, gap: 2 },
  top:      { alignItems: 'center', gap: 4, paddingVertical: 8 },
  big:      { width: 84, height: 84, borderRadius: 42, marginBottom: 6 },
  bigInitials: { fontSize: 30 },
  center:   { textAlign: 'center' },
  remove:   { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  removeText: { ...font.link, color: palette.danger },
})
