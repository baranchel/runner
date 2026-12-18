// RA-8 shoe page: meter, stats, default for which types, Edit.
import { useEffect } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { ShoeCard } from '../../src/components/ShoeCard'
import { shoeStats } from '../../src/shoes/shoes'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore } from '../../src/store/useRunTypeStore'
import { useShoeStore } from '../../src/store/useShoeStore'
import { fmtDate, fmtPace } from '../../src/utils/format'
import { colors, fonts } from '../../src/utils/tokens'
import { distIn } from '../../src/utils/units'

export default function ShoePage() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const shoe = useShoeStore(s => s.shoes.find(x => x.id === id))
  const runs = useRunStore(s => s.runs)
  const types = useRunTypeStore(s => s.types)
  const units = useUnits()
  // deleted (from Edit, whichever way this page was opened) → leave instead of showing a blank page
  useEffect(() => { if (!shoe) router.back() }, [shoe])
  if (!shoe) return null
  const st = shoeStats(shoe, runs)
  const defaults = types.filter(t => t.defaultShoeId === shoe.id).map(t => t.name)
  const stat = (label: string, value: string) => (
    <View style={s.stat}><Text style={s.statLabel}>{label}</Text><Text style={s.statValue}>{value}</Text></View>
  )

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button onPress={() => router.push({ pathname: '/shoes/edit', params: { id: shoe.id } })}>Edit</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <ShoeCard shoe={shoe} dist={st.distanceKm} defaults={defaults} />
      <View style={s.grid}>
        {stat('Total distance', `${Math.round(distIn(st.distanceKm, units.dist))} ${units.dist}`)}
        {stat('Runs', String(st.runCount))}
        {stat('Average pace', st.avgPaceSecPerKm ? fmtPace(st.avgPaceSecPerKm, units.dist) : '—')}
        {stat('Last used', st.lastUsed ? fmtDate(st.lastUsed) : '—')}
      </View>
      <Text style={s.note}>In use from {fmtDate(shoe.in_use_from)}{shoe.extra_km > 0 ? ` · includes ${Math.round(distIn(shoe.extra_km, units.dist))} ${units.dist} run without the app` : ''}</Text>
      {shoe.retired && <Text style={s.note}>Retired</Text>}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:    { flex: 1, backgroundColor: colors.bgApp },
  content:   { paddingHorizontal: 18, paddingBottom: 40, gap: 12 },
  grid:      { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat:      { width: '48%', backgroundColor: colors.bgSurface, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: colors.borderDefault },
  statLabel: { fontFamily: fonts.body, fontSize: 11, color: colors.textMuted },
  statValue: { fontFamily: fonts.mono, fontSize: 18, color: colors.textPrimary, marginTop: 4 },
  note:      { fontFamily: fonts.body, fontSize: 12, color: colors.textGhost },
})
