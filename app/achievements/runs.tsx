// RA-37: the runs of a streak or a month (a podium place that isn't one run).
import { FlatList, Text } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { periodText } from '../../src/achievements/words'
import { ROW_LIST, RunCard } from '../../src/components/RunCard'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { font, shape } from '../../src/utils/tokens'

export default function PeriodRuns() {
  const { from, to } = useLocalSearchParams<{ from: string; to: string }>()
  const units = useUnits()
  const all = useRunStore(s => s.runs)
  const runs = all.filter(r => r.date >= from && r.date <= to)   // store order = newest first

  return (
    <>
    <Stack.Screen options={{ title: periodText({ from, to }) }} />
    <FlatList
      {...ROW_LIST}
      style={shape.screen}
      contentContainerStyle={shape.content}
      contentInsetAdjustmentBehavior="automatic"
      data={runs}
      keyExtractor={r => r.id}
      renderItem={({ item }) => <RunCard run={item} unit={units.dist} />}
      ListHeaderComponent={
        <Text style={font.support}>{runs.length} {runs.length === 1 ? 'run' : 'runs'}</Text>
      }
    />
    </>
  )
}
