// Who someone is: photo, name, username, and the two ways to connect, each with what it means. A friend or trainee gets a link to their own page.
// Opened from the search, a request under the bell and the requests I sent. Nothing about their runs is asked for.
import { useCallback, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import Animated from 'react-native-reanimated'
import { sendCoachRequest } from '../../src/api/coach'
import { approveRequest, findUser, sendRequest } from '../../src/api/friends'
import { Answers, Big, Undo } from '../../src/components/Answers'
import { PersonTop, usePersonScroll } from '../../src/components/Person'
import { Bone, Skeleton } from '../../src/components/Skeleton'
import { approve } from '../../src/friends/approve'
import { cancelCoachRequest, dropFriendRequest, reloadPeople } from '../../src/friends/endLinks'
import type { Found } from '../../src/friends/friends'
import { askOnce } from '../../src/notify/native'
import { font, shape } from '../../src/utils/tokens'
import { useUndo } from '../../src/utils/useUndo'

const ONE = ['no'], NONE: string[] = []
const offline = () => Alert.alert("Couldn't save", 'Check your connection and try again.')

export default function Profile() {
  const router = useRouter()
  const { id, name, username, photo } = useLocalSearchParams<{ id: string; name: string; username: string; photo: string }>()
  const [p, setP] = useState<Found | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'gone'>('loading')
  const [busy, setBusy] = useState(false)
  const { stages, later, undo } = useUndo(p?.relation === 'received' ? ONE : NONE)
  const { onScroll, scrolled, under } = usePersonScroll()
  const turn = useRef(0)
  const who = { id, name: p?.name ?? name, username, photo: p?.photo ?? photo }, first = who.name.split(' ')[0]

  /** How we are connected right now; null = couldn't ask, or they are gone (the page says it). */
  const ask = async (): Promise<Found | null> => {
    const t = ++turn.current
    const res = await findUser(username)
    if (t !== turn.current) return null
    if (!res) { setState(s => (s === 'ready' ? s : 'failed')); return null }
    const same = res.data?.id === id ? res.data : null   // the name can belong to someone else by now
    setP(same)
    setState(same ? 'ready' : 'gone')
    return same
  }
  useFocusEffect(useCallback(() => { ask() }, [username]))   // also back from the page that asks what they may see

  /** One change at a time; afterwards the buttons show what the server says. */
  const act = async (go: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    await go()
    await ask()
    setBusy(false)
  }
  const sharing = (mode: 'send' | 'approve') => router.push({ pathname: '/friends/[id]', params: { ...who, mode } })
  const sent = (res: unknown) => { if (!res) return offline(); reloadPeople(); askOnce() }
  // my coach sees everything anyway, so there is nothing to choose (null)
  const add = (x: Found) => (x.coachesMe ? act(async () => sent(await sendRequest(id, null))) : sharing('send'))
  const accept = (x: Found) => (x.coachesMe ? act(() => approve(x, () => approveRequest(id, null))) : sharing('approve'))
  // accepted meanwhile? Then this would end the friendship or coaching, not the request.
  const ifStill = (waits: (x: Found) => boolean, go: () => Promise<unknown>) => act(async () => {
    const now = await findUser(username)
    if (!now) return offline()
    if (now.data?.id === id && waits(now.data)) await go()
  })
  const takeBack = () => ifStill(x => x.relation === 'sent', () => dropFriendRequest(id))
  const takeBackCoach = () => ifStill(x => x.coaching === 'sent', () => cancelCoachRequest(id))

  return (
    <>
      <Stack.Screen options={{ title: under ? who.name : '' }} />
      <Animated.ScrollView onScroll={onScroll} style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
        <PersonTop name={who.name} photo={who.photo} username={username} role={p?.coachesMe ? 'Your coach' : undefined} scrolled={scrolled} />
        {state === 'failed' && <Text style={[font.support, s.center]} onPress={ask}>Couldn't load this page. Check your connection, then tap to try again.</Text>}
        {state === 'gone' && <Text style={[font.support, s.center]}>This person isn't in Soleprint any more.</Text>}
        {state === 'loading' && !p && (
          <Skeleton style={s.bones}>
            {[0, 1].map(i => <View key={i} style={s.card}><Bone text={font.bodyStrong} w={90} /><Bone text={font.support} /><Bone h={46} r={10} style={s.gap} /></View>)}
          </Skeleton>
        )}
        {p && (
          <>
            <View style={s.card}>
              <Text style={font.bodyStrong} accessibilityRole="header">{p.relation === 'received' ? `${first} wants to be your friend` : p.relation === 'friend' ? 'You are friends' : 'Friends'}</Text>
              <Text style={font.support}>{p.relation === 'friend' ? `${first}'s runs are on their page.`
                : p.coachesMe ? `You see each other's runs. ${first} coaches you and sees all of yours already.` : `You see each other's runs. You choose what ${first} sees.`}</Text>
              <View style={s.gap}>
                {stages.no === 'undo' ? <Undo text="Request declined" onUndo={() => undo('no')} />
                  : p.relation === 'received' ? (
                    <Answers>
                      <Big look="quiet" label="Decline" disabled={busy || stages.no === 'sent'} onPress={() => later('no', async () => { const ok = await dropFriendRequest(id); await ask(); return ok })} />
                      <Big look="main" label="Accept" disabled={busy || stages.no === 'sent'} onPress={() => accept(p)} />
                    </Answers>
                  ) : (
                    <Answers>
                      {p.relation === 'friend' ? <Big look="quiet" label={`Open ${first}'s page`} onPress={() => router.replace({ pathname: '/person/[id]', params: who })} />
                        : p.relation === 'sent' ? <Big look="quiet" icon="checkmark" label="Requested" hint="Takes the request back" disabled={busy} onPress={takeBack} />
                        : <Big look="main" label="Add friend" disabled={busy} onPress={() => add(p)} />}
                    </Answers>
                  )}
              </View>
            </View>
            <View style={s.card}>
              <Text style={font.bodyStrong} accessibilityRole="header">{p.coaching === 'coach' ? `You coach ${first}` : 'Coach'}</Text>
              <Text style={font.support}>{p.coaching === 'coach' ? 'You see all their runs.' : `You see all of ${first}'s runs and can set targets. ${first} sees nothing of yours because of it.`}</Text>
              <View style={s.gap}>
                <Answers>
                  {p.coaching === 'coach' ? <Big look="quiet" label="Open their runs" onPress={() => router.replace({ pathname: '/trainee/[tid]', params: { tid: id, name: who.name, username, photo: who.photo } })} />
                    : p.coaching === 'sent' ? <Big look="quiet" icon="checkmark" label="Requested" hint="Takes the request back" disabled={busy} onPress={takeBackCoach} />
                    : <Big look="quiet" label={`Ask to coach ${first}`} disabled={busy} onPress={() => act(async () => sent(await sendCoachRequest(id)))} />}
                </Answers>
              </View>
            </View>
            {p.coachesMe && p.relation !== 'friend' && (
              <Answers><Big look="card" label={`Open ${first}'s page`} onPress={() => router.replace({ pathname: '/person/[id]', params: who })} /></Answers>
            )}
          </>
        )}
      </Animated.ScrollView>
    </>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 4 },
  card:    { ...shape.card, gap: 4 },
  bones:   { gap: 12 },
  gap:     { marginTop: 10 },
  center:  { textAlign: 'center', marginTop: 16, paddingHorizontal: 20 },
})
