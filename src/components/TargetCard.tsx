// RA-23: the main target (lime, Dashboard only, never a reached one) and a small row (Dashboard + Targets screen).
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { Standing } from '../targets/targets'
import { eyebrow, leftText, progressOf, titleOf } from '../targets/words'
import { colors, fonts } from '../utils/tokens'
import type { DistUnit } from '../utils/units'
import { ProgressBar } from './ProgressBar'

export function TargetHero({ s: x, unit, onPress }: { s: Standing; unit: DistUnit; onPress: () => void }) {
  const p = progressOf(x, unit)
  const total = x.target.kind !== 'run'   // "68 / 100 km" says it all; a one-run target needs its name
  const foot = [p.pct != null ? `${p.pct}%` : '', p.rest].filter(Boolean).join(' · ')
  return (
    <TouchableOpacity style={s.hero} activeOpacity={0.85} onPress={onPress}>
      <View style={s.between}>
        <Text style={s.eyebrow}>{eyebrow(x)}</Text>
        <Text style={s.small}>{leftText(x)}</Text>
      </View>
      {!total && <Text style={s.name}>{titleOf(x, unit)}</Text>}
      <Text style={total ? s.big : s.mid}>{p.big}</Text>
      {p.pct != null && <ProgressBar value={p.pct} goal={100} color={colors.ink} height={8} track="rgba(28,28,30,0.14)" />}
      {!!foot && <Text style={s.small}>{foot}</Text>}
    </TouchableOpacity>
  )
}

export function TargetRow({ s: x, unit }: { s: Standing; unit: DistUnit }) {
  const p = progressOf(x, unit)
  return (
    <View style={{ gap: 6 }}>
      <View style={s.between}>
        <Text style={s.rowName} numberOfLines={1}>{titleOf(x, unit)}</Text>
        <Text style={[s.rowValue, x.now && { color: colors.lime }]}>{x.now ? '✓ Reached' : p.big}</Text>
      </View>
      {p.pct != null && <ProgressBar value={p.pct} goal={100} color={colors.accent} />}
    </View>
  )
}

const s = StyleSheet.create({
  between:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  hero:     { backgroundColor: colors.highlight, borderRadius: 22, padding: 18, gap: 8 },
  eyebrow:  { fontFamily: fonts.body, fontSize: 10, fontWeight: '600', color: colors.ink },
  name:     { fontFamily: fonts.body, fontSize: 19, fontWeight: '700', color: colors.ink },
  big:      { fontFamily: fonts.mono, fontSize: 26, fontWeight: '600', color: colors.ink },
  mid:      { fontFamily: fonts.mono, fontSize: 16, fontWeight: '600', color: colors.ink },
  small:    { fontFamily: fonts.body, fontSize: 11, fontWeight: '500', color: colors.ink },
  rowName:  { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  rowValue: { fontFamily: fonts.mono, fontSize: 12, color: colors.textSecondary },
})
