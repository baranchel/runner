// Kudos and comments under the numbers of my own run (Bar, 2027-01-02): a symbol, the last two people, and how many more.
// Asked each time the run shows, so it is right after answering. Offline or none → no line.
import { useCallback, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { runComments } from '../api/comments'
import { runKudos } from '../api/friends'
import { facesOf, type Faces } from '../comments/comments'
import { useFriendsStore } from '../store/useFriendsStore'
import { font, palette } from '../utils/tokens'
import { Icon, type IconName } from './Icon'
import { Face } from './Person'

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function MyReactions({ id }: { id: string }) {
  const router = useRouter()
  const [kudos, setKudos] = useState<Faces | null>(null), [comments, setComments] = useState<Faces | null>(null)
  useFocusEffect(useCallback(() => {
    let on = true
    const { setMine } = useFriendsStore.getState()
    runKudos(id).then(res => { if (on && res) { setKudos(facesOf(res.data)); setMine('kudos', id, res.data.length) } })
    runComments(null, id).then(res => {
      if (!on || !res) return
      const list = res.data?.comments ?? []
      // the others first: my own answers say nothing new
      setComments(facesOf([...list.filter(c => c.mine), ...list.filter(c => !c.mine)].map(c => c.person)))
      setMine('comments', id, list.length)
    })
    return () => { on = false }
  }, [id]))
  if (!kudos?.n && !comments?.n) return null
  return (
    <View style={s.row}>
      {!!kudos?.n && <Part icon="hand.thumbsup" faces={kudos} says={`${kudos.n} kudos`} hint="Shows who" onPress={() => router.push(`/kudos/${id}`)} />}
      {!!comments?.n && <Part icon="bubble.left" faces={comments} says={count(comments.n, 'comment')} hint="Opens the comments" onPress={() => router.push(`/comments/me/${id}`)} />}
    </View>
  )
}

function Part({ icon, faces, says, hint, onPress }: { icon: IconName; faces: Faces; says: string; hint: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.part} activeOpacity={0.6} onPress={onPress} accessibilityRole="button" accessibilityLabel={says} accessibilityHint={hint}>
      <Icon name={icon} size={20} color={palette.ink} />
      <View style={s.faces}>
        {faces.shown.map((p, i) => <View key={p.id} style={[s.face, i > 0 && s.over]}><Face name={p.name} photo={p.photo} size={26} /></View>)}
      </View>
      {faces.more > 0 && <Text style={s.more} maxFontSizeMultiplier={1.5}>+{faces.more}</Text>}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  row:   { flexDirection: 'row' },
  part:  { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  faces: { flexDirection: 'row' },
  face:  { borderRadius: 15, borderWidth: 2, borderColor: palette.page },
  over:  { marginLeft: -10 },
  more:  { ...font.support, fontWeight: '600', color: palette.ink },
})
