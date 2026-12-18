// RA-23: the main target (Dashboard only, never a reached one) and a small row (Dashboard + Targets screen).
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { Standing } from '../targets/targets'
import { eyebrow, leftText, progressOf, titleOf } from '../targets/words'
import { font, palette, shape } from '../utils/tokens'
import type { DistUnit } from '../utils/units'
import { Icon } from './Icon'
import { ProgressBar } from './ProgressBar'

export function TargetHero({ s: x, unit, onPress }: { s: Standing; unit: DistUnit; onPress: () => void }) {
  const p = progressOf(x, unit)
  const total = x.target.kind !== 'run'   // "68 / 100 km" says it all; a one-run target needs its name
  const foot = [p.pct != null ? `${p.pct}%` : '', p.rest].filter(Boolean).join(' · ')
  return (
    <TouchableOpacity style={s.hero} activeOpacity={0.85} onPress={onPress}>
      <View style={s.between}>
        <View style={s.title}>
          <Icon name="target" size={15} color={palette.running} weight="semibold" />
          <Text style={[font.caption, s.titleText]}>{eyebrow(x)}</Text>
        </View>
        <Text style={font.caption}>{leftText(x)}</Text>
      </View>
      {!total && <Text style={font.section}>{titleOf(x, unit)}</Text>}
      <Text style={total ? font.hero : font.stat}>{p.big}</Text>
      {p.pct != null && <ProgressBar value={p.pct} goal={100} color={palette.running} height={8} track={palette.runningTint} />}
      {!!foot && <Text style={font.caption}>{foot}</Text>}
    </TouchableOpacity>
  )
}

export function TargetRow({ s: x, unit }: { s: Standing; unit: DistUnit }) {
  const p = progressOf(x, unit)
  return (
    <View style={{ gap: 6 }}>
      <View style={s.between}>
        <Text style={[font.bodyStrong, s.rowName]} numberOfLines={1}>{titleOf(x, unit)}</Text>
        <Text style={[font.support, x.now && { color: palette.runningStrong }]}>{x.now ? '✓ Reached' : p.big}</Text>
      </View>
      {p.pct != null && <ProgressBar value={p.pct} goal={100} color={palette.running} />}
    </View>
  )
}

const s = StyleSheet.create({
  between:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  hero:      { ...shape.card, gap: 8 },
  title:     { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  titleText: { fontWeight: '600', flexShrink: 1 },
  rowName:   { flexShrink: 1 },
})
