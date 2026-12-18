import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunSource } from '../../../src/run/RunSource'
import { fmtDistance, fmtMMSS, fmtPace } from '../../../src/utils/format'
import { font, palette, runText, shape } from '../../../src/utils/tokens'
import { splitsIn } from '../../../src/utils/units'

const ROW_H = 54
const HEADER_H = 38
const PINNED_W = 52
// scrollable metric columns, each plus 18 pt gap. Longest values at 15 pt: "100.25 km" 75, "01:02:45" 62, "185 bpm" 62, "180 spm" 62
const COL = { dist: 100, time: 88, pace: 108, hr: 112, cad: 92, stride: 84 }

export default function SplitsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const run = useRunSource().runs.find(r => r.id === id)  // RA-49: own or a trainee's
  const units = useUnits()
  // xmark on the left of the sheet's bar; also on the not-found view so there is always a way out
  const close = (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
    </Stack.Toolbar>
  )

  if (!run) {
    return (
      <View style={[s.screen, s.center]}>
        {close}
        <Text style={s.notFound}>Run not found</Text>
      </View>
    )
  }

  // each split's own distance is the gap since the previous marker (not the cumulative km)
  let prevKm = 0
  const rows = splitsIn(run, units.dist).map((split) => {
    const segKm = split.km - prevKm
    const pace = segKm > 0 ? split.timeSec / segKm : 0
    prevKm = split.km
    return { split, segKm, pace }
  })

  return (
    <View style={s.screen}>
      {close}
      <ScrollView style={s.body} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={s.tableRow}>
          {/* pinned: split number */}
          <View>
            <View style={{ height: HEADER_H }} />
            {rows.map((_, i) => (
              <View key={i} style={[s.pinRow, i > 0 && s.sep]}>
                <Text style={s.idx}>{i + 1}</Text>
              </View>
            ))}
            <View style={[s.pinRow, s.totalSep]}>
              <Text style={s.totalLabel}>Total</Text>
            </View>
          </View>

          {/* scrollable: metrics */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.scrollArea}>
            <View>
              <View style={[s.metricRow, { height: HEADER_H }]}>
                <Text style={[s.hdr, { width: COL.dist }]}>Distance</Text>
                <Text style={[s.hdr, { width: COL.time }]}>Time</Text>
                <Text style={[s.hdr, { width: COL.pace }]}>Pace</Text>
                <Text style={[s.hdr, { width: COL.hr }]}>Heart rate</Text>
                <Text style={[s.hdr, { width: COL.cad }]}>Cadence</Text>
                <Text style={[s.hdr, { width: COL.stride }]}>Stride</Text>
              </View>
              {rows.map(({ split, segKm, pace }, i) => (
                <View key={i} style={[s.metricRow, i > 0 && s.sep]}>
                  <Text style={[s.val, { width: COL.dist, color: runText.distance }]}>{fmtDistance(segKm, units.dist)}</Text>
                  <Text style={[s.val, { width: COL.time, color: runText.time }]}>{fmtMMSS(split.timeSec)}</Text>
                  <Text style={[s.val, { width: COL.pace, color: runText.pace }]}>{pace > 0 ? fmtPace(pace, units.dist) : '—'}</Text>
                  <Text style={[s.val, { width: COL.hr, color: runText.hr }]}>{split.avgHr != null ? `${split.avgHr} bpm` : '—'}</Text>
                  <Text style={[s.val, { width: COL.cad }]}>{split.cadence != null ? `${split.cadence} spm` : '—'}</Text>
                  <Text style={[s.val, { width: COL.stride }]}>{split.strideM != null ? `${split.strideM.toFixed(2)} m` : '—'}</Text>
                </View>
              ))}
              <View style={[s.metricRow, s.totalSep]}>
                <Text style={[s.val, s.totalVal, { width: COL.dist, color: runText.distance }]}>{fmtDistance(run.distanceKm, units.dist)}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.time, color: runText.time }]}>{fmtMMSS(run.timeSec)}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.pace, color: runText.pace }]}>{fmtPace(run.timeSec / run.distanceKm, units.dist)}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.hr, color: runText.hr }]}>{run.avgHr != null ? `${run.avgHr} bpm` : '—'}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.cad }]}>{run.cadence != null ? `${Math.round(run.cadence)} spm` : '—'}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.stride }]}>{run.strideM != null ? `${run.strideM.toFixed(2)} m` : '—'}</Text>
              </View>
            </View>
          </ScrollView>
        </View>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  screen: shape.screen,
  center: { alignItems: 'center', justifyContent: 'center' },
  notFound: font.support,

  body:      { flex: 1, paddingHorizontal: 16 },
  tableRow:  { ...shape.card, flexDirection: 'row', paddingVertical: 0, overflow: 'hidden' },
  scrollArea:{ flex: 1 },

  pinRow:    { width: PINNED_W, height: ROW_H, flexDirection: 'row', alignItems: 'center' },
  idx:       { ...font.support, width: 30 },

  metricRow: { flexDirection: 'row', alignItems: 'center', height: ROW_H },
  hdr:       { ...font.caption, fontWeight: '600', paddingHorizontal: 9, textAlign: 'center' },
  val:       { ...font.support, color: palette.ink, paddingHorizontal: 9, textAlign: 'center' },

  sep:       { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separatorStrong },

  totalSep:   { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.inkQuaternary },
  totalLabel: { ...font.support, fontWeight: '600', color: palette.ink },
  totalVal:   { fontWeight: '600' },
})
