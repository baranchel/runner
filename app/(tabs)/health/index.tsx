// Health tab (was the RA-29 Insights tab): Apple Health metrics as grouped trend cards. Layout from the Figma
// "01 Data & insights" heading + dark card style; one colour per group. The Insights side is the RA-45 feed.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useRouter } from 'expo-router'
import { InsightsFeed } from '../../../src/components/InsightsFeed'
import { Segmented } from '../../../src/components/Segmented'
import { Side } from '../../../src/components/Side'
import { Sparkline } from '../../../src/components/Chart'
import { GROUPS, type Metric } from '../../../src/insights/metrics'
import { addDays, cardText, hasData, isHidden, orderedMetrics, shownData, type MetricData } from '../../../src/insights/summary'
import type { WeekStart } from '../../../src/utils/units'
import { useInsightsStore } from '../../../src/store/useInsightsStore'
import { useProfileStore, useUnits } from '../../../src/store/useProfileStore'
import { fmtHMM } from '../../../src/utils/format'
import { isoDate } from '../../../src/utils/profile'
import { buttons, colors, fonts, groupColors, groupLabelColors, sleepColors } from '../../../src/utils/tokens'

const VIEWS = [{ key: 'health', label: 'Health' }, { key: 'insights', label: 'Insights' }] as const
const WIDE = new Set(['hrEvents', 'vo2max', 'sleep', 'otherWorkouts'])

export default function Health() {
  const router = useRouter()
  const [view, setView] = useState<'health' | 'insights'>('health')  // the tab keeps its side while the app is open
  const data = useInsightsStore(s => s.data)
  const loading = useInsightsStore(s => s.loading)
  const loadedAt = useInsightsStore(s => s.loadedAt)
  const load = useInsightsStore(s => s.load)
  const layout = useProfileStore(s => s.profile?.insights_layout ?? null)

  // only while this tab is in front: all tabs are mounted from the start
  useFocusEffect(useCallback(() => {
    load()
    const sub = AppState.addEventListener('change', st => { if (st === 'active') load() })
    return () => sub.remove()
  }, [load]))

  const bar = useMemo(() => ({ headerTitle: () => <Segmented options={VIEWS} value={view} onChange={setView} width={220} /> }), [view])  // same object between renders, so the bar isn't re-set every time
  const now = new Date()
  const { weekStart } = useUnits()
  // the store buckets weeks with the week start it was loaded under: re-read when Preferences changes it (not on mount)
  const lastWs = useRef(weekStart)
  useEffect(() => { if (lastWs.current !== weekStart) { lastWs.current = weekStart; load(true) } }, [weekStart, load])
  const shown = orderedMetrics(layout).filter(m => !isHidden(layout, m.key) && hasData(data[m.key]))
  const noHealth = loadedAt > 0 && !Object.values(data).some(hasData)

  return (
    <>
      <Stack.Screen options={bar} />
      <Stack.Toolbar placement="right">
        {view === 'health' && loadedAt > 0 && !noHealth && <Stack.Toolbar.Button onPress={() => router.push('/insights-edit')}>Edit</Stack.Toolbar.Button>}
      </Stack.Toolbar>
      <Side on={view === 'health'}>
        <ScrollView
          style={s.safe}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={s.content}
          refreshControl={<RefreshControl refreshing={loading && loadedAt > 0} onRefresh={() => load(true)} tintColor={colors.textSecondary} />}
        >
          <Text style={s.sub}>From Apple Health · last 30 days</Text>

          {loadedAt === 0 && <ActivityIndicator color={colors.textSecondary} style={{ marginVertical: 60 }} />}

          {noHealth && (
            <View style={s.empty}>
              <Text style={s.emptyText}>Allow Apple Health access to see your data here.</Text>
              <TouchableOpacity style={buttons.outline} onPress={() => Linking.openSettings()} activeOpacity={0.7}>
                <Text style={buttons.outlineText}>Open Settings</Text>
              </TouchableOpacity>
            </View>
          )}

          {GROUPS.map(g => {
            const ms = shown.filter(m => m.group === g.key)
            if (!ms.length) return null
            return (
              <View key={g.key} style={s.group}>
                <View style={s.gh}>
                  <View style={s.ghLeft}>
                    <View style={[s.gdot, { backgroundColor: groupColors[g.key] }]} />
                    <Text style={s.gtitle}>{g.title}</Text>
                  </View>
                  {g.note && <Text style={s.gnote}>{g.note}</Text>}
                </View>
                <View style={s.grid}>
                  {ms.map(m => (
                    <Card key={m.key} m={m} d={data[m.key]} now={now} ws={weekStart} onPress={() => router.push(`/insight/${m.key}`)} />
                  ))}
                </View>
              </View>
            )
          })}
        </ScrollView>
      </Side>
      <Side on={view === 'insights'}><InsightsFeed /></Side>
    </>
  )
}

function Card({ m: m0, d: d0, now, ws, onPress }: { m: Metric; d: MetricData; now: Date; ws: WeekStart; onPress: () => void }) {
  const { m, d } = shownData(m0, d0, useUnits())   // weight / walk + run distance in the user's unit
  const t = cardText(m, d, now, ws)
  const color = groupColors[m.group]
  const from = addDays(isoDate(now), -29)
  const last30 = d.points.filter(p => p.date >= from)
  const night = m.kind === 'sleep' ? d.nights?.at(-1) : undefined
  return (
    <TouchableOpacity style={[s.card, WIDE.has(m.key) && s.wide]} onPress={onPress} activeOpacity={0.8}>
      <Text style={[s.lbl, { color: groupLabelColors[m.group] }]}>{m.label}</Text>
      <Text style={s.val}>{t.value}{t.unit ? <Text style={s.unit}> {t.unit}</Text> : null}</Text>
      {!!t.meta && <Text style={s.meta} numberOfLines={1}>{t.meta}</Text>}
      {night && (
        <>
          <View style={s.stages}>
            {(['awake', 'core', 'deep', 'rem'] as const).map(k => night[k] > 0 && (
              <View key={k} style={{ flex: night[k], backgroundColor: sleepColors[k] }} />
            ))}
          </View>
          <View style={s.legend}>
            {(['awake', 'core', 'deep', 'rem'] as const).map(k => night[k] > 0 && (
              <View key={k} style={s.legendItem}>
                <View style={[s.legendDot, { backgroundColor: sleepColors[k] }]} />
                <Text style={s.legendText}>{k === 'rem' ? 'REM' : k[0].toUpperCase() + k.slice(1)} {fmtHMM(night[k])}</Text>
              </View>
            ))}
          </View>
        </>
      )}
      {(m.kind === 'line' || m.kind === 'bars') && last30.length > 0 && (
        <View style={s.spark}>
          <Sparkline points={last30} kind={m.kind} color={color} height={WIDE.has(m.key) ? 40 : 30} />
        </View>
      )}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: colors.bgApp },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32 },
  sub:     { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, marginBottom: 22 },
  empty:   { alignItems: 'center', gap: 14, paddingVertical: 60 },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
  group:   { marginBottom: 22 },
  gh:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 },
  ghLeft:  { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gdot:    { width: 9, height: 9, borderRadius: 3 },
  gtitle:  { fontFamily: fonts.body, fontSize: 17, fontWeight: '600', color: colors.textPrimary },
  gnote:   { fontFamily: fonts.body, fontSize: 11, color: colors.textFaint },
  grid:    { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, justifyContent: 'space-between' },
  card:    { width: '48.5%', minHeight: 128, backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderDefault,
             borderRadius: 16, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10 },
  wide:    { width: '100%', minHeight: 0 },
  lbl:     { fontFamily: fonts.body, fontSize: 10, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  val:     { fontFamily: fonts.mono, fontSize: 26, fontWeight: '600', color: colors.textPrimary, marginTop: 6 },
  unit:    { fontFamily: fonts.body, fontSize: 12, fontWeight: '500', color: colors.textMuted },
  meta:    { fontFamily: fonts.body, fontSize: 11, color: colors.textFaint, marginTop: 4 },
  spark:   { marginTop: 'auto', paddingTop: 8 },
  stages:  { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 10 },
  legend:  { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot:  { width: 7, height: 7, borderRadius: 2 },
  legendText: { fontFamily: fonts.body, fontSize: 10, color: colors.textFaint },
})
