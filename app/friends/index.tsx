// RA-48: find someone by exact username, requests in both directions, my friends. RA-49: coach requests and my coaches.
import { useCallback, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { approveCoach, removeCoaching, sendCoachRequest } from '../../src/api/coach'
import { findUser, removeFriend } from '../../src/api/friends'
import { PersonRow } from '../../src/components/Person'
import { SwipeToRemove } from '../../src/components/SwipeToRemove'
import { cleanUsername, sharesText, validUsername, type Found, type Person } from '../../src/friends/friends'
import { useAuthStore } from '../../src/store/useAuthStore'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useProfileStore } from '../../src/store/useProfileStore'
import { Chevron, Group } from '../../src/components/ui'
import { buttons, font, palette, shape } from '../../src/utils/tokens'

const at = (p: Person) => (p.username ? `@${p.username}` : null)
const NO_CONNECTION = 'Check your connection and try again.'
const COACH_SEES = 'A coach sees all your runs: charts, splits, heart rate, notes, shoe. Never your Apple Health data.'

export default function Friends() {
  const router = useRouter()
  const me = useProfileStore(s => s.profile?.username)
  const { home, loadHome, refresh } = useFriendsStore()
  const myId = useAuthStore(s => s.session?.user.id)
  const coach = useCoachStore(s => s.home)
  const loadCoach = useCoachStore(s => s.loadHome)
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useFocusEffect(useCallback(() => { loadHome(); loadCoach(); setFound(null); setNote(null) }, []))

  const find = async () => {
    if (busy || !validUsername(text)) return
    setBusy(true); setFound(null); setNote(null)
    const res = await findUser(text)
    setBusy(false)
    if (!res) setNote(`Couldn't search. ${NO_CONNECTION}`)
    else if (!res.data) setNote(`Nobody has the username @${text}.`)
    else if (res.data.relation === 'self') setNote("That's you.")
    else if (res.data.relation === 'received') {  // shown under Waiting for you, with what they share and Decline
      setNote(`${res.data.name} already asked you. Their request is waiting below.`)
      setFound(res.data)  // the card still offers Coach (RA-49); no Add friend for this relation
      loadHome()
    } else setFound(res.data)
  }

  const open = (p: Person, mode: 'send' | 'approve' | 'edit') =>
    router.push({ pathname: '/friends/[id]', params: { id: p.id, mode, name: p.name, username: p.username ?? '' } })

  // RA-49: ask to coach someone found by username; they approve or decline.
  const askToCoach = (p: Found) => Alert.alert(`Coach ${p.name}?`, `Once ${p.name.split(' ')[0]} approves, you'll see all their runs. You share nothing.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Send request', onPress: async () => {
      const res = await sendCoachRequest(p.id)
      if (!res) return Alert.alert("Couldn't send", NO_CONNECTION)
      setFound({ ...p, coaching: res.data })
      loadCoach()
    } },
  ])

  // coach = who coaches, trainee = who is coached; decline, cancel and remove alike
  const endCoaching = async (coachId: string, traineeId: string) => {
    if (busy) return
    setBusy(true)
    const res = await removeCoaching(coachId, traineeId)
    setBusy(false)
    if (!res) return Alert.alert("Couldn't save", NO_CONNECTION)
    setFound(null)
    loadCoach()
  }

  const approve = async (p: Person) => {
    if (busy) return
    setBusy(true)
    const res = await approveCoach(p.id)
    setBusy(false)
    if (!res) return Alert.alert("Couldn't save", NO_CONNECTION)
    if (!res.data) Alert.alert('Request not there any more', `${p.name.split(' ')[0]} cancelled it.`)
    loadCoach()
  }

  // swipe a row left: close() slides it back when the user cancels or the save fails
  const removeCoach = (p: Person, close: () => void) => Alert.alert(`Remove ${p.name} as your coach?`, `${p.name.split(' ')[0]} won't see your runs any more.`, [
    { text: 'Cancel', style: 'cancel', onPress: close },
    { text: 'Remove', style: 'destructive', onPress: () => { if (myId) endCoaching(p.id, myId).then(close) } },
  ])

  const removeFriendRow = (p: Person, close: () => void) => Alert.alert(`Remove ${p.name}?`, "You won't see each other's runs any more, and kudos between you are deleted.", [
    { text: 'Cancel', style: 'cancel', onPress: close },
    { text: 'Remove', style: 'destructive', onPress: () => remove(p).then(close) },
  ])

  const remove = async (p: Person) => {
    if (busy) return
    setBusy(true)
    const res = await removeFriend(p.id)
    setBusy(false)
    if (!res) return Alert.alert("Couldn't save", NO_CONNECTION)
    setFound(null)
    refresh()
  }

  return (
    <ScrollView style={s.safe} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="automatic">
        {me && <Text style={font.caption}>Your username is @{me}. Friends need it to find you.</Text>}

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
            <PersonRow name={found.name} sub={at(found)}>
              {found.relation === 'none' && <Small label="Add friend" onPress={() => open(found, 'send')} main />}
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

        {!!(home?.received.length || coach?.received.length) && (
          <Group title="Waiting for you">
            {coach?.received.map(p => (
              <View key={`coach-${p.id}`} style={s.item}>
                <PersonRow name={p.name} sub={at(p)} />
                <Text style={font.caption}>{p.name.split(' ')[0]} wants to coach you. {COACH_SEES}</Text>
                <View style={s.actions}>
                  <Small label="Approve" onPress={() => approve(p)} main />
                  <Small label="Decline" onPress={() => { if (myId) endCoaching(p.id, myId) }} />
                </View>
              </View>
            ))}
            {home?.received.map(l => (
              <View key={l.person.id} style={s.item}>
                <PersonRow name={l.person.name} sub={at(l.person)} />
                <Text style={font.caption}>You will see: {sharesText(l.shares)}.</Text>
                <View style={s.actions}>
                  <Small label="Approve" onPress={() => open(l.person, 'approve')} main />
                  <Small label="Decline" onPress={() => remove(l.person)} />
                </View>
              </View>
            ))}
          </Group>
        )}

        {!!(home?.sent.length || coach?.sent.length) && (
          <Group title="Sent">
            {coach?.sent.map(p => (
              <View key={`coach-${p.id}`} style={s.item}>
                <PersonRow name={p.name} sub={['Coach request', at(p)].filter(Boolean).join(' · ')}>
                  <Small label="Cancel" onPress={() => { if (myId) endCoaching(myId, p.id) }} />
                </PersonRow>
              </View>
            ))}
            {home?.sent.map(l => (
              <View key={l.person.id} style={s.item}>
                <PersonRow name={l.person.name} sub={at(l.person)}><Small label="Cancel" onPress={() => remove(l.person)} /></PersonRow>
              </View>
            ))}
          </Group>
        )}

        {!!coach?.coaches.length && (
          <Group title={coach.coaches.length === 1 ? 'Your coach' : 'Your coaches'}>
            {coach.coaches.map(p => (
              <SwipeToRemove key={`coach-${p.id}`} label="Remove" radius={0} background={palette.card} ask={close => removeCoach(p, close)}>
                <View style={s.item}>
                  <PersonRow name={p.name} sub={at(p)} />
                  <Text style={font.caption}>{COACH_SEES}</Text>
                </View>
              </SwipeToRemove>
            ))}
          </Group>
        )}

        {!!home?.friends.length && (
          <Group title="Your friends">
            {home.friends.map(l => (
              <SwipeToRemove key={l.person.id} label="Remove" radius={0} background={palette.card} ask={close => removeFriendRow(l.person, close)}>
                <TouchableOpacity style={s.item} activeOpacity={0.7} onPress={() => open(l.person, 'edit')}>
                  <PersonRow name={l.person.name} sub={at(l.person)}><Chevron /></PersonRow>
                </TouchableOpacity>
              </SwipeToRemove>
            ))}
          </Group>
        )}
    </ScrollView>
  )
}

function Small({ label, onPress, main }: { label: string; onPress: () => void; main?: boolean }) {
  return (
    <TouchableOpacity style={main ? buttons.primary : buttons.link} onPress={onPress} activeOpacity={0.8} hitSlop={8}>
      <Text style={main ? buttons.primaryText : buttons.linkText}>{label}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  safe:     shape.screen,
  content:  { ...shape.content, paddingTop: 12, gap: 20 },
  search:   { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input:    { ...shape.field, flex: 1 },
  card:     { ...shape.card, gap: 12 },
  item:     { padding: 16, gap: 12 },
  actions:  { flexDirection: 'row', alignItems: 'center', gap: 12 },
})
