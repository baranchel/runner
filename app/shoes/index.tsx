// RA-8 My Shoes: active shoes with their meter; ?retired=1 shows the retired ones. Swipe a row left to delete.
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { ShoeCard } from '../../src/components/ShoeCard'
import { SwipeToRemove } from '../../src/components/SwipeToRemove'
import { confirmDeleteShoe } from '../../src/shoes/alerts'
import { shoeDistance } from '../../src/shoes/shoes'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore } from '../../src/store/useRunTypeStore'
import { useShoeStore } from '../../src/store/useShoeStore'
import { colors, fonts } from '../../src/utils/tokens'

export default function MyShoes() {
  const router = useRouter()
  const retiredView = useLocalSearchParams<{ retired?: string }>().retired === '1'
  const shoes = useShoeStore(s => s.shoes)
  const runs = useRunStore(s => s.runs)
  const types = useRunTypeStore(s => s.types)
  const shown = shoes.filter(s => s.retired === retiredView)
  const retiredCount = shoes.filter(s => s.retired).length

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: retiredView ? 'Retired shoes' : 'My shoes' }} />
      {!retiredView && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="plus" accessibilityLabel="Add shoes" onPress={() => router.push('/shoes/edit')} />
        </Stack.Toolbar>
      )}
      {shown.length === 0 && <Text style={s.empty}>{retiredView ? 'No retired shoes.' : 'No shoes yet. Add your first pair.'}</Text>}
      {shown.map(shoe => (
        <SwipeToRemove key={shoe.id} label="Delete" ask={close => confirmDeleteShoe(shoe, undefined, close)}>
          <ShoeCard shoe={shoe} dist={shoeDistance(shoe, runs)}
            defaults={types.filter(t => t.defaultShoeId === shoe.id).map(t => t.name)}
            onPress={() => router.push(`/shoes/${shoe.id}`)} />
        </SwipeToRemove>
      ))}
      {!retiredView && retiredCount > 0 && (
        <TouchableOpacity onPress={() => router.push({ pathname: '/shoes', params: { retired: '1' } })}>
          <Text style={s.link}>Retired ({retiredCount}) ›</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, paddingBottom: 40, gap: 10 },
  empty:    { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted, marginTop: 20 },
  link:     { fontFamily: fonts.body, fontSize: 13, color: colors.textGhost, marginTop: 8, textTransform: 'uppercase', letterSpacing: 1 },
})
