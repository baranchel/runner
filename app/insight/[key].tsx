// Insights detail (RA-29): one metric over Month / 3 months / Year / All, read live from Apple Health.
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Redirect, Stack, useLocalSearchParams } from 'expo-router'
import { TrendChart } from '../../src/components/Chart'
import { Segmented } from '../../src/components/Segmented'
import { Bone, Skeleton } from '../../src/components/Skeleton'
import { Group, Row } from '../../src/components/ui'
import { readMetric } from '../../src/healthkit/insights'
import { METRICS } from '../../src/insights/metrics'
import {
  bucketFor, cardText, EVENT_LABEL, fmtNum, hasData, PERIODS, periodStart, shownData, stats,
  type MetricData, type Period,
} from '../../src/insights/summary'
import { useInsightsStore } from '../../src/store/useInsightsStore'
import { useUnits } from '../../src/store/useProfileStore'
import { fmtDate, fmtHMM } from '../../src/utils/format'
import { isoDate } from '../../src/utils/profile'
import { font, groupColors, shape } from '../../src/utils/tokens'

export default function InsightDetail() {
  const { key } = useLocalSearchParams<{ key: string }>()
  const metric0 = METRICS.find(m => m.key === key)
  const cached = useInsightsStore(s => s.data[key])
  const [period, setPeriod] = useState<Period>('3m')
  const [d, setD] = useState<MetricData | null>(null)
  const units = useUnits()
  const { weekStart } = units

  useEffect(() => {
    if (!metric0) return
    let live = true
    setD(null)
    readMetric(metric0, periodStart(period, new Date(), weekStart), bucketFor(period), weekStart).then(r => { if (live) setD(r) })
    return () => { live = false }
  }, [metric0, period, weekStart])

  if (!metric0) return <Redirect href="/health" />
  const { m: metric, d: dShown } = shownData(metric0, d ?? { points: [] }, units)   // weight / walk + run distance in the user's unit
  const color = groupColors[metric.group]
  const head = hasData(cached) ? cardText(metric, shownData(metric0, cached, units).d, new Date(), weekStart) : null
  const hours = metric.kind === 'sleep' || metric.kind === 'workouts'   // points are hours → show h:mm
  const format = (v: number) => (hours ? fmtHMM(v * 3600) : fmtNum(v, metric.decimals))
  const st = d && metric.kind !== 'events' ? stats(dShown.points) : null
  const typeTotals = metric.kind === 'workouts' && d?.weeks
    ? Object.entries(d.weeks.reduce<Record<string, number>>((acc, w) => {
        for (const [t, s] of Object.entries(w.byType)) acc[t] = (acc[t] ?? 0) + s
        return acc
      }, {})).sort((a, b) => b[1] - a[1])
    : []

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      {/* iOS 26 goes back on a swipe anywhere, which would take the drag on the chart; a swipe from the edge still works */}
      <Stack.Screen options={{ title: metric.label, fullScreenGestureEnabled: false }} />

      {head && (
        <View style={{ gap: 4 }}>
          <Text style={font.number}>{head.value}{head.unit ? <Text style={font.support}> {head.unit}</Text> : null}</Text>
          {!!head.meta && <Text style={font.caption}>{head.meta}</Text>}
        </View>
      )}

      <View>
        <Segmented options={PERIODS} value={period} onChange={setPeriod} />
      </View>

      {!d ? (
        (
        <Skeleton style={s.bones}>
          <View style={s.chartBox}><Bone h={190} r={10} /></View>
          {metric.kind !== 'events' && (
            <View style={s.stats}>{[0, 1, 2].map(i => <View key={i} style={s.stat}><Bone text={font.caption} w={30} /><Bone text={font.stat} w={56} /></View>)}</View>
          )}
        </Skeleton>
      )
      ) : metric.kind === 'events' ? (
        d.events?.length ? (
          <Group>
            {[...d.events].reverse().map((e, i) => (
              <Row key={i} label={EVENT_LABEL[e.type]}
                value={`${fmtDate(isoDate(e.start))}, ${String(e.start.getHours()).padStart(2, '0')}:${String(e.start.getMinutes()).padStart(2, '0')}`} />
            ))}
          </Group>
        ) : <Text style={s.none}>No notifications in this period.</Text>
      ) : d.points.length === 0 ? (
        <Text style={s.none}>No data in this period.</Text>
      ) : (
        <View style={s.chartBox}>
          <TrendChart points={dShown.points} kind={metric.kind === 'line' ? 'line' : 'bars'} color={color} format={format} bucket={metric.kind === 'workouts' && bucketFor(period) === 'day' ? 'week' : bucketFor(period)} />
        </View>
      )}

      {st && (
        <View style={s.stats}>
          {([['Min', st.min], ['Avg', st.avg], ['Max', st.max]] as const).map(([l, v]) => (
            <View key={l} style={s.stat}>
              <Text style={font.caption}>{l}</Text>
              <Text style={font.stat}>{format(v)}</Text>
            </View>
          ))}
        </View>
      )}

      {typeTotals.length > 0 && (
        <Group>
          {typeTotals.map(([t, sec]) => <Row key={t} label={t} value={fmtHMM(sec)} />)}
        </Group>
      )}

      <Text style={s.explain}>{metric.explain}</Text>
      <Text style={font.caption}>From Apple Health. Read-only.</Text>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   shape.screen,
  content:  { ...shape.content, paddingTop: 12 },
  bones:    { gap: 12 },
  chartBox: { ...shape.card, paddingHorizontal: 10, paddingTop: 12, paddingBottom: 8 },
  none:     { ...font.support, textAlign: 'center', marginVertical: 40 },
  stats:    { flexDirection: 'row', gap: 12 },
  stat:     { ...shape.card, flex: 1, paddingHorizontal: 12, paddingVertical: 10 },
  explain:  { ...shape.card, ...font.support },
})
