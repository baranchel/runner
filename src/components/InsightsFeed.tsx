// Insights side of the Health tab (RA-45): one feed of calculated insights, worded on the phone (daily edition).
// The Health tab loads the Apple Health data for both sides.
// White cards; the first one has the bigger headline. Eyebrow and sparkline in the insight's category colour.
// Spec: docs/superpowers/specs/2026-11-28-smart-insights-design.md
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Sparkline } from './Chart'
import type { Worded } from '../insights/phrases'
import type { Finding } from '../insights/rules'
import { hasData } from '../insights/summary'
import { HEALTH_METRIC, insightHref, useFeed } from '../insights/useFeed'
import { useInsightsStore } from '../store/useInsightsStore'
import { METRICS } from '../insights/metrics'
import { font, groupColors, groupLabelColors, palette, shape } from '../utils/tokens'
import { Bone, Skeleton } from './Skeleton'
import { Chevron } from './ui'

export function InsightsFeed() {
  const router = useRouter()
  const { feed, words } = useFeed()
  const data = useInsightsStore(s => s.data)
  const loading = useInsightsStore(s => s.loading)
  const loadedAt = useInsightsStore(s => s.loadedAt)
  const load = useInsightsStore(s => s.load)

  const noHealth = loadedAt > 0 && !Object.values(data).some(hasData)
  const card = (f: Finding, first = false) => (
    <InsightCard key={f.key} f={f} w={words.get(f.key)!} first={first} onPress={() => router.push(insightHref(f))} />
  )

  return (
    <ScrollView
      style={s.safe}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={loading && loadedAt > 0} onRefresh={() => load(true)} tintColor={palette.inkSecondary} />}
    >
      <Text style={font.caption}>What your data says this week</Text>

      {!feed.hero && loadedAt > 0 && (
        <Text style={s.empty}>Insights appear once you have a few weeks of runs and Apple Health data.</Text>
      )}
      {feed.hero && card(feed.hero, true)}
      {feed.running.length > 0 && <View style={s.group}>{feed.running.map(f => card(f))}</View>}
      {feed.health.length > 0 && <View style={s.group}>{feed.health.map(f => card(f))}</View>}

      {noHealth && (
        <TouchableOpacity style={s.allow} onPress={() => Linking.openSettings()} activeOpacity={0.7}>
          <Text style={s.allowText}>Allow Apple Health to see health insights ›</Text>
        </TouchableOpacity>
      )}
      {loadedAt === 0 && <InsightBones n={feed.hero ? 2 : 4} first={!feed.hero} />}
    </ScrollView>
  )
}

function InsightCard({ f, w, first, onPress }: { f: Finding; w: Worded; first: boolean; onPress: () => void }) {
  const cat = f.side === 'running' ? 'form' : METRICS.find(m => m.key === HEALTH_METRIC[f.key])?.group ?? 'heart'   // running insights = Tartan
  const text = groupLabelColors[cat]
  return (
    <TouchableOpacity style={shape.card} onPress={onPress} activeOpacity={0.8}>
      <Text style={[font.caption, s.eyebrow, { color: text }]}>{w.eyebrow}</Text>
      <Text style={[first ? font.section : font.bodyStrong, s.headline]}>{w.headline}</Text>
      {!!w.meaning && <Text style={[font.support, s.meaning]}>{w.meaning}</Text>}
      {!!w.guideline && <Text style={[font.caption, s.guideline]}>{w.guideline}</Text>}
      <View style={s.foot}>
        <Text style={[font.caption, { color: text }]} numberOfLines={1}>{f.evidence}</Text>
        <View style={s.spark}>
          {f.series.length > 1 && <Sparkline points={f.series} kind={f.seriesKind} color={groupColors[cat]} height={24} />}
        </View>
        <Chevron />
      </View>
    </TouchableOpacity>
  )
}

/** Insights while they load (RA-87); `first` = with the one that has the bigger headline. */
const InsightBones = ({ n, first }: { n: number; first: boolean }) => (
  <Skeleton style={s.group}>
    {Array.from({ length: n }, (_, i) => (
      <View key={i} style={shape.card}>
        <Bone text={font.caption} w="45%" />
        <Bone text={first && i === 0 ? font.section : font.bodyStrong} w="85%" style={s.headline} />
        <Bone text={font.support} style={s.meaning} />
        <Bone text={font.support} w="60%" />
        <View style={s.foot}><Bone text={font.caption} w={90} /><Bone h={24} style={s.spark} /></View>
      </View>
    ))}
  </Skeleton>
)

const s = StyleSheet.create({
  safe:     shape.screen,
  content:  { ...shape.content, paddingTop: 12 },
  empty:    { ...font.support, textAlign: 'center', marginVertical: 60, paddingHorizontal: 20 },
  group:    { gap: 12 },
  eyebrow:  { fontWeight: '600' },
  headline: { marginTop: 4 },
  meaning:  { marginTop: 4 },
  guideline:{ marginTop: 4 },
  foot:     { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  spark:    { flex: 1 },
  allow:    { paddingVertical: 14, alignItems: 'center' },
  allowText:{ ...font.link },
})
