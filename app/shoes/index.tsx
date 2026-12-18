// RA-8 My Shoes: active shoes with their meter; ?retired=1 shows the retired ones. Swipe a row left to delete.
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ShoeCard } from '../../src/components/ShoeCard'
import { SwipeToRemove } from '../../src/components/SwipeToRemove'
import { confirmDeleteShoe } from '../../src/shoes/alerts'
import { shoeDistance } from '../../src/shoes/shoes'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore } from '../../src/store/useRunTypeStore'
import { useShoeStore } from '../../src/store/useShoeStore'
import { buttons, colors, fonts } from '../../src/utils/tokens'

export default function MyShoes() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const retiredView = useLocalSearchParams<{ retired?: string }>().retired === '1'
  const shoes = useShoeStore(s => s.shoes)
  const runs = useRunStore(s => s.runs)
  const types = useRunTypeStore(s => s.types)
  const shown = shoes.filter(s => s.retired === retiredView)
  const retiredCount = shoes.filter(s => s.retired).length

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 12 }]}>
      <View style={s.head}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}><Text style={s.back}>‹ Back</Text></TouchableOpacity>
        <Text style={s.title}>{retiredView ? 'Retired shoes' : 'My shoes'}</Text>
        {!retiredView && (
          <TouchableOpacity style={buttons.primary} onPress={() => router.push('/shoes/edit')}>
            <Text style={buttons.primaryText}>+ Add</Text>
          </TouchableOpacity>
        )}
      </View>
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
  head:     { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  back:     { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary },
  title:    { flex: 1, fontFamily: fonts.body, fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  empty:    { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted, marginTop: 20 },
  link:     { fontFamily: fonts.body, fontSize: 13, color: colors.textGhost, marginTop: 8, textTransform: 'uppercase', letterSpacing: 1 },
})
