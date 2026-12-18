import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { initials } from '../friends/friends'
import { font, palette } from '../utils/tokens'

/** Initials circle · name · small line; children sit on the right. */
export function PersonRow({ name, sub, children }: { name: string; sub?: string | null; children?: ReactNode }) {
  return (
    <View style={s.row}>
      <View style={s.avatar}><Text style={s.initials}>{initials(name)}</Text></View>
      <View style={s.text}>
        <Text style={font.bodyStrong} numberOfLines={1}>{name}</Text>
        {sub ? <Text style={font.caption} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  )
}

const s = StyleSheet.create({
  row:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar:   { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center' },
  initials: { ...font.bodyStrong, fontSize: 15 },
  text:     { flex: 1, gap: 2 },
})
