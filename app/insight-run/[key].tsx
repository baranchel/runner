// Running insight detail (RA-45): the series behind one running insight, how it is worked out, and the runs it uses.
// Shared by every running card (and the load + HRV card). Text = the same daily wording as the card.
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Redirect, Stack, useLocalSearchParams } from 'expo-router'
import { TrendChart } from '../../src/components/Chart'
import { RunCard } from '../../src/components/RunCard'
import { Section } from '../../src/components/ui'
import type { InsightKey } from '../../src/insights/rules'
import { fmtNum } from '../../src/insights/summary'
import { useFeed } from '../../src/insights/useFeed'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { fmtMMSS } from '../../src/utils/format'
import { font, palette, shape } from '../../src/utils/tokens'

// Axis labels have ~4–5 characters of room (TrendChart), so no units here.
const FORMAT: Partial<Record<InsightKey, (v: number) => string>> = {
  efficiency: v => fmtMMSS(v),
  z2Share: v => `${Math.round(v)}%`,
  longest: v => v.toFixed(1),
}
const MAX_ROWS = 20   // a long streak can cover 100+ runs; the newest 20 are enough here

export default function RunInsight() {
  const { key } = useLocalSearchParams<{ key: string }>()
  const { feed, words } = useFeed()
  const runs = useRunStore(s => s.runs)
  const units = useUnits()
  const f = [feed.hero, ...feed.running].find(x => x?.key === key && x.side === 'running')
  if (!f) return <Redirect href="/health" />
  const w = words.get(f.key)!
  const ids = new Set(f.runIds ?? [])
  const based = runs.filter(r => ids.has(r.id))   // store order = newest first

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      {/* see insight/[key].tsx: dragging the chart must not go back */}
      <Stack.Screen options={{ title: w.eyebrow, fullScreenGestureEnabled: false }} />

      <View style={{ gap: 6 }}>
        <Text style={font.section}>{w.headline}</Text>
        {!!w.meaning && <Text style={font.support}>{w.meaning}</Text>}
        {!!w.guideline && <Text style={s.guideline}>{w.guideline}</Text>}
      </View>

      {f.series.length > 0 && (
        <View style={s.chartBox}>
          <TrendChart points={f.series} kind={f.seriesKind} color={palette.runningStrong} format={FORMAT[f.key] ?? (v => fmtNum(v, 0))}
            bucket={f.series.every(p => p.date.endsWith('-01')) ? 'month' : 'week'} />
        </View>
      )}
      {!!f.method && <Text style={font.caption}>How this is worked out: {f.method}</Text>}

      {based.length > 0 && <Section title="Runs it's based on" />}
      <View style={{ gap: 12 }}>{based.slice(0, MAX_ROWS).map(r => <RunCard key={r.id} run={r} unit={units.dist} />)}</View>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   shape.screen,
  content:  { ...shape.content, paddingTop: 12 },
  guideline:{ ...font.caption, fontStyle: 'italic' },
  chartBox: { ...shape.card, paddingHorizontal: 10, paddingTop: 12, paddingBottom: 8 },
})
