import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { buttons, font } from '../utils/tokens'

/** The Friends side before the first friend, in the feed and in the list. */
export function NoFriends() {
  const router = useRouter()
  return (
    <View style={s.empty}>
      <Text style={font.support}>Add a friend to see their runs here.</Text>
      <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push('/friends')}>
        <Text style={buttons.primaryText}>Add a friend</Text>
      </TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({ empty: { alignItems: 'center', gap: 14, marginTop: 40 } })
