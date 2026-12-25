// RA-37: one badge — its value and the gold / silver / bronze podium. Each place opens its run (or the runs of its period).
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import type { Place, Standing } from '../../src/achievements/badges'
import { useAchievements } from '../../src/achievements/useAchievements'
import { fmtValue, periodText, progressText, underText } from '../../src/achievements/words'
import { Badge, familyColor, placeColor } from '../../src/components/Badge'
import { popIn, riseIn, textIn } from '../../src/components/Pop'
import { ProgressBar } from '../../src/components/ProgressBar'
import { Chevron } from '../../src/components/ui'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { fmtDateFull } from '../../src/utils/format'
import { BADGE_AFTER, HOP, LARGEST_TEXT, PAGE_IN, STEP_AT, stepHeight, TEXT_AFTER } from '../../src/utils/motion'
import { font, palette, shape } from '../../src/utils/tokens'
import type { DistUnit } from '../../src/utils/units'

const COLUMNS = [2, 1, 3] as const            // silver, gold, bronze from left to right
const BADGE = 64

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

// Each step holds its place, value and run. It rises once, when the page opens; the page stays below a run opened from it.
function Podium({ st, unit }: { st: Standing; unit: DistUnit }) {
  const router = useRouter()
  const runs = useRunStore(s => s.runs)
  const { fontScale } = useWindowDimensions()
  const open = (p: Place) => ('runId' in p
    ? router.push(`/run/${p.runId}`)
    : router.push({ pathname: '/achievements/runs', params: { from: p.from, to: p.to } }))

  return (
    <View style={s.podium}>
      {COLUMNS.map(n => {
        const p: Place | undefined = st.podium[n - 1]
        const run = p && 'runId' in p ? runs.find(r => r.id === p.runId) : undefined
        const height = stepHeight(n, fontScale), at = PAGE_IN + STEP_AT[n]
        return (
          <TouchableOpacity key={n} style={[s.col, !p && { opacity: 0.45 }]} disabled={!p} activeOpacity={0.7} onPress={() => p && open(p)}>
            <Animated.View entering={popIn(at + BADGE_AFTER)}><Badge badge={st.badge} size={BADGE} locked={!p} color={placeColor(n)} /></Animated.View>
            <View style={[s.window, { height: height + HOP }]}>
              <Animated.View entering={riseIn(height, at)} style={[s.step, { height: height + HOP }]}>
                <Text style={[font.number, s.place, { color: p ? palette.ink : palette.inkTertiary }]} maxFontSizeMultiplier={LARGEST_TEXT}>{n}</Text>
                <Animated.View entering={textIn(at + TEXT_AFTER)} style={s.about}>
                  <Text style={[font.support, s.amount]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={LARGEST_TEXT}>{p ? fmtValue(st.badge, p.value, unit) : '—'}</Text>
                  {p && <Text style={[font.caption, s.center]} numberOfLines={run ? 1 : 2} adjustsFontSizeToFit={!run} maxFontSizeMultiplier={LARGEST_TEXT}>{'runId' in p ? run?.name : periodText(p)}</Text>}
                  {run && <Text style={[font.caption, s.center]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={LARGEST_TEXT}>{fmtDateFull(run.date)}</Text>}
                </Animated.View>
              </Animated.View>
            </View>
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
  podium:   { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },   // all on one floor
  col:      { flex: 1, alignItems: 'center' },
  window:   { alignSelf: 'stretch', overflow: 'hidden', borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },   // the step comes up behind its lower edge
  step:     { position: 'absolute', top: HOP, left: 0, right: 0, backgroundColor: palette.card, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: 'center', paddingTop: 8, paddingHorizontal: 6 },
  place:    { fontWeight: '700' },
  about:    { alignSelf: 'stretch', alignItems: 'center', gap: 1 },
  amount:   { fontWeight: '600', color: palette.ink },
  center:   { textAlign: 'center' },
  now:      { ...shape.card, gap: 10 },
  first:    { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12 },
})
