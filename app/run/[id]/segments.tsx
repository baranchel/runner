import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View, TouchableOpacity } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunSource } from '../../../src/run/RunSource'
import { askLabel, PartName, SEGMENT_DISPLAY, StepLabel } from '../../../src/components/SegmentsTable'
import { setLabel } from '../../../src/merge/actions'
import { fmtDistance, fmtMMSS, fmtPace } from '../../../src/utils/format'
import { shownStep } from '../../../src/utils/step'
import { applyFilter, KIND_LABEL, kindsIn, NO_FILTER, totals, userEfforts, workOptions, type SegFilter } from '../../../src/utils/segFilter'
import { EFFORT_LABEL } from '../../../src/subtypes/subtypes'
import { font, palette, runText, runTypeColor, shape } from '../../../src/utils/tokens'

const ROW_H = 54
const HEADER_H = 38
const PINNED_MIN_W = 116  // fits "Recovery"; grows with a longer step name
// scrollable metric columns
// each plus 18 pt gap; longest values at 15 pt: "100.25 km" 75, "01:02:45" 62, "185 bpm" 62
const COL = { dist: 100, time: 88, pace: 108, hr: 112 }

export default function SegmentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { runs, typeMap, readOnly } = useRunSource()  // RA-49: own or a trainee's
  const run = runs.find(r => r.id === id)
  const units = useUnits()
  const [filter, setFilter] = useState<SegFilter>(NO_FILTER)  // RA-47: not saved, resets on open
  // xmark on the left of the sheet's bar; also on the not-found view so there is always a way out
  const close = (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
    </Stack.Toolbar>
  )

  if (!run || !run.segments) {
    return (
      <View style={[s.screen, s.center]}>
        {close}
        <Text style={s.notFound}>Segments not found</Text>
      </View>
    )
  }

  const type = run.typeId ? typeMap[run.typeId] : null
  const typeColor = type ? runTypeColor(type.hue) : palette.inkQuaternary
  const kinds = kindsIn(run.segments)
  const efforts = userEfforts(run.segments, run.subType)  // only what the user saved, never the app's guess
  const work = workOptions(run.segments, efforts, units.dist)
  const rows = applyFilter(run.segments, filter, efforts, units.dist)
  const filtered = filter !== NO_FILTER
  const tot = filtered
    ? totals(rows.map(r => r.seg))
    : { km: run.distanceKm, sec: run.timeSec, pace: run.timeSec / run.distanceKm, avgHr: run.avgHr }
  const toggle = (key: 'amount' | 'effort', v: string) => setFilter(f => ({ ...f, [key]: f[key] === v ? null : v }))

  return (
    <View style={s.screen}>
      {close}
      {kinds.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.pillBar} contentContainerStyle={s.pills}>
          <Pill label="All" on={!filtered} onPress={() => setFilter(NO_FILTER)} />
          {kinds.map(k => (
            <Pill key={k} label={KIND_LABEL[k]} on={filter.kind === k}
              onPress={() => setFilter(filter.kind === k ? NO_FILTER : { ...NO_FILTER, kind: k })} />
          ))}
        </ScrollView>
      )}
      {filter.kind === 'work' && (work.amounts.length > 0 || work.efforts.length > 0) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.pillBar} contentContainerStyle={s.pills}>
          {work.amounts.map(a => <Pill key={a} label={a} on={filter.amount === a} onPress={() => toggle('amount', a)} />)}
          {work.amounts.length > 0 && work.efforts.length > 0 && <View style={s.pillGap} />}
          {work.efforts.map(e => <Pill key={e} label={EFFORT_LABEL[e]} on={filter.effort === e} onPress={() => toggle('effort', e)} />)}
        </ScrollView>
      )}

      <ScrollView style={s.body} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={s.tableRow}>
          {/* pinned: index + name */}
          <View>
            <View style={{ height: HEADER_H }} />
            {rows.map(({ seg, n }, i) => {
              const display = SEGMENT_DISPLAY[seg.type] ?? { label: seg.type, color: () => palette.inkTertiary }
              const dotColor = display.color(typeColor)
              return (
                <View key={n} style={[s.pinRow, i > 0 && s.sep]}>
                  <Text style={s.idx}>{n}</Text>
                  <PartName seg={seg} onLabel={readOnly ? undefined : x => askLabel(x, t => setLabel(run.id, x.part!, t))}>
                    <View style={[s.dot, { backgroundColor: dotColor }]} />
                    <StepLabel seg={seg} unit={units.dist} />
                  </PartName>
                </View>
              )
            })}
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
              </View>
              {rows.map(({ seg, n }, i) => {
                const { km, sec } = shownStep(seg)  // a reached plan goal shows as planned, like Fitness
                const pace = km > 0 ? sec / km : 0
                return (
                  <View key={n} style={[s.metricRow, i > 0 && s.sep]}>
                    <Text style={[s.val, { width: COL.dist, color: runText.distance }]}>{fmtDistance(km, units.dist)}</Text>
                    <Text style={[s.val, { width: COL.time, color: runText.time }]}>{fmtMMSS(sec)}</Text>
                    <Text style={[s.val, { width: COL.pace, color: runText.pace }]}>{pace > 0 ? fmtPace(pace, units.dist) : '—'}</Text>
                    <Text style={[s.val, { width: COL.hr, color: runText.hr }]}>{seg.avgHr != null ? `${seg.avgHr} bpm` : '—'}</Text>
                  </View>
                )
              })}
              <View style={[s.metricRow, s.totalSep]}>
                <Text style={[s.val, s.totalVal, { width: COL.dist, color: runText.distance }]}>{fmtDistance(tot.km, units.dist)}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.time, color: runText.time }]}>{fmtMMSS(tot.sec)}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.pace, color: runText.pace }]}>{tot.pace > 0 ? fmtPace(tot.pace, units.dist) : '—'}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.hr, color: runText.hr }]}>{tot.avgHr != null ? `${tot.avgHr} bpm` : '—'}</Text>
              </View>
            </View>
          </ScrollView>
        </View>
      </ScrollView>
    </View>
  )
}

// RA-47 filter pill — same look as the RA-35 search chips (Tartan fill when on)
function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.pill, on && s.pillOn]} onPress={onPress} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8 }} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[s.pillText, on && s.pillTextOn]}>{label}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  pillBar:    { flexGrow: 0 },
  pills:      { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  pillGap:    { width: 8 },
  pill:       { borderRadius: 16, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: palette.fill },
  pillOn:     { backgroundColor: palette.runningStrong },
  pillText:   { ...font.caption, fontWeight: '600', color: palette.ink },
  pillTextOn: { color: palette.onRunning },

  screen: shape.screen,
  center: { alignItems: 'center', justifyContent: 'center' },
  notFound: font.support,

  body:      { flex: 1, paddingHorizontal: 16 },
  tableRow:  { ...shape.card, flexDirection: 'row', paddingVertical: 0, overflow: 'hidden' },
  scrollArea:{ flex: 1 },

  pinRow:    { minWidth: PINNED_MIN_W, height: ROW_H, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 10 },
  idx:       { ...font.support, width: 24 },
  dot:       { width: 8, height: 8, borderRadius: 4 },

  metricRow: { flexDirection: 'row', alignItems: 'center', height: ROW_H },
  hdr:       { ...font.caption, fontWeight: '600', paddingHorizontal: 9, textAlign: 'center' },
  val:       { ...font.support, color: palette.ink, paddingHorizontal: 9, textAlign: 'center' },

  sep:       { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separatorStrong },

  totalSep:   { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.inkQuaternary },
  totalLabel: { ...font.support, fontWeight: '600', color: palette.ink },
  totalVal:   { fontWeight: '600' },
})
