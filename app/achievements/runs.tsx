// RA-37: the runs of a streak or a month (a podium place that isn't one run).
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { periodText } from '../../src/achievements/words'
import { RunCard } from '../../src/components/RunCard'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { colors, fonts } from '../../src/utils/tokens'

export default function PeriodRuns() {
  const { from, to } = useLocalSearchParams<{ from: string; to: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const units = useUnits()
  const all = useRunStore(s => s.runs)
  const runs = all.filter(r => r.date >= from && r.date <= to)   // store order = newest first

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      data={runs}
      keyExtractor={r => r.id}
      renderItem={({ item }) => <RunCard run={item} unit={units.dist} />}
      ListHeaderComponent={
        <View style={s.head}>
          <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
            <Text style={s.iconText}>‹</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{periodText({ from, to })}</Text>
            <Text style={s.sub}>{runs.length} {runs.length === 1 ? 'run' : 'runs'}</Text>
          </View>
        </View>
      }
    />
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, gap: 10 },
  head:     { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  title:    { fontFamily: fonts.body, fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  sub:      { fontFamily: fonts.body, fontSize: 12, color: colors.textDim, marginTop: 2 },
})
