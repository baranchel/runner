import { StyleSheet, Text, View } from 'react-native'
import { font, shape } from '../utils/tokens'

/** Keeps the map's place on a friend's run: routes are not shared (yet). */
export function MapPlaceholder() {
  return (
    <View style={s.card}>
      <Text style={font.support}>Route map coming later</Text>
    </View>
  )
}

const s = StyleSheet.create({
  card: { ...shape.card, height: 160, alignItems: 'center', justifyContent: 'center' },
})
