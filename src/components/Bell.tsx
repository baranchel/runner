// The bell in the People bar. Drawn here and not as a toolbar symbol: those have one colour, and the dot has to be red to be seen.
import { StyleSheet, TouchableOpacity, View } from 'react-native'
import { palette } from '../utils/tokens'
import { Icon } from './Icon'
import { DOT } from './TabDot'

export function Bell({ news, onPress }: { news: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.btn} activeOpacity={0.6} hitSlop={4} onPress={onPress} accessibilityRole="button"
      accessibilityLabel={news ? 'Waiting for you, something new' : 'Waiting for you'}>
      <Icon name="bell" size={22} color={palette.ink} />
      {news && <View style={s.dot} />}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  btn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },   // the same with and without the dot, so the bar never moves
  dot: { position: 'absolute', top: 6, right: 7, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: palette.danger },
})
