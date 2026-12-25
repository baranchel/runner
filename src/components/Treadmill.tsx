// RA-77: takes the map's place on an indoor run. The Watch marks every "Indoor Run" the same way, so an indoor track says it too.
import { Platform, StyleSheet, Text, View } from 'react-native'
import { font, palette } from '../utils/tokens'
import { Icon } from './Icon'

// Apple added the treadmill symbol with iOS 18; an unknown symbol draws nothing.
const SYMBOL = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 18 ? 'figure.run.treadmill' : 'figure.run'

/** No `width` = as wide as its place. `card` = white, for the grey page. */
export function Treadmill({ width, height, radius = 10, card }: { width?: number; height: number; radius?: number; card?: boolean }) {
  return (
    <View style={[s.tile, card && { backgroundColor: palette.card }, { width, height, borderRadius: radius }]} accessible accessibilityLabel="Treadmill">
      <Icon name={SYMBOL} size={28} color={palette.inkSecondary} />
      {/* 84 pt on a run card: "Treadmill" is about 60 pt at 13 pt */}
      <Text style={font.caption} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Treadmill</Text>
    </View>
  )
}

const s = StyleSheet.create({
  tile: { backgroundColor: palette.fillSoft, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6 },
})
