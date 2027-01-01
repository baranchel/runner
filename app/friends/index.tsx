// RA-48: find someone by exact username and ask to be friends, or to coach them (RA-49). Requests I got are under the bell.
import { useCallback, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { sendCoachRequest } from '../../src/api/coach'
import { findUser, sendRequest } from '../../src/api/friends'
import { PersonRow, Small } from '../../src/components/Person'
import { reloadPeople } from '../../src/friends/endLinks'
import { askOnce } from '../../src/notify/native'
import { cleanUsername, validUsername, type Found } from '../../src/friends/friends'
import { useProfileStore } from '../../src/store/useProfileStore'
import { buttons, font, palette, shape } from '../../src/utils/tokens'

const NO_CONNECTION = 'Check your connection and try again.'

export default function AddPerson() {
  const router = useRouter()
  const me = useProfileStore(s => s.profile?.username)
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useFocusEffect(useCallback(() => { setFound(null); setNote(null) }, []))  // back from the sharing page: the result is out of date

  const find = async () => {
    if (busy || !validUsername(text)) return
    setBusy(true); setFound(null); setNote(null)
    const res = await findUser(text)
    setBusy(false)
    if (!res) setNote(`Couldn't search. ${NO_CONNECTION}`)
    else if (!res.data) setNote(`Nobody has the username @${text}.`)
    else if (res.data.relation === 'self') setNote("That's you.")
    else {
      setFound(res.data)  // someone who asked me: the card still offers Coach
      if (res.data.relation === 'received') { setNote(`${res.data.name} already asked you. Their request is under the bell.`); reloadPeople() }
    }
  }

  // My coach sees everything anyway, so there is nothing to choose: one tap (null = no choice).
  const addFriend = async (p: Found) => {
    if (!p.coachesMe) return router.push({ pathname: '/friends/[id]', params: { id: p.id, mode: 'send', name: p.name, photo: p.photo ?? '', username: p.username ?? '' } })
    if (busy) return
    setBusy(true)
    const res = await sendRequest(p.id, null)
    setBusy(false)
    if (!res) return Alert.alert("Couldn't send", NO_CONNECTION)
    setFound({ ...p, relation: res.data })
    reloadPeople()
    askOnce()
  }

  // RA-49: ask to coach someone found by username; they approve or decline.
  const askToCoach = (p: Found) => Alert.alert(`Coach ${p.name}?`, `Once ${p.name.split(' ')[0]} approves, you'll see all their runs. You share nothing.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Send request', onPress: async () => {
      const res = await sendCoachRequest(p.id)
      if (!res) return Alert.alert("Couldn't send", NO_CONNECTION)
      setFound({ ...p, coaching: res.data })
      reloadPeople()
      askOnce()
    } },
  ])

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="automatic">
      {me && <Text style={font.caption}>Your username is @{me}. Others need it to find you.</Text>}
      <View style={s.search}>
        <TextInput style={s.input} value={text} onChangeText={t => { setText(cleanUsername(t)); setFound(null); setNote(null) }}
          onSubmitEditing={find} placeholder="Exact username" placeholderTextColor={palette.inkTertiary}
          autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
        <TouchableOpacity style={[buttons.primary, !validUsername(text) && { opacity: 0.5 }]} onPress={find}
          disabled={!validUsername(text) || busy} activeOpacity={0.82}>
          <Text style={buttons.primaryText}>Find</Text>
        </TouchableOpacity>
      </View>
      {note && <Text style={font.caption}>{note}</Text>}
      {found && (
        <View style={s.card}>
          <PersonRow name={found.name} photo={found.photo} sub={found.username ? `@${found.username}` : null}>
            {found.relation === 'none' && <Small label="Add friend" onPress={() => addFriend(found)} main />}
            {found.relation === 'sent' && <Text style={font.caption}>Request sent</Text>}
            {found.relation === 'friend' && <Text style={font.caption}>Already friends</Text>}
          </PersonRow>
          <View style={s.actions}>
            {found.coaching === 'none' && <Small label="Coach" onPress={() => askToCoach(found)} />}
            {found.coaching === 'sent' && <Text style={font.caption}>Coach request sent</Text>}
            {found.coaching === 'coach' && <Text style={font.caption}>Your trainee</Text>}
          </View>
        </View>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12, gap: 20 },
  search:  { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input:   { ...shape.field, flex: 1 },
  card:    { ...shape.card, gap: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
