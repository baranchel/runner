import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { initials } from '../friends/friends'
import { colors, fonts, palette } from '../utils/tokens'

/** Initials circle · name · small line; children sit on the right. */
export function PersonRow({ name, sub, children }: { name: string; sub?: string | null; children?: ReactNode }) {
  return (
    <View style={s.row}>
      <View style={s.avatar}><Text style={s.initials}>{initials(name)}</Text></View>
      <View style={s.text}>
        <Text style={s.name} numberOfLines={1}>{name}</Text>
        {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  )
}

const s = StyleSheet.create({
  row:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar:   { width: 34, height: 34, borderRadius: 17, backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: fonts.body, fontSize: 12, fontWeight: '700', color: palette.ink },
  text:     { flex: 1, gap: 2 },
  name:     { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  sub:      { fontFamily: fonts.body, fontSize: 11, color: colors.textDim },
})
