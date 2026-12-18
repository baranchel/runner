// RA-37: all badges, grouped by family, under an "x of y earned" line. Spec: docs/superpowers/specs/2026-12-15-achievements-design.md
// Shared by the Achievements page and the Progress side of the Runs tab; the screen around it scrolls.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Family } from '../achievements/badges'
import { useAchievements } from '../achievements/useAchievements'
import { underText } from '../achievements/words'
import { useUnits } from '../store/useProfileStore'
import { colors, fonts } from '../utils/tokens'
import { Badge, familyColor } from './Badge'
import { ProgressBar } from './ProgressBar'

const GROUPS: readonly [title: string, family: Family][] = [
  ['Distances', 'distance'], ['Longest run', 'longest'], ['Week streaks', 'week'], ['Month streaks', 'month'],
  ['Lifetime total', 'total'], ['Month total', 'monthKm'],
]

export function AchievementsGrid() {
  const router = useRouter()
  const { list, earnedCount } = useAchievements()
  const units = useUnits()

  return (
    <View>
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
    </View>
  )
}

const s = StyleSheet.create({
  sub:      { fontFamily: fonts.body, fontSize: 12, color: colors.textDim },
  section:  { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginTop: 24, marginBottom: 12 },
  grid:     { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  cell:     { width: '33.33%', alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  name:     { fontFamily: fonts.body, fontSize: 12, fontWeight: '600', color: colors.textPrimary, marginTop: 6 },
  bar:      { width: 64, marginTop: 4 },
  value:    { fontFamily: fonts.mono, fontSize: 11, color: colors.textDim },
})
