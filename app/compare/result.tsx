import { ScrollView, StyleSheet, Text } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { CompareView } from '../../src/components/CompareView'
import { useRunStore } from '../../src/store/useRunStore'
import { font, shape } from '../../src/utils/tokens'

// Entry from All runs' "Compare ›" and Run Detail's sheet: same view, runs pre-filled.
export default function CompareResult() {
  const { a, b } = useLocalSearchParams<{ a?: string; b?: string }>()
  const runs = useRunStore(s => s.runs)

  // newer run is always A
  const [runA, runB] = [runs.find(r => r.id === a), runs.find(r => r.id === b)]
    .sort((x, y) => (y?.date ?? '').localeCompare(x?.date ?? ''))

  return (
    runA && runB
      ? <CompareView initialA={runA} initialB={runB} />
      : <ScrollView style={s.safe} contentInsetAdjustmentBehavior="automatic"><Text style={s.notFound}>Run not found</Text></ScrollView>
  )
}

const s = StyleSheet.create({
  safe: shape.screen,
  notFound: { ...font.support, textAlign: 'center', marginTop: 20 },
})
