// RA-37: all badges, grouped by family. Spec: docs/superpowers/specs/2026-12-15-achievements-design.md
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Family } from '../../src/achievements/badges'
import { useAchievements } from '../../src/achievements/useAchievements'
import { underText } from '../../src/achievements/words'
import { Badge, familyColor } from '../../src/components/Badge'
import { ProgressBar } from '../../src/components/ProgressBar'
import { useUnits } from '../../src/store/useProfileStore'
import { colors, fonts } from '../../src/utils/tokens'

const GROUPS: readonly [title: string, family: Family][] = [
  ['Distances', 'distance'], ['Longest run', 'longest'], ['Week streaks', 'week'], ['Month streaks', 'month'],
  ['Lifetime total', 'total'], ['Month total', 'monthKm'],
]

export default function AchievementsPage() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { list, earnedCount } = useAchievements()
  const units = useUnits()

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
        <Text style={s.iconText}>‹</Text>
      </TouchableOpacity>
      <Text style={s.title}>Achievements</Text>
      <Text style={s.sub}>{earnedCount} of {list.length} earned</Text>
      {GROUPS.map(([title, family]) => (
        <View key={family}>
          <Text style={s.section}>{title}</Text>
          <View style={s.grid}>
            {list.filter(x => x.badge.family === family).map(x => (
              <TouchableOpacity key={x.badge.key} style={s.cell} activeOpacity={0.7} onPress={() => router.push(`/achievements/${x.badge.key}`)}>
                <Badge badge={x.badge} size={64} locked={!x.earned} />
                <Text style={[s.name, !x.earned && { color: colors.textGhost }]} numberOfLines={1}>{x.badge.name}</Text>
                <Text style={s.value} numberOfLines={1}>{underText(x, units.dist)}</Text>
                {!x.earned && x.progress != null && (
                  <View style={s.bar}><ProgressBar value={x.progress} goal={x.badge.n} color={familyColor(family)} /></View>
                )}
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  title:    { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },
  sub:      { fontFamily: fonts.body, fontSize: 12, color: colors.textDim, marginTop: 4 },
  section:  { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginTop: 24, marginBottom: 12 },
  grid:     { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  cell:     { width: '33.33%', alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  name:     { fontFamily: fonts.body, fontSize: 12, fontWeight: '600', color: colors.textPrimary, marginTop: 6 },
  bar:      { width: 64, marginTop: 4 },
  value:    { fontFamily: fonts.mono, fontSize: 11, color: colors.textDim },
})
