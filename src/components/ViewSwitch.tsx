// First line of the Friends side: what is shown, and the button to the other view. Same place in the feed and the list.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { font, palette } from '../utils/tokens'
import { Icon } from './Icon'

export function ViewSwitch({ list, onPress }: { list: boolean; onPress: () => void }) {
  return (
    <View style={s.row}>
      <Text style={font.support}>{list ? 'People' : 'Latest runs'}</Text>
      <TouchableOpacity style={s.btn} activeOpacity={0.6} onPress={onPress} accessibilityRole="button" accessibilityLabel={list ? 'Show feed' : 'Show list of friends'}>
        <Icon name={list ? 'rectangle.grid.1x2' : 'list.bullet'} size={20} color={palette.runningStrong} />
      </TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },  // the symbol lines up with the cards
})
