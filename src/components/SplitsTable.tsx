import type { ReactNode } from 'react'
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native'
import type { Run } from '../types'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { font, palette, runText, shape } from '../utils/tokens'
import { splitsIn } from '../utils/units'

// Renders just the splits table card. Callers add the section label / screen title.
// Numbers and their headers are centred in their column (Bar, 2026-12-18).
// hideHr: a friend who doesn't share heart rate (RA-48).
// Widths on a 375 pt phone: the card is 319 pt inside its padding; "12:34/mi" and "01:02:45" at 15 pt take ~62 pt,
// so every column has at least 66; a larger text size shrinks the value (Cell) instead of wrapping it.
export function SplitsTable({ run, unit, limit, hideHr }: { run: Run; unit: 'km' | 'mi'; limit?: number; hideHr?: boolean }) {
  let prevKm = 0
  const all = splitsIn(run, unit)
  const splits = limit != null ? all.slice(0, limit) : all
  return (
    <View style={tableStyles.card}>
      <View style={tableStyles.row}>
        <Cell hdr style={c.idx}>#</Cell>
        <Cell hdr style={c.dist}>Distance</Cell>
        <Cell hdr style={c.pace}>Pace</Cell>
        <Cell hdr style={c.time}>Time</Cell>
        {!hideHr && <Cell hdr style={c.hr}>HR</Cell>}
      </View>
      {splits.map((split, i) => {
        const segKm = split.km - prevKm
        const pace = segKm > 0 ? split.timeSec / segKm : 0
        prevKm = split.km
        return (
          <View key={i} style={[tableStyles.row, tableStyles.borderTop]}>
            <Cell style={[c.idx, { color: palette.inkSecondary }]}>{i + 1}</Cell>
            <Cell style={[c.dist, { color: runText.distance }]}>{fmtDistance(segKm, unit)}</Cell>
            <Cell style={[c.pace, { color: runText.pace }]}>{pace > 0 ? fmtPace(pace, unit) : '—'}</Cell>
            <Cell style={[c.time, { color: runText.time }]}>{fmtMMSS(split.timeSec)}</Cell>
            {!hideHr && <Cell style={[c.hr, { color: runText.hr }]}>{split.avgHr ?? '—'}</Cell>}
          </View>
        )
      })}
    </View>
  )
}

/** One table cell: a single line that shrinks before it would wrap. Header = hdr. */
export function Cell({ hdr, style, children }: { hdr?: boolean; style?: StyleProp<TextStyle>; children: ReactNode }) {
  return <Text style={[tableStyles.cell, hdr ? tableStyles.hdr : tableStyles.val, style]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{children}</Text>
}

const c = StyleSheet.create({
  idx:  { width: 24 },
  dist: { flex: 1.1, textAlign: 'center' },
  pace: { flex: 1, textAlign: 'center' },
  time: { flex: 1, textAlign: 'center' },
  hr:   { flex: 0.6, textAlign: 'center' },
})

// shared by SplitsTable here and SegmentsTable
export const tableStyles = StyleSheet.create({
  card:      { ...shape.card, paddingVertical: 4, paddingHorizontal: 12 },
  row:       { flexDirection: 'row' },
  rowCenter: { alignItems: 'center' },
  borderTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separatorStrong },
  cell:      { paddingHorizontal: 2, paddingVertical: 10 },
  hdr:       { ...font.caption, fontWeight: '600' },
  val:       { ...font.support, color: palette.ink },
})
