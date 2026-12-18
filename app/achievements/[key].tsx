// RA-37: one badge — its value and the gold / silver / bronze podium. Each place opens its run (or the runs of its period).
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import type { Place, Standing } from '../../src/achievements/badges'
import { useAchievements } from '../../src/achievements/useAchievements'
import { fmtValue, periodText, progressText, underText } from '../../src/achievements/words'
import { Badge, familyColor, placeColor } from '../../src/components/Badge'
import { ProgressBar } from '../../src/components/ProgressBar'
import { Chevron } from '../../src/components/ui'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { fmtDateFull } from '../../src/utils/format'
import { font, palette, shape } from '../../src/utils/tokens'
import type { DistUnit } from '../../src/utils/units'

const COLUMNS = [2, 1, 3] as const            // silver, gold, bronze from left to right
const HEIGHT = { 1: 120, 2: 84, 3: 60 } as const

export default function BadgePage() {
  const { key } = useLocalSearchParams<{ key: string }>()
  const router = useRouter()
  const units = useUnits()
  const runs = useRunStore(s => s.runs)
  const st = useAchievements().byKey[key]
  if (!st) return <Redirect href="/achievements" />
  const { badge, earned } = st
  const progress = progressText(st)
  const first = earned && runs.find(r => r.id === earned.runId)

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <View style={s.hero}>
        <Badge badge={badge} size={150} locked={!earned} />
        <Text style={[font.section, s.name]}>{badge.name}</Text>
        <Text style={[font.support, s.value]}>{earned ? underText(st, units.dist) : badge.need}</Text>
      </View>

      {progress && (
        <View style={s.now}>
          {earned && st.current != null && (
            <Text style={font.bodyStrong}>{st.current > 0 ? `Current streak: ${fmtValue(badge, st.current, units.dist)}` : 'No streak running now'}</Text>
          )}
          <ProgressBar value={st.progress ?? 0} goal={badge.n} color={familyColor(badge.family)} height={8} />
          <Text style={font.support}>{progress}</Text>
        </View>
      )}
      {earned && badge.family !== 'total' && <Podium st={st} unit={units.dist} />}
      {earned && first && (badge.family === 'distance' || badge.family === 'total') && (
        <TouchableOpacity style={s.first} activeOpacity={0.7} onPress={() => router.push(`/run/${first.id}`)}>
          <View style={{ flex: 1 }}>
            <Text style={font.caption}>{badge.family === 'total' ? 'Reached' : 'First earned'} {fmtDateFull(earned.date)}</Text>
            <Text style={[font.bodyStrong, { marginTop: 3 }]} numberOfLines={1}>{first.name}</Text>
          </View>
          <Chevron />
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

function Podium({ st, unit }: { st: Standing; unit: DistUnit }) {
  const router = useRouter()
  const runs = useRunStore(s => s.runs)
  const open = (p: Place) => ('runId' in p
    ? router.push(`/run/${p.runId}`)
    : router.push({ pathname: '/achievements/runs', params: { from: p.from, to: p.to } }))

  return (
    <View style={s.podium}>
      {COLUMNS.map(n => {
        const p: Place | undefined = st.podium[n - 1]
        const run = p && 'runId' in p ? runs.find(r => r.id === p.runId) : undefined
        return (
          <TouchableOpacity key={n} style={[s.col, !p && { opacity: 0.45 }]} disabled={!p} activeOpacity={0.7} onPress={() => p && open(p)}>
            <View style={s.stand}>
              <Badge badge={st.badge} size={64} locked={!p} color={placeColor(n)} />
              <View style={[s.step, { height: HEIGHT[n] }]}>
                <Text style={[font.number, { fontWeight: '700', color: p ? palette.ink : palette.inkTertiary }]}>{n}</Text>
              </View>
            </View>
            <Text style={[font.support, s.time]}>{p ? fmtValue(st.badge, p.value, unit) : '—'}</Text>
            {p && <Text style={[font.caption, s.center]} numberOfLines={3}>{'runId' in p ? run?.name : periodText(p)}</Text>}
            {run && <Text style={[font.caption, s.center]}>{fmtDateFull(run.date)}</Text>}
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  content:  { ...shape.content, paddingTop: 8 },
  hero:     { alignItems: 'center', gap: 6, marginTop: 10, marginBottom: 16 },
  name:     { marginTop: 12 },
  value:    { textAlign: 'center' },
  podium:   { flexDirection: 'row', gap: 8 },
  col:      { flex: 1, alignItems: 'center', gap: 4 },
  stand:    { height: 190, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' },  // badge 64 + tallest step 120: all on one floor
  step:     { alignSelf: 'stretch', backgroundColor: palette.card, borderRadius: 14, alignItems: 'center', paddingTop: 8, marginTop: 6 },
  time:     { fontWeight: '600', color: palette.ink, marginTop: 6 },
  center:   { textAlign: 'center' },
  now:      { ...shape.card, gap: 10 },
  first:    { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12 },
})
