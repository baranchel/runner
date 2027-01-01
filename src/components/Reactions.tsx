// Kudos and comments under someone else's run: feed, person page, friend's run, trainee's run. The thumbs-up is how kudos are given.
import { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import Animated from 'react-native-reanimated'
import { shownCount } from '../comments/comments'
import { feedKey, type FeedItem } from '../friends/friends'
import { useFriendsStore } from '../store/useFriendsStore'
import { font, palette } from '../utils/tokens'
import { Icon } from './Icon'
import { Sparks, thumbIn } from './Pop'

export function Reactions({ item, onKudos }: { item: Pick<FeedItem, 'owner' | 'id' | 'kudos' | 'mine' | 'comments'>; onKudos: () => void }) {
  const color = item.mine ? palette.runningStrong : palette.inkSecondary
  const [given, setGiven] = useState(0)   // RA-78: each time I give kudos here plays once; taking them back plays nothing
  const press = () => { if (!item.mine) setGiven(n => n + 1); onKudos() }
  const router = useRouter()
  const learned = useFriendsStore(s => s.commented[feedKey(item)])
  const comments = shownCount(item.comments, learned)
  const talk = () => {
    useFriendsStore.getState().openComments(item, item.comments ?? 0, comments)
    router.push(`/comments/${item.owner}/${item.id}`)
  }
  return (
    <View style={s.row}>
      <TouchableOpacity style={s.btn} activeOpacity={0.6} onPress={press} accessibilityRole="button"
        accessibilityLabel={`Kudos, ${item.kudos}`} accessibilityHint={item.mine ? 'Takes your kudos back' : 'Gives kudos'} accessibilityState={{ selected: item.mine }}>
        <View key={given}>
          <Animated.View entering={given ? thumbIn : undefined}><Icon name={item.mine ? 'hand.thumbsup.fill' : 'hand.thumbsup'} size={20} color={color} /></Animated.View>
          {given > 0 && <Sparks />}
        </View>
        {item.kudos > 0 && <Text style={[font.support, { fontWeight: '600', color }]}>{item.kudos}</Text>}
      </TouchableOpacity>
      <TouchableOpacity style={s.btn} activeOpacity={0.6} onPress={talk} accessibilityRole="button" accessibilityLabel={`Comments, ${comments}`}>
        <Icon name="bubble.left" size={20} color={palette.inkSecondary} />
        {comments > 0 && <Text style={[font.support, { fontWeight: '600', color: palette.inkSecondary }]}>{comments}</Text>}
      </TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, marginLeft: -10 },   // the symbols line up with the text above, their touch areas reach further
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 44, minHeight: 44, paddingHorizontal: 10 },
})
