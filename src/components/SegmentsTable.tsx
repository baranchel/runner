import type { ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import type { Run, Segment } from '../types'
import type { DistUnit } from '../utils/units'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { shownStep, stepLines } from '../utils/step'
import { font, listDigits, palette, runColors, runText } from '../utils/tokens'
import { LABELS } from '../merge/merge'
import { Icon } from './Icon'
import { pick } from './RunPickerList'
import { Cell, tableStyles as st } from './SplitsTable'

// The dot carries the colour; the name is ink (a run type's colour is not readable as text).
export const SEGMENT_DISPLAY: Record<string, { label: string; color: (typeColor: string) => string }> = {
  warmup:   { label: 'Warm-up',   color: () => runColors.elevation },
  cooldown: { label: 'Cool-down', color: () => runColors.elevation },
  rep:      { label: 'Work',      color: (tc) => tc },
  main:     { label: 'Work',      color: (tc) => tc },
  rest:     { label: 'Rest',      color: () => palette.inkTertiary },
}

/** A step's name with its planned amount on a smaller grey line below, so the names end closer together (Bar, 2026-12-18). */
export function StepLabel({ seg, unit, small }: { seg: Segment; unit: DistUnit; small?: boolean }) {
  const { name, amount } = stepLines(seg, unit)
  return (
    <View style={{ flexShrink: 1 }}>
      <Text style={small ? sg.small : st.val} numberOfLines={1}>{name || (SEGMENT_DISPLAY[seg.type]?.label ?? seg.type)}</Text>
      {amount && <Text style={[font.caption, listDigits]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{amount}</Text>}
    </View>
  )
}

/** RA-66: what a whole run inside a merged one is called. */
export function askLabel(seg: Segment, onPick: (type: Segment['type'] | null) => void) {
  const names = [`Run ${seg.part}`, ...LABELS.map(l => l.name)]
  pick(`Run ${seg.part}`, names.map(n => (n === seg.label ? `✓ ${n}` : n)), i => onPick(i === 0 ? null : LABELS[i - 1].type))
}

export function PartName({ seg, children, onLabel }: { seg: Segment; children: ReactNode; onLabel?: (seg: Segment) => void }) {
  if (!seg.part || !onLabel) return <>{children}</>
  return (
    <TouchableOpacity style={sg.nameRow} hitSlop={10} onPress={() => onLabel(seg)} accessibilityRole="button" accessibilityLabel={`${seg.label}, change what this run is`}>
      {children}
      <Icon name="chevron.up.chevron.down" size={11} color={palette.runningStrong} />
    </TouchableOpacity>
  )
}

// Renders just the segments table card. `showHr` adds the HR column (friend's run).
// Widths on a 375 pt phone (319 pt inside the card): numbers are fixed at 70 / 68 / 68 (+ 38 for HR), enough for
// "21.10 km", "12:34/mi" and "01:02:45" at 15 pt; the name takes the rest (113, or 75 with HR, where it is smaller so
// "Recovery" stays whole); the planned amount is on its own line.
export function SegmentsTable({ run, typeColor, unit, limit, showHr, style, onLabel }: {
  run: Run; typeColor: string; unit: DistUnit; limit?: number; showHr?: boolean; style?: StyleProp<ViewStyle>
  onLabel?: (seg: Segment) => void   // RA-66: a tap on the name of a whole run
}) {
  if (!run.segments) return null
  const segments = limit != null ? run.segments.slice(0, limit) : run.segments
  return (
    <View style={[st.card, style]}>
      <View style={st.row}>
        <Cell hdr style={sg.name}>Type</Cell>
        <Cell hdr style={sg.dist}>Distance</Cell>
        <Cell hdr style={sg.pace}>Pace</Cell>
        <Cell hdr style={sg.time}>Time</Cell>
        {showHr && <Cell hdr style={sg.hr}>HR</Cell>}
      </View>
      {segments.map((seg, i) => {
        const display = SEGMENT_DISPLAY[seg.type] ?? { label: seg.type, color: () => palette.inkTertiary }
        const { km, sec } = shownStep(seg)  // a reached plan goal shows as planned, like Fitness
        const pace = km > 0 ? sec / km : 0
        return (
          <View key={i} style={[st.row, st.rowCenter, st.borderTop]}>
            <View style={[st.cell, sg.name, sg.nameRow]}>
              <PartName seg={seg} onLabel={onLabel}>
                <View style={[sg.dot, { backgroundColor: display.color(typeColor) }]} />
                <StepLabel seg={seg} unit={unit} small={showHr} />
              </PartName>
            </View>
            <Cell style={[sg.dist, { color: runText.distance }]}>{fmtDistance(km, unit)}</Cell>
            <Cell style={[sg.pace, { color: runText.pace }]}>{pace > 0 ? fmtPace(pace, unit) : '—'}</Cell>
            <Cell style={[sg.time, { color: runText.time }]}>{fmtMMSS(sec)}</Cell>
            {showHr && <Cell style={[sg.hr, { color: runText.hr }]}>{seg.avgHr ?? '—'}</Cell>}
          </View>
        )
      })}
    </View>
  )
}

const sg = StyleSheet.create({
  name:    { flex: 1 },
  small:   { ...font.caption, color: palette.ink },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dist:    { width: 70, textAlign: 'center' },
  pace:    { width: 68, textAlign: 'center' },
  time:    { width: 68, textAlign: 'center' },
  hr:      { width: 38, textAlign: 'center' },
  dot:     { width: 8, height: 8, borderRadius: 4 },
})
