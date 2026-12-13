import { StyleSheet, Text, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import type { Run } from '../types'
import type { DistUnit } from '../utils/units'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { shownStep, stepName } from '../utils/step'
import { colors } from '../utils/tokens'
import { tableStyles as st } from './SplitsTable'

export const SEGMENT_DISPLAY: Record<string, { label: string; color: (typeColor: string) => string }> = {
  warmup:   { label: 'Warm-up',   color: () => colors.elevLine },
  cooldown: { label: 'Cool-down', color: () => colors.elevLine },
  rep:      { label: 'Work',      color: (tc) => tc },
  main:     { label: 'Work',      color: (tc) => tc },
  rest:     { label: 'Rest',      color: () => colors.textMuted },
}

// Renders just the segments table card. `showHr` adds the HR column (full screen only).
export function SegmentsTable({ run, typeColor, unit, limit, showHr, style }: {
  run: Run; typeColor: string; unit: DistUnit; limit?: number; showHr?: boolean; style?: StyleProp<ViewStyle>
}) {
  if (!run.segments) return null
  const segments = limit != null ? run.segments.slice(0, limit) : run.segments
  // TYPE column widens for long step names ("Recovery · 3′30″"); the other columns are flex 1
  // ponytail: width from character count, measure with onLayout if names still cut off
  const typeFlex = Math.max(1.4, ...segments.map(sg => (stepName(sg, unit).length ?? 0) / 7))
  return (
    <View style={[st.card, style]}>
      <View style={[st.row, st.headerRow]}>
        <Text style={[st.cell, st.hdr, { flex: typeFlex }]}>TYPE</Text>
        <Text style={[st.cell, st.hdr]}>DIST</Text>
        <Text style={[st.cell, st.hdr]}>PACE</Text>
        <Text style={[st.cell, st.hdr]}>TIME</Text>
        {showHr && <Text style={[st.cell, st.hdr]}>HR</Text>}
      </View>
      {segments.map((seg, i) => {
        const display = SEGMENT_DISPLAY[seg.type] ?? { label: seg.type, color: () => colors.textMuted }
        const dotColor = display.color(typeColor)
        const { km, sec } = shownStep(seg)  // a reached plan goal shows as planned, like Fitness
        const pace = km > 0 ? sec / km : 0
        return (
          <View key={i} style={[st.row, st.rowCenter, st.borderTop]}>
            <View style={[st.cell, { flex: typeFlex, flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
              <View style={[sg.dot, { backgroundColor: dotColor }]} />
              <Text style={[st.val, { color: dotColor }]} numberOfLines={1}>{stepName(seg, unit) || display.label}</Text>
            </View>
            <Text style={[st.cell, st.val]} numberOfLines={1}>{fmtDistance(km, unit)}</Text>
            <Text style={[st.cell, st.val]} numberOfLines={1}>{pace > 0 ? fmtPace(pace, unit) : '—'}</Text>
            <Text style={[st.cell, st.val]} numberOfLines={1}>{fmtMMSS(sec)}</Text>
            {showHr && <Text style={[st.cell, st.val]} numberOfLines={1}>{seg.avgHr ?? '—'}</Text>}
          </View>
        )
      })}
    </View>
  )
}

const sg = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
})
