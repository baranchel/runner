// RA-66: what the merged run will look like. Nothing is saved before Merge.
import { useEffect, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { pick, pickRunType } from '../src/components/RunPickerList'
import { askLabel, SegmentsTable } from '../src/components/SegmentsTable'
import { SplitsTable } from '../src/components/SplitsTable'
import { Group, Row, Section } from '../src/components/ui'
import { rowToRun } from '../src/db/merge'
import { saveMerge, useDraft } from '../src/merge/actions'
import { labelled, userFields } from '../src/merge/merge'
import { activeShoes, useShoeStore } from '../src/store/useShoeStore'
import { useTypeMap } from '../src/store/useRunTypeStore'
import { useUnits } from '../src/store/useProfileStore'
import { displayName } from '../src/shoes/shoes'
import { fmtDistance, fmtMMSS, fmtPace } from '../src/utils/format'
import { font, palette, runTypeColor, shape } from '../src/utils/tokens'

export default function MergePreview() {
  const router = useRouter(), { dist } = useUnits(), typeMap = useTypeMap(), shoes = useShoeStore(s => s.shoes)
  const [draft] = useState(() => useDraft.getState().draft)
  const own = draft && userFields(draft.rows)
  const [typeId, setType] = useState(own?.type_id ?? null), [shoeId, setShoe] = useState(own?.shoe_id ?? null)
  const [segments, setSegments] = useState(draft?.run.segments ?? null)
  useEffect(() => () => useDraft.setState({ draft: null }), [])
  if (!draft || !own) return <View style={shape.screen} />

  const run = { ...draft.run, segments }
  const shown = rowToRun({ ...draft.rows[0], distance_km: run.distanceKm, time_sec: run.timeSec, avg_hr: run.avgHr, edits: own.edits })   // with corrected values
  const color = typeId && typeMap[typeId] ? runTypeColor(typeMap[typeId].hue) : palette.inkQuaternary
  const shoe = shoes.find(s => s.id === shoeId)
  const save = () => {
    const id = saveMerge(draft, run, { type_id: typeId, shoe_id: shoeId })
    if (!id) return Alert.alert("Couldn't merge these runs", 'One of them was changed meanwhile. Nothing was merged.')
    router.back()
    router.push(`/run/${id}`)
  }
  const askShoe = () => {
    const list = activeShoes(shoes)
    pick('Shoe', ['No shoe', ...list.map(x => (x.id === shoeId ? `✓ ${displayName(x, shoes)}` : displayName(x, shoes)))], i => setShoe(i === 0 ? null : list[i - 1].id))
  }

  return (
    <>
      <Stack.Screen options={{ title: `Merge ${draft.rows.length} runs` }} />
      <Stack.Toolbar placement="left"><Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button></Stack.Toolbar>
      <Stack.Toolbar placement="right"><Stack.Toolbar.Button variant="done" onPress={save}>Merge</Stack.Toolbar.Button></Stack.Toolbar>
      <ScrollView style={shape.screen} contentContainerStyle={[shape.content, { paddingTop: 12 }]}>
        <View style={shape.card}>
          <Text style={font.hero}>{fmtDistance(shown.distanceKm, dist)}</Text>
          <View style={s.stats}>
            {[['Time', fmtMMSS(shown.timeSec)], ['Avg pace', fmtPace(shown.timeSec / shown.distanceKm, dist)], ['Avg HR', shown.avgHr != null ? `${shown.avgHr} bpm` : '—']].map(([k, v]) => (
              <View key={k} style={s.stat}>
                <Text style={font.caption}>{k}</Text>
                <Text style={font.stat} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{v}</Text>
              </View>
            ))}
          </View>
        </View>
        <Group>
          <Row label="Type" value={typeId ? typeMap[typeId]?.name ?? 'Unclassified' : 'Unclassified'} chevron onPress={() => pickRunType('Run type', typeId, setType)} />
          <Row label="Shoe" value={shoe ? displayName(shoe, shoes) : 'No shoe'} chevron onPress={askShoe} />
          <Row label="Breaks" value={`${fmtMMSS(draft.breakSec)}, not counted`} />
        </Group>
        <Section title="Structure" />
        <SegmentsTable run={run} typeColor={color} unit={dist} onLabel={seg => askLabel(seg, t => setSegments(x => x && labelled(x, seg.part!, t)))} />
        {run.splits.length > 0 && <><Section title="Splits" /><SplitsTable run={run} unit={dist} /></>}
        <Text style={font.caption}>Apple Health stays as it is. You can undo this later.</Text>
      </ScrollView>
    </>
  )
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', marginTop: 16, gap: 8 },
  stat:  { flex: 1, gap: 4 },
})
