// Health tab (was the RA-29 Insights tab): Apple Health metrics as grouped trend cards, one colour per group.
// The Insights side is the RA-45 feed.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { AppState, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useRouter } from 'expo-router'
import { InsightsFeed } from '../../../src/components/InsightsFeed'
import { Segmented } from '../../../src/components/Segmented'
import { Side } from '../../../src/components/Side'
import { Bone, Skeleton } from '../../../src/components/Skeleton'
import { Section } from '../../../src/components/ui'
import { Sparkline } from '../../../src/components/Chart'
import { groupIcons } from '../../../src/components/groupIcons'
import { Icon } from '../../../src/components/Icon'
import { GROUPS, type Metric } from '../../../src/insights/metrics'
import { addDays, cardText, hasData, isHidden, orderedMetrics, shownData, type MetricData } from '../../../src/insights/summary'
import type { WeekStart } from '../../../src/utils/units'
import { useInsightsStore } from '../../../src/store/useInsightsStore'
import { useProfileStore, useUnits } from '../../../src/store/useProfileStore'
import { fmtHMM } from '../../../src/utils/format'
import { isoDate } from '../../../src/utils/profile'
import { buttons, font, groupColors, groupLabelColors, palette, shape, sleepColors } from '../../../src/utils/tokens'
import { useRemembered } from '../../../src/utils/useRemembered'

const VIEWS = [{ key: 'health', label: 'Health' }, { key: 'insights', label: 'Insights' }] as const
const WIDE = new Set(['hrEvents', 'vo2max', 'sleep', 'otherWorkouts'])

export default function Health() {
  const router = useRouter()
  const [view, setView] = useRemembered('health', 'health', ['health', 'insights'] as const)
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
          refreshControl={<RefreshControl refreshing={loading && loadedAt > 0} onRefresh={() => load(true)} tintColor={palette.inkSecondary} />}
        >
          <Text style={s.sub}>From Apple Health · last 30 days</Text>

          {loadedAt === 0 && <HealthBones />}

          {noHealth && (
            <View style={s.empty}>
              <Text style={s.emptyText}>Allow Apple Health access to see your data here.</Text>
              <TouchableOpacity style={buttons.link} onPress={() => Linking.openSettings()} activeOpacity={0.7}>
                <Text style={buttons.linkText}>Open Settings</Text>
              </TouchableOpacity>
            </View>
          )}

          {GROUPS.map(g => {
            const ms = shown.filter(m => m.group === g.key)
            if (!ms.length) return null
            return (
              <View key={g.key} style={s.group}>
                <Section title={g.title} />
                {g.note && <Text style={font.caption}>{g.note}</Text>}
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
      <View style={s.top}>
        <Icon name={groupIcons[m.group]} size={13} color={color} />
        <Text style={[s.lbl, { color: groupLabelColors[m.group] }]} numberOfLines={1}>{m.label}</Text>
      </View>
      <Text style={s.val} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t.value}{t.unit ? <Text style={font.support}> {t.unit}</Text> : null}</Text>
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

/** Two groups of cards while Apple Health is read (RA-87). */
const HealthBones = () => (
  <Skeleton style={s.group}>
    {[0, 1].map(g => (
      <View key={g} style={s.group}>
        <Bone text={font.section} w={110} style={{ marginTop: 12 }} />
        <View style={s.grid}>
          {[0, 1, 2, 3].map(i => (
            <View key={i} style={s.card}>
              <Bone text={font.caption} w="65%" />
              <Bone text={font.number} w="55%" style={{ marginTop: 6 }} />
              <Bone h={30} style={{ marginTop: 'auto' }} />
            </View>
          ))}
        </View>
      </View>
    ))}
  </Skeleton>
)

const s = StyleSheet.create({
  safe:    shape.screen,
  content: { ...shape.content, paddingTop: 12 },
  empty:   { alignItems: 'center', gap: 12, paddingVertical: 60 },
  emptyText: { ...font.support, textAlign: 'center' },
  group:   { gap: 12 },
  grid:    { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, justifyContent: 'space-between' },
  card:    { ...shape.card, width: '48.5%', minHeight: 128, padding: 14 },
  wide:    { width: '100%', minHeight: 0 },
  top:     { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lbl:     { ...font.caption, flexShrink: 1, fontWeight: '600' },
  val:     { ...font.number, marginTop: 6 },
  sub:     font.caption,
  meta:    { ...font.caption, marginTop: 4 },
  spark:   { marginTop: 'auto', paddingTop: 8 },
  stages:  { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 10 },
  legend:  { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot:  { width: 8, height: 8, borderRadius: 2 },
  legendText: font.caption,
})
