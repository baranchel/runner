// RA-48: what one person sees of my runs. mode: send = before asking, approve = answering their request, edit = a friend (saves per tap).
import { useState } from 'react'
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { approveRequest, removeFriend, sendRequest } from '../../src/api/friends'
import { PersonRow } from '../../src/components/Person'
import { DEFAULT_SHARES, SHARE_LABEL, SHARES, toggleShare, type Share } from '../../src/friends/friends'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { buttons, colors, fonts } from '../../src/utils/tokens'

const failed = () => Alert.alert("Couldn't save", 'Check your connection and try again.')

export default function FriendSharing() {
  const router = useRouter()
  const { id, mode, name, username } = useLocalSearchParams<{ id: string; mode: 'send' | 'approve' | 'edit'; name: string; username: string }>()
  const navigation = useNavigation()
  const { home, refresh, saveShares } = useFriendsStore()
  const friend = home?.friends.find(l => l.person.id === id)
  const [picked, setPicked] = useState<Share[]>(DEFAULT_SHARES)  // send / approve: chosen here, sent with the button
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
    const res = mode === 'send' ? await sendRequest(id, shares) : await approveRequest(id, shares)
    setBusy(false)
    if (!res) return failed()
    refresh()
    if (res.data === 'received') Alert.alert(`${first} already asked you`, 'Their request is waiting on the Friends screen.')
    else if (res.data === false) Alert.alert('Request not there any more', `${first} cancelled it.`)
    leave()
  }

  const remove = () => Alert.alert(`Remove ${name}?`, "You won't see each other's runs any more, and kudos between you are deleted.", [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      if (!(await removeFriend(id))) return failed()
      refresh()
      leave()
    } },
  ])

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={s.content}>
        <TouchableOpacity onPress={() => router.back()} style={s.back} activeOpacity={0.7} accessibilityLabel="Back">
          <Text style={s.backIcon}>‹</Text>
        </TouchableOpacity>
        <PersonRow name={name} sub={username ? `@${username}` : null} />
        <Text style={s.title}>What {first} sees</Text>
        <Text style={s.hint}>Always shared: date, distance, time and pace. This is about all your runs, past ones too.</Text>

        <View style={s.group}>
          {SHARES.map((x, i) => (
            <View key={x} style={[s.row, i > 0 && s.line]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.rowText}>{SHARE_LABEL[x]}</Text>
                {x === 'map' && <Text style={s.hint}>Maps are coming later. We'll ask you again before showing any route.</Text>}
              </View>
              <Switch value={shares.includes(x)} onValueChange={() => flip(x)} disabled={busy} accessibilityLabel={SHARE_LABEL[x]}
                trackColor={{ true: colors.lime, false: colors.bgElevated }} thumbColor={shares.includes(x) ? colors.ink : colors.textPrimary} />
            </View>
          ))}
        </View>

        {mode === 'edit' ? (
          <TouchableOpacity onPress={remove} activeOpacity={0.7} style={s.remove}><Text style={s.removeText}>Remove friend</Text></TouchableOpacity>
        ) : (
          <TouchableOpacity style={[buttons.primary, s.cta, busy && { opacity: 0.5 }]} onPress={submit} disabled={busy} activeOpacity={0.82}>
            <Text style={[buttons.primaryText, { fontSize: 15 }]}>{mode === 'send' ? 'Send request' : 'Approve'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  safe:     { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32, gap: 14 },
  back:     { width: 46, height: 44, borderRadius: 15, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontFamily: fonts.body, fontSize: 28, lineHeight: 30, color: colors.textPrimary, marginTop: -3 },
  title:    { fontFamily: fonts.body, fontSize: 22, fontWeight: '600', color: colors.textPrimary, marginTop: 6 },
  hint:     { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.textDim },
  group:    { backgroundColor: colors.bgSurface, borderRadius: 18, paddingHorizontal: 14 },
  row:      { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 52 },
  line:     { borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  rowText:  { fontFamily: fonts.body, fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  cta:      { paddingVertical: 15 },
  remove:     { alignItems: 'center', paddingVertical: 14 },
  removeText: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.danger },
})
