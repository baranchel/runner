// RA-37: the runs of a streak or a month (a podium place that isn't one run).
import { FlatList, StyleSheet, Text } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { periodText } from '../../src/achievements/words'
import { RunCard } from '../../src/components/RunCard'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { colors, fonts } from '../../src/utils/tokens'

export default function PeriodRuns() {
  const { from, to } = useLocalSearchParams<{ from: string; to: string }>()
  const units = useUnits()
  const all = useRunStore(s => s.runs)
  const runs = all.filter(r => r.date >= from && r.date <= to)   // store order = newest first

  return (
    <>
    <Stack.Screen options={{ title: periodText({ from, to }) }} />
    <FlatList
      style={s.screen}
      contentContainerStyle={s.content}
      contentInsetAdjustmentBehavior="automatic"
      data={runs}
      keyExtractor={r => r.id}
      renderItem={({ item }) => <RunCard run={item} unit={units.dist} />}
      ListHeaderComponent={
        <Text style={s.sub}>{runs.length} {runs.length === 1 ? 'run' : 'runs'}</Text>
      }
    />
    </>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, paddingBottom: 32, gap: 10 },
  sub:      { fontFamily: fonts.body, fontSize: 12, color: colors.textDim, marginBottom: 8 },
})
