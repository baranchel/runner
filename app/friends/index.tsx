// RA-48: find someone by exact username, requests in both directions, my friends. RA-49: coach requests and my coaches.
import { useCallback, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { approveCoach, removeCoaching, sendCoachRequest } from '../../src/api/coach'
import { findUser, removeFriend } from '../../src/api/friends'
import { PersonRow } from '../../src/components/Person'
import { SwipeToRemove } from '../../src/components/SwipeToRemove'
import { cleanUsername, sharesText, validUsername, type Found, type Person } from '../../src/friends/friends'
import { useAuthStore } from '../../src/store/useAuthStore'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useProfileStore } from '../../src/store/useProfileStore'
import { buttons, colors, fonts } from '../../src/utils/tokens'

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
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} style={s.back} activeOpacity={0.7} accessibilityLabel="Back">
            <Text style={s.backIcon}>‹</Text>
          </TouchableOpacity>
          <Text style={s.title}>Friends</Text>
        </View>
        {me && <Text style={s.hint}>Your username is @{me}. Friends need it to find you.</Text>}

        <View style={s.search}>
          <TextInput style={s.input} value={text} onChangeText={t => { setText(cleanUsername(t)); setFound(null); setNote(null) }}
            onSubmitEditing={find} placeholder="Exact username" placeholderTextColor={colors.textGhost}
            autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
          <TouchableOpacity style={[buttons.primary, !validUsername(text) && { opacity: 0.5 }]} onPress={find}
            disabled={!validUsername(text) || busy} activeOpacity={0.82}>
            <Text style={buttons.primaryText}>Find</Text>
          </TouchableOpacity>
        </View>
        {note && <Text style={s.hint}>{note}</Text>}
        {found && (
          <View style={s.card}>
            <PersonRow name={found.name} sub={at(found)}>
              {found.relation === 'none' && <Small label="Add friend" onPress={() => open(found, 'send')} main />}
              {found.relation === 'sent' && <Text style={s.hint}>Request sent</Text>}
              {found.relation === 'friend' && <Text style={s.hint}>Already friends</Text>}
            </PersonRow>
            <View style={s.actions}>
              {found.coaching === 'none' && <Small label="Coach" onPress={() => askToCoach(found)} />}
              {found.coaching === 'sent' && <Text style={s.hint}>Coach request sent</Text>}
              {found.coaching === 'coach' && <Text style={s.hint}>Your trainee</Text>}
            </View>
          </View>
        )}

        {!!(home?.received.length || coach?.received.length) && <Text style={s.label}>WAITING FOR YOU</Text>}
        {coach?.received.map(p => (
          <View key={`coach-${p.id}`} style={s.card}>
            <PersonRow name={p.name} sub={at(p)} />
            <Text style={s.hint}>{p.name.split(' ')[0]} wants to coach you. {COACH_SEES}</Text>
            <View style={s.actions}>
              <Small label="Approve" onPress={() => approve(p)} main />
              <Small label="Decline" onPress={() => { if (myId) endCoaching(p.id, myId) }} />
            </View>
          </View>
        ))}
        {home?.received.map(l => (
          <View key={l.person.id} style={s.card}>
            <PersonRow name={l.person.name} sub={at(l.person)} />
            <Text style={s.hint}>You will see: {sharesText(l.shares)}.</Text>
            <View style={s.actions}>
              <Small label="Approve" onPress={() => open(l.person, 'approve')} main />
              <Small label="Decline" onPress={() => remove(l.person)} />
            </View>
          </View>
        ))}

        {!!(home?.sent.length || coach?.sent.length) && <Text style={s.label}>SENT</Text>}
        {coach?.sent.map(p => (
          <View key={`coach-${p.id}`} style={s.card}>
            <PersonRow name={p.name} sub={['Coach request', at(p)].filter(Boolean).join(' · ')}>
              <Small label="Cancel" onPress={() => { if (myId) endCoaching(myId, p.id) }} />
            </PersonRow>
          </View>
        ))}
        {home?.sent.map(l => (
          <View key={l.person.id} style={s.card}>
            <PersonRow name={l.person.name} sub={at(l.person)}><Small label="Cancel" onPress={() => remove(l.person)} /></PersonRow>
          </View>
        ))}

        {!!coach?.coaches.length && <Text style={s.label}>{coach.coaches.length === 1 ? 'YOUR COACH' : 'YOUR COACHES'}</Text>}
        {coach?.coaches.map(p => (
          <SwipeToRemove key={`coach-${p.id}`} label="Remove" radius={18} ask={close => removeCoach(p, close)}>
            <View style={s.card}>
              <PersonRow name={p.name} sub={at(p)} />
              <Text style={s.hint}>{COACH_SEES}</Text>
            </View>
          </SwipeToRemove>
        ))}

        {!!home?.friends.length && <Text style={s.label}>YOUR FRIENDS</Text>}
        {home?.friends.map(l => (
          <SwipeToRemove key={l.person.id} label="Remove" radius={18} ask={close => removeFriendRow(l.person, close)}>
            <TouchableOpacity style={s.card} activeOpacity={0.7} onPress={() => open(l.person, 'edit')}>
              <PersonRow name={l.person.name} sub={at(l.person)}><Text style={s.chevron}>›</Text></PersonRow>
            </TouchableOpacity>
          </SwipeToRemove>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

function Small({ label, onPress, main }: { label: string; onPress: () => void; main?: boolean }) {
  return (
    <TouchableOpacity style={main ? buttons.primary : buttons.outline} onPress={onPress} activeOpacity={0.8} hitSlop={6}>
      <Text style={main ? buttons.primaryText : buttons.outlineText}>{label}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  safe:     { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32, gap: 12 },
  header:   { flexDirection: 'row', alignItems: 'center', gap: 14 },
  back:     { width: 46, height: 44, borderRadius: 15, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontFamily: fonts.body, fontSize: 28, lineHeight: 30, color: colors.textPrimary, marginTop: -3 },
  title:    { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },
  hint:     { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.textDim },
  label:    { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', letterSpacing: 0.4, color: colors.textSecondary, marginTop: 10 },
  search:   { flexDirection: 'row', gap: 10 },
  input:    { flex: 1, backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderFocus, borderRadius: 12,
              paddingVertical: 11, paddingHorizontal: 14, color: colors.textPrimary, fontFamily: fonts.body, fontSize: 14 },
  card:     { backgroundColor: colors.bgSurface, borderRadius: 18, padding: 14, gap: 12 },
  actions:  { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chevron:  { fontSize: 20, color: colors.textGhost },
})
