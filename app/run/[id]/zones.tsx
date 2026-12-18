import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRunSource, useSourceStarts } from '../../../src/run/RunSource'
import { fmtMMSS } from '../../../src/utils/format'
import { Section } from '../../../src/components/ui'
import { font, palette, shape, zoneColor } from '../../../src/utils/tokens'
import { ZONE_NAMES, zoneRangeLabel, zoneTimes } from '../../../src/utils/zones'
import { HrRangeBarsChart } from '../../../src/components/Chart'

export default function ZonesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [trackW, setTrackW] = useState(0)
  const run = useRunSource().runs.find(r => r.id === id)  // RA-49: own or a trainee's
  const starts = useSourceStarts()  // the owner's zone starts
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

  const zones = zoneTimes(run.hrHist, starts)
  const total = zones ? zones.reduce((a, b) => a + b, 0) : 0

  return (
    <View style={s.screen}>
      {close}
      <ScrollView style={s.body} contentContainerStyle={{ paddingBottom: insets.bottom + 24, gap: 12 }}>
        {run.hrCurve && (
          <View style={s.chartCard}>
            <HrRangeBarsChart bars={run.hrCurve} timeSec={run.timeSec} plotH={150} />
          </View>
        )}

        <Section title="Zones" />
        {zones ? (
          <View style={s.zones}>
            {zones.map((sec, i) => {
              const pct = total > 0 ? Math.round((sec / total) * 100) : 0
              const pctStr = `${pct}%`
              // % goes after the bar; if it won't fit in the remaining track space, put it inside the bar
              const fillPx = (trackW * pct) / 100
              const estPctW = pctStr.length * 8 + 10   // 13 pt digits
              const pctAfter = trackW === 0 || (trackW - fillPx) >= estPctW
              return (
                <View key={i} style={s.zoneRow}>
                  <View style={s.zoneLabel}>
                    <Text style={s.zoneNum}>{i + 1}</Text>
                    <View style={s.zoneText}>
                      <Text style={s.zoneName} numberOfLines={1}>{ZONE_NAMES[i]}</Text>
                      <Text style={s.zoneRange} numberOfLines={1}>{zoneRangeLabel(i, starts)}</Text>
                    </View>
                  </View>
                  <View
                    style={s.barTrack}
                    onLayout={e => { if (!trackW) setTrackW(e.nativeEvent.layout.width) }}
                  >
                    {sec > 0 && (
                      <View style={[s.barFill, { width: `${pct}%`, backgroundColor: zoneColor(i) }]}>
                        {!pctAfter && <Text style={[s.pctIn, i === 4 && { color: palette.onRunning }]} numberOfLines={1}>{pctStr}</Text>}
                      </View>
                    )}
                    {(sec === 0 || pctAfter) && <Text style={s.pctOut} numberOfLines={1}>{pctStr}</Text>}
                  </View>
                  <Text style={s.zoneTime} numberOfLines={1}>{fmtMMSS(sec)}</Text>
                </View>
              )
            })}
          </View>
        ) : (
          <Text style={s.noData}>No zone data for this run</Text>
        )}
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  screen:   shape.screen,
  center:   { alignItems: 'center', justifyContent: 'center' },
  notFound: font.support,

  body: { flex: 1, paddingHorizontal: 16 },
  chartCard: { ...shape.card, padding: 0, overflow: 'hidden' },

  noData: font.support,

  // widths on a 375 pt phone: label 116 + time 72 + gaps 20 + card 32 leave 103 for the bar
  zones: { ...shape.card, gap: 10 },
  zoneRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zoneLabel: { width: 116, flexDirection: 'row', alignItems: 'center', gap: 8 },
  zoneNum: { ...font.bodyStrong, width: 14 },   // ink: the bar carries the zone colour (yellow is not readable as text)
  zoneText: { flexShrink: 1 },
  zoneName: { ...font.caption, color: palette.ink },
  zoneRange: font.caption,
  barTrack: { flex: 1, height: 28, backgroundColor: palette.fillSoft, borderRadius: 6, overflow: 'hidden', flexDirection: 'row', alignItems: 'center' },
  barFill: { height: 28, borderRadius: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 8 },
  pctIn:  { ...font.caption, color: palette.ink },
  pctOut: { ...font.caption, paddingLeft: 6 },
  zoneTime: { ...font.support, width: 72, textAlign: 'right', color: palette.ink },
})
