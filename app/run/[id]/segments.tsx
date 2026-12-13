import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View, TouchableOpacity } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { SEGMENT_DISPLAY } from '../../../src/components/SegmentsTable'
import { fmtDistance, fmtMMSS, fmtPace } from '../../../src/utils/format'
import { shownStep, stepName } from '../../../src/utils/step'
import { applyFilter, KIND_LABEL, kindsIn, NO_FILTER, totals, userEfforts, workOptions, type SegFilter } from '../../../src/utils/segFilter'
import { EFFORT_LABEL } from '../../../src/subtypes/subtypes'
import { buttons, colors, fonts, runTypeColor } from '../../../src/utils/tokens'

const ROW_H = 54
const HEADER_H = 38
const PINNED_MIN_W = 128  // the name column grows to the longest step name ("Recovery · 3′30″")
// scrollable metric columns
const COL = { dist: 92, time: 80, pace: 108, hr: 112 }

export default function SegmentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const typeMap = useTypeMap()
  const units = useUnits()
  const [filter, setFilter] = useState<SegFilter>(NO_FILTER)  // RA-47: not saved, resets on open

  if (!run || !run.segments) {
    return (
      <View style={[s.screen, s.center]}>
        <Text style={s.notFound}>Segments not found</Text>
      </View>
    )
  }

  const type = run.typeId ? typeMap[run.typeId] : null
  const typeColor = type ? runTypeColor(type.hue) : colors.textGhost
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
      {/* header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.closeBtn} activeOpacity={0.7}>
          <Text style={s.closeIcon}>✕</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Segments</Text>
      </View>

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
              const display = SEGMENT_DISPLAY[seg.type] ?? { label: seg.type, color: () => colors.textMuted }
              const dotColor = display.color(typeColor)
              return (
                <View key={n} style={[s.pinRow, i > 0 && s.sep]}>
                  <Text style={s.idx}>{n}</Text>
                  <View style={[s.dot, { backgroundColor: dotColor }]} />
                  <Text style={[s.name, { color: dotColor }]} numberOfLines={1}>{stepName(seg, units.dist) || display.label}</Text>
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
                <Text style={[s.hdr, { width: COL.hr }]}>Heart Rate</Text>
              </View>
              {rows.map(({ seg, n }, i) => {
                const { km, sec } = shownStep(seg)  // a reached plan goal shows as planned, like Fitness
                const pace = km > 0 ? sec / km : 0
                return (
                  <View key={n} style={[s.metricRow, i > 0 && s.sep]}>
                    <Text style={[s.val, { width: COL.dist, color: colors.iconGold }]}>{fmtDistance(km, units.dist)}</Text>
                    <Text style={[s.val, { width: COL.time, color: colors.iconTeal }]}>{fmtMMSS(sec)}</Text>
                    <Text style={[s.val, { width: COL.pace, color: colors.iconOrange }]}>{pace > 0 ? fmtPace(pace, units.dist) : '—'}</Text>
                    <Text style={[s.val, { width: COL.hr, color: colors.hrLine }]}>{seg.avgHr != null ? `${seg.avgHr} bpm` : '—'}</Text>
                  </View>
                )
              })}
              <View style={[s.metricRow, s.totalSep]}>
                <Text style={[s.val, s.totalVal, { width: COL.dist, color: colors.iconGold }]}>{fmtDistance(tot.km, units.dist)}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.time, color: colors.iconTeal }]}>{fmtMMSS(tot.sec)}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.pace, color: colors.iconOrange }]}>{tot.pace > 0 ? fmtPace(tot.pace, units.dist) : '—'}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.hr, color: colors.hrLine }]}>{tot.avgHr != null ? `${tot.avgHr} bpm` : '—'}</Text>
              </View>
            </View>
          </ScrollView>
        </View>
      </ScrollView>
    </View>
  )
}

// RA-47 filter pill — same look as the RA-35 search chips (lime outline when on)
function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.pill, on && s.pillOn]} onPress={onPress} activeOpacity={0.7}>
      <Text style={[s.pillText, on && s.pillTextOn]}>{label}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  pillBar:    { flexGrow: 0, marginBottom: 10 },
  pills:      { gap: 8, paddingHorizontal: 18 },
  pillGap:    { width: 8 },
  pill:       { borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: 'transparent' },
  pillOn:     buttons.outline,
  pillText:   { fontFamily: fonts.body, fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  pillTextOn: { color: colors.lime },

  screen: { flex: 1, backgroundColor: colors.bgApp },
  center: { alignItems: 'center', justifyContent: 'center' },
  notFound: { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  closeBtn: {
    position: 'absolute',
    left: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon:   { fontFamily: fonts.body, fontSize: 16, color: colors.textPrimary },
  headerTitle: { fontFamily: fonts.body, fontSize: 18, fontWeight: '800', color: colors.textPrimary },

  body:      { flex: 1, paddingHorizontal: 18 },
  tableRow:  { flexDirection: 'row' },
  scrollArea:{ flex: 1 },

  pinRow:    { minWidth: PINNED_MIN_W, height: ROW_H, flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 10 },
  idx:       { fontFamily: fonts.mono, fontSize: 14, color: colors.textMuted, width: 22 },
  dot:       { width: 8, height: 8, borderRadius: 4 },
  name:      { fontFamily: fonts.body, fontSize: 13 },

  metricRow: { flexDirection: 'row', alignItems: 'center', height: ROW_H },
  hdr:       { fontFamily: fonts.body, fontSize: 12, color: colors.textDim, paddingRight: 18 },
  val:       { fontFamily: fonts.mono, fontSize: 14, color: colors.textPrimary, paddingRight: 18 },

  sep:       { borderTopWidth: 1, borderTopColor: colors.borderSubtle },

  totalSep:   { borderTopWidth: 1, borderTopColor: colors.borderStrong },
  totalLabel: { fontFamily: fonts.body, fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  totalVal:   { fontWeight: '700', color: colors.textPrimary },
})
