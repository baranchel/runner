// RA-48 / RA-76: find people while typing a part of their username. A tap opens their profile.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { searchUsers } from '../../src/api/friends'
import { Icon } from '../../src/components/Icon'
import { Face, PeopleBones } from '../../src/components/Person'
import { Skeleton } from '../../src/components/Skeleton'
import { Group } from '../../src/components/ui'
import { cleanUsername, linkText, matchParts, MIN_SEARCH, type Found } from '../../src/friends/friends'
import { useProfileStore } from '../../src/store/useProfileStore'
import { font, palette, shape } from '../../src/utils/tokens'

const WAIT_MS = 200   // not a question to the server for every letter of a fast typist

export default function FindPeople() {
  const router = useRouter()
  const me = useProfileStore(s => s.profile?.username)
  const [text, setText] = useState('')
  const [got, setGot] = useState<{ q: string; list: Found[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const turn = useRef(0), now = useRef(text)   // turn: an answer to an older text is dropped
  now.current = text

  const search = async (q: string) => {
    const t = ++turn.current
    const res = await searchUsers(q)
    if (t !== turn.current) return
    setFailed(!res)
    if (res) setGot({ q, list: res.data })
  }
  const long = text.length >= MIN_SEARCH
  useEffect(() => {
    turn.current++
    if (!long) { setGot(null); setFailed(false); return }
    const t = setTimeout(() => search(text), WAIT_MS)
    return () => clearTimeout(t)
  }, [text])
  // back from someone's page: a request may have been sent or answered there
  useFocusEffect(useCallback(() => { if (now.current.length >= MIN_SEARCH) search(now.current) }, []))

  // until the answer is there: those of the last one that still match, so the list doesn't blink
  const list = long ? got?.list.filter(p => p.username?.includes(text)) ?? null : null
  const waiting = long && !failed && got?.q !== text

  // friends and trainees too: what isn't there yet (coaching a friend, befriending a trainee) is offered only on the profile
  const open = (p: Found) => router.push({ pathname: '/friends/profile', params: { id: p.id, name: p.name, username: p.username ?? '', photo: p.photo ?? '' } })

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="automatic">
      <View style={s.search}>
        <Icon name="magnifyingglass" size={17} color={palette.inkSecondary} />
        <TextInput style={s.input} value={text} onChangeText={t => setText(cleanUsername(t))} autoFocus placeholder="Username" placeholderTextColor={palette.inkTertiary}
          autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="search" onSubmitEditing={() => { if (long) search(text) }} clearButtonMode="while-editing" accessibilityLabel="Username" />
      </View>
      {!long && <Text style={s.hint}>{me ? `Type a part of their username. Yours is @${me}.` : 'Type a part of their username.'}</Text>}
      {failed && long && <Text style={font.caption}>Couldn't search. Check your connection and type again.</Text>}
      {list && list.length > 0 && (
        <Group inset={72}>
          {list.map(p => {
            const [before, match, after] = matchParts(p.username ?? '', text), state = linkText(p)
            return (
              <TouchableOpacity key={p.id} style={s.row} activeOpacity={0.6} onPress={() => open(p)} accessibilityRole="button" accessibilityLabel={[p.username, p.name, state].filter(Boolean).join(', ')}>
                <Face name={p.name} photo={p.photo} size={44} />
                <View style={s.who}>
                  <Text style={font.bodyStrong} numberOfLines={1}>{before}<Text style={{ color: palette.runningStrong }}>{match}</Text>{after}</Text>
                  <Text style={font.caption} numberOfLines={1}>{p.name}</Text>
                </View>
                {state && <Text style={[font.caption, s.state]} numberOfLines={2}>{state}</Text>}
              </TouchableOpacity>
            )
          })}
        </Group>
      )}
      {waiting && !list?.length && <Skeleton><PeopleBones n={3} inset={72} row={s.row} /></Skeleton>}
      {!waiting && !failed && list?.length === 0 && <Text style={s.hint}>Nobody has “{text}” in their username.</Text>}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12, gap: 16 },
  search:  { ...shape.field, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0, paddingHorizontal: 12 },
  input:   { ...font.body, flex: 1, minHeight: 46 },
  hint:    { ...font.support, textAlign: 'center', marginTop: 24, paddingHorizontal: 20 },
  row:     { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, minHeight: 64 },
  who:     { flex: 1, gap: 2 },
  state:   { maxWidth: 120, textAlign: 'right' },
})
