// RA-48: what one person sees of my runs. mode: send = before asking, approve = answering their request, edit = a friend (saves per tap),
// choose = they stopped coaching me and see nothing until I save, coach = a friend who coaches me: nothing to choose.
import { useState } from 'react'
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { approveRequest, removeFriend, sendRequest } from '../../src/api/friends'
import { PersonRow } from '../../src/components/Person'
import { DEFAULT_SHARES, removeFriendText, SHARE_LABEL, SHARES, toggleShare, type Share } from '../../src/friends/friends'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { Group, Section } from '../../src/components/ui'
import { buttons, font, palette, shape } from '../../src/utils/tokens'

const failed = () => Alert.alert("Couldn't save", 'Check your connection and try again.')

export default function FriendSharing() {
  const router = useRouter()
  const { id, mode, name, username } = useLocalSearchParams<{ id: string; mode: 'send' | 'approve' | 'edit' | 'choose' | 'coach'; name: string; username: string }>()
  const navigation = useNavigation()
  const { home, refresh, saveShares } = useFriendsStore()
  const friend = home?.friends.find(l => l.person.id === id)
  const [picked, setPicked] = useState<Share[]>(DEFAULT_SHARES)  // send / approve / choose: chosen here, sent with the button
  const shares = mode === 'edit' ? friend?.shares ?? [] : picked
  const [busy, setBusy] = useState(false)
  const leave = () => { if (navigation.isFocused()) router.back() }  // the user may have gone back while the answer was on its way
  const first = name.split(' ')[0]

  const flip = async (x: Share) => {
    if (busy) return
    const next = toggleShare(shares, x)
    if (mode !== 'edit') return setPicked(next)
    if (!friend) return  // not a friend any more
    setBusy(true)
    const ok = await saveShares(id, next)
    setBusy(false)
    if (!ok) failed()
  }

  const submit = async () => {
    if (busy) return
    setBusy(true)
    if (mode === 'choose') {
      const ok = await saveShares(id, shares)
      setBusy(false)
      if (ok) return leave()
      // refused and home read again: they ended the friendship meanwhile
      if (useFriendsStore.getState().home?.friends.some(l => l.person.id === id)) return failed()
      Alert.alert(`You and ${first} aren't friends any more`)
      return leave()
    }
    const res = mode === 'send' ? await sendRequest(id, shares) : await approveRequest(id, shares)
    setBusy(false)
    if (!res) return failed()
    refresh()
    if (res.data === 'received') Alert.alert(`${first} already asked you`, 'Their request is waiting on the Friends screen.')
    else if (res.data === false) Alert.alert('Request not there any more', `${first} cancelled it.`)
    leave()
  }

  const remove = () => Alert.alert(`Remove ${name}?`, removeFriendText({ person: { id, name, username }, coachesMe: !!friend?.coachesMe, coachedByMe: !!friend?.coachedByMe }), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      if (!(await removeFriend(id))) return failed()
      refresh()
      leave()
    } },
  ])

  return (
    <ScrollView style={s.safe} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
        <PersonRow name={name} sub={username ? `@${username}` : null} />
        <Section title={`What ${first} sees`} />
        {mode === 'coach' ? (
          <Text style={font.support}>{first} is your coach and sees all your runs. If that ends, you choose what {first} sees as a friend.</Text>
        ) : (
          <Text style={font.caption}>Always shared: date, distance, time and pace. This is about all your runs, past ones too.</Text>
        )}
        {mode === 'choose' && <Text style={font.caption}>{first} sees none of your runs until you save.</Text>}

        {mode !== 'coach' && <Group>
          {SHARES.map(x => (
            <View key={x} style={s.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={font.body}>{SHARE_LABEL[x]}</Text>
                {x === 'map' && <Text style={font.caption}>Maps are coming later. We'll ask you again before showing any route.</Text>}
              </View>
              <Switch value={shares.includes(x)} onValueChange={() => flip(x)} disabled={busy} accessibilityLabel={SHARE_LABEL[x]}
                trackColor={{ true: palette.running, false: palette.fill }} ios_backgroundColor={palette.fill} />
            </View>
          ))}
        </Group>}

        {(mode === 'send' || mode === 'approve' || mode === 'choose') && (
          <TouchableOpacity style={[buttons.primary, s.cta, busy && { opacity: 0.5 }]} onPress={submit} disabled={busy} activeOpacity={0.82}>
            <Text style={buttons.primaryText}>{mode === 'send' ? 'Send request' : mode === 'approve' ? 'Approve' : 'Save'}</Text>
          </TouchableOpacity>
        )}
        {(mode === 'edit' || mode === 'choose' || mode === 'coach') && (
          <TouchableOpacity onPress={remove} activeOpacity={0.7} style={s.remove}><Text style={s.removeText}>Remove friend</Text></TouchableOpacity>
        )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  safe:     shape.screen,
  content:  { ...shape.content, paddingTop: 12 },
  row:      { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, minHeight: 52 },
  cta:      { paddingVertical: 15 },
  remove:     { alignItems: 'center', paddingVertical: 14 },
  removeText: { ...font.link, color: palette.danger },
})
