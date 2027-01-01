// RA-8: after adding a shoe with a past "in use from": tick the runs it was worn on, then confirm
// (or change) the distance on the shoe. extra_km = typed − ticked runs, never below 0.
import { useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { editShoe } from '../../src/shoes/alerts'
import { displayName, extraKm, pastRunCandidates } from '../../src/shoes/shoes'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore } from '../../src/store/useRunTypeStore'
import { useShoeStore } from '../../src/store/useShoeStore'
import { fmtDate, fmtDistance } from '../../src/utils/format'
import { Check, Group, Row } from '../../src/components/ui'
import { font, shape } from '../../src/utils/tokens'
import { distIn, miToKm } from '../../src/utils/units'

export default function PastRuns() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const shoes = useShoeStore(s => s.shoes), shoe = shoes.find(x => x.id === id)
  const runs = useRunStore(s => s.runs)
  const units = useUnits()
  const typeMap = useRunTypeStore(s => s.typeMap)
  const candidates = useMemo(() => (shoe ? pastRunCandidates(shoe.in_use_from, runs) : []), [shoe?.id])
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(candidates.map(r => r.id)))
  const [typed, setTyped] = useState<string | null>(null)  // null = follow the ticked sum

  if (!shoe) {  // deleted meanwhile: still a way out of the sheet
    return (
      <View style={s.screen}>
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
        </Stack.Toolbar>
      </View>
    )
  }
  const sum = candidates.filter(r => ticked.has(r.id)).reduce((s, r) => s + r.distanceKm, 0)
  const shown = typed ?? String(Math.round(distIn(sum, units.dist)))

  const toggle = (rid: string) => setTicked(t => { const n = new Set(t); n.has(rid) ? n.delete(rid) : n.add(rid); return n })
  const done = () => {
    const typedN = Number(shown.replace(',', '.'))
    const km = units.dist === 'mi' ? miToKm(typedN) : typedN
    const extra = typed === null ? 0 : (Number.isFinite(km) ? extraKm(km, sum) : 0)  // untouched field = no rounding km
    useRunStore.getState().setShoe([...ticked], shoe.id)  // runs the 90% / 100% check
    editShoe(shoe.id, { extra_km: extra })
    router.back()
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button variant="done" onPress={done}>Done</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Text style={s.title}>Runs since {fmtDate(shoe.in_use_from)}</Text>
      <Text style={s.sub}>These runs have no shoe. Assign them to {displayName(shoe, shoes)}?</Text>
      <Group inset={50}>
        {candidates.map(r => (
          <Row key={r.id} onPress={() => toggle(r.id)} selected={ticked.has(r.id)} left={<Check on={ticked.has(r.id)} />}
            label={`${fmtDate(r.date)} · ${r.typeId ? typeMap[r.typeId]?.name ?? 'Unclassified' : 'Unclassified'}`}
            value={fmtDistance(r.distanceKm, units.dist)} />
        ))}
      </Group>
      <Text style={s.label}>Distance on this shoe</Text>
      <View style={s.input}>
        <TextInput style={s.inputText} value={shown} onChangeText={setTyped} keyboardType="number-pad" />
        <Text style={font.body}>{units.dist}</Text>
      </View>
      <Text style={s.hint}>From {ticked.size} run{ticked.size === 1 ? '' : 's'}. Change it to add {units.dist} run without the app.</Text>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:  shape.screen,
  content: { ...shape.content, paddingTop: 12, paddingBottom: 60 },
  title:   font.section,
  sub:     font.support,
  label:   { ...font.support, marginTop: 8, marginLeft: 16 },
  input:   { ...shape.field, flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  inputText: { ...font.body, flex: 1 },
  hint:    { ...font.caption, marginHorizontal: 16 },
})
