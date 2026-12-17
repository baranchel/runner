import { StyleSheet, Text, View } from 'react-native'
import { colors, fonts } from '../utils/tokens'

/** Keeps the map's place on the run screens until routes exist (Phase 3). */
export function MapPlaceholder() {
  return (
    <View style={s.card}>
      <Text style={s.label}>Route map coming later</Text>
    </View>
  )
}

const s = StyleSheet.create({
  card:  { backgroundColor: colors.bgSurface, borderRadius: 18, height: 160, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.body, fontSize: 12, color: colors.textMuted },
})
