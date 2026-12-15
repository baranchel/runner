// RA-37: one badge — its value and the gold / silver / bronze podium. Each place opens its run (or the runs of its period).
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Place, Standing } from '../../src/achievements/badges'
import { useAchievements } from '../../src/achievements/useAchievements'
import { fmtValue, periodText, progressText, underText } from '../../src/achievements/words'
import { Badge, familyColor, placeColor } from '../../src/components/Badge'
import { ProgressBar } from '../../src/components/ProgressBar'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { fmtDateFull } from '../../src/utils/format'
import { colors, fonts } from '../../src/utils/tokens'
import type { DistUnit } from '../../src/utils/units'

const COLUMNS = [2, 1, 3] as const            // silver, gold, bronze from left to right
const HEIGHT = { 1: 120, 2: 84, 3: 60 } as const

export default function BadgePage() {
  const { key } = useLocalSearchParams<{ key: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const units = useUnits()
  const runs = useRunStore(s => s.runs)
  const st = useAchievements().byKey[key]
  if (!st) return <Redirect href="/achievements" />
  const { badge, earned } = st
  const progress = progressText(st)
  const first = earned && runs.find(r => r.id === earned.runId)

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
        <Text style={s.iconText}>‹</Text>
      </TouchableOpacity>
      <View style={s.hero}>
        <Badge badge={badge} size={150} locked={!earned} />
        <Text style={s.name}>{badge.name}</Text>
        <Text style={s.value}>{earned ? underText(st, units.dist) : badge.need}</Text>
      </View>

      {progress && (
        <View style={s.now}>
          {earned && st.current != null && (
            <Text style={s.nowTitle}>{st.current > 0 ? `Current streak: ${fmtValue(badge, st.current, units.dist)}` : 'No streak running now'}</Text>
          )}
          <ProgressBar value={st.progress ?? 0} goal={badge.n} color={familyColor(badge.family)} height={8} />
          <Text style={s.nowText}>{progress}</Text>
        </View>
      )}
      {earned && badge.family !== 'total' && <Podium st={st} unit={units.dist} />}
      {earned && first && (badge.family === 'distance' || badge.family === 'total') && (
        <TouchableOpacity style={s.first} activeOpacity={0.7} onPress={() => router.push(`/run/${first.id}`)}>
          <View style={{ flex: 1 }}>
            <Text style={s.firstLabel}>{badge.family === 'total' ? 'Reached' : 'First earned'} {fmtDateFull(earned.date)}</Text>
            <Text style={s.firstName} numberOfLines={1}>{first.name}</Text>
          </View>
          <Text style={s.chevron}>›</Text>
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
                <Text style={[s.place, { color: p ? placeColor(n) : colors.textGhost }]}>{n}</Text>
              </View>
            </View>
            <Text style={s.time}>{p ? fmtValue(st.badge, p.value, unit) : '—'}</Text>
            {p && <Text style={s.run} numberOfLines={3}>{'runId' in p ? run?.name : periodText(p)}</Text>}
            {run && <Text style={s.date}>{fmtDateFull(run.date)}</Text>}
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  hero:     { alignItems: 'center', gap: 6, marginTop: 10, marginBottom: 28 },
  name:     { fontFamily: fonts.body, fontSize: 23, fontWeight: '700', color: colors.textPrimary, marginTop: 12 },
  value:    { fontFamily: fonts.mono, fontSize: 15, color: colors.textSecondary, textAlign: 'center' },
  podium:   { flexDirection: 'row', gap: 8 },
  col:      { flex: 1, alignItems: 'center', gap: 4 },
  stand:    { height: 190, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' },  // badge 64 + tallest step 120: all on one floor
  step:     { alignSelf: 'stretch', backgroundColor: colors.bgElevated, borderRadius: 14, alignItems: 'center', paddingTop: 8, marginTop: 6 },
  place:    { fontFamily: fonts.body, fontSize: 26, fontWeight: '700' },
  time:     { fontFamily: fonts.mono, fontSize: 13, fontWeight: '600', color: colors.textPrimary, marginTop: 6 },
  run:      { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
  date:     { fontFamily: fonts.body, fontSize: 11, color: colors.textDim, textAlign: 'center' },
  now:      { backgroundColor: colors.bgSurface, borderRadius: 16, padding: 14, gap: 10, marginBottom: 28 },
  nowTitle: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  nowText:  { fontFamily: fonts.mono, fontSize: 12, color: colors.textSecondary },
  first:      { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.bgSurface, borderRadius: 16, padding: 14, marginTop: 28 },
  firstLabel: { fontFamily: fonts.body, fontSize: 11, color: colors.textDim },
  firstName:  { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary, marginTop: 3 },
  chevron:    { fontSize: 18, color: colors.textGhost },
})
