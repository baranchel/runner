// RA-23: the main target (Dashboard only, never a reached one) and a small row (Dashboard + Targets screen).
import { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useCoachStore } from '../store/useCoachStore'
import type { Standing } from '../targets/targets'
import { eyebrow, leftText, progressOf, setByText, titleOf } from '../targets/words'
import { font, palette, shape } from '../utils/tokens'
import type { DistUnit } from '../utils/units'
import { Icon } from './Icon'
import { MAX_SCALE, RollingNumber } from './Rolling'
import { TrackOval } from './TrackOval'

const OVAL_H = 124

const NONE: { id: string; name: string }[] = []
/** "From Dana" on a target a coach set (RA-54). */
const useFrom = (x: Standing) => setByText(x.target, useCoachStore(s => s.home?.coaches) ?? NONE)

export function TargetHero({ s: x, unit, roll, onPress }: { s: Standing; unit: DistUnit; roll: number; onPress: () => void }) {
  const [w, setW] = useState(0)
  const from = useFrom(x)
  const p = progressOf(x, unit)
  const total = x.target.kind !== 'run'   // "68 / 100 km" says it all; a one-run target needs its name
  const foot = [p.pct != null ? `${p.pct}%` : '', p.rest].filter(Boolean).join(' · ')
  const inside = (
    <>
      <RollingNumber text={p.big} roll={roll} style={total && p.pct != null ? font.number : font.stat} />
      {!!foot && <Text style={[font.caption, s.center]} maxFontSizeMultiplier={MAX_SCALE}>{foot}</Text>}
    </>
  )
  return (
    <TouchableOpacity style={s.hero} activeOpacity={0.85} onPress={onPress}>
      <View style={s.between}>
        <View style={s.title}>
          <Icon name="target" size={15} color={palette.running} weight="semibold" />
          <Text style={[font.caption, s.titleText]}>{[eyebrow(x), from].filter(Boolean).join(' · ')}</Text>
        </View>
        <Text style={font.caption}>{leftText(x)}</Text>
      </View>
      {!total && <Text style={font.section}>{titleOf(x, unit)}</Text>}
      {/* a timed distance has no share of the target, so no oval */}
      {p.pct == null ? inside : (
        <View style={s.oval} onLayout={e => setW(e.nativeEvent.layout.width)}>
          {w > 0 && <TrackOval pct={p.pct} width={w} height={OVAL_H} stroke={16} roll={roll}>{inside}</TrackOval>}
        </View>
      )}
    </TouchableOpacity>
  )
}

export function TargetRow({ s: x, unit }: { s: Standing; unit: DistUnit }) {
  const p = progressOf(x, unit), from = useFrom(x)
  return (
    <View style={s.row}>
      {p.pct != null && <TrackOval pct={p.pct} width={48} height={28} stroke={6} />}
      <View style={s.rowText}>
        <Text style={font.bodyStrong} numberOfLines={1}>{titleOf(x, unit)}</Text>
        <Text style={font.support}>{[from, p.big].filter(Boolean).join(' · ')}</Text>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  between:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  hero:      { ...shape.card, gap: 8 },
  title:     { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  titleText: { fontWeight: '600', flexShrink: 1 },
  oval:      { minHeight: OVAL_H, marginTop: 4 },
  center:    { textAlign: 'center' },
  row:       { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText:   { flex: 1 },
})
