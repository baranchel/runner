// The bell: everything that waits for the user. Coach and friend requests, what a former coach may see, who sees maps, targets from a coach, new comments and kudos.
import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router'
import { approveCoach } from '../../src/api/coach'
import { approveRequest } from '../../src/api/friends'
import { Answers, Big, Together, Undo } from '../../src/components/Answers'
import { openProfile } from '../../src/components/FriendsList'
import { COACH_SEES, PersonRow } from '../../src/components/Person'
import { Chevron, Group } from '../../src/components/ui'
import { declineCoach, dropFriendRequest, reloadPeople } from '../../src/friends/endLinks'
import { approve as answer } from '../../src/friends/approve'
import { kudosByRun, names, sharesText, toChoose, willSee, type Link, type NewKudos, type Person } from '../../src/friends/friends'
import { syncNow } from '../../src/db/sync'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
import { setByText, titleOf } from '../../src/targets/words'
import { fmtDate, fmtDistance } from '../../src/utils/format'
import { font, palette, shape } from '../../src/utils/tokens'
import { useUndo } from '../../src/utils/useUndo'

const at = (p: Person) => (p.username ? `@${p.username}` : null)
const first = (p: Person) => p.name.split(' ')[0]

export default function Waiting() {
  const router = useRouter()
  const { dist } = useUnits()
  const home = useFriendsStore(s => s.home)
  const homeFailed = useFriendsStore(s => s.homeFailed)
  const failed = useCoachStore(s => s.failed) || homeFailed
  const openedKudos = useFriendsStore(s => s.openedKudos)
  const coachRequests = useCoachStore(s => s.home?.received) ?? []
  const runs = useRunStore(s => s.runs)
  const [kudos, setKudos] = useState<NewKudos[]>([])  // seen as soon as they show here, so they are kept until the page closes
  const coaches = useCoachStore(s => s.home?.coaches) ?? []
  const targets = useTargets()
  const unseen = targets.filter(x => x.target.notice).map(x => ({ id: x.target.id, verb: x.target.notice === 'new' ? 'Set by' : 'Changed by' }))
  const [fresh, setFresh] = useState<typeof unseen>([])  // like the kudos: seen now, shown until the page closes
  const [synced, setSynced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  useFocusEffect(useCallback(() => { reloadPeople(); syncNow().then(() => setSynced(true)) }, []))  // targets come with the sync
  useEffect(() => {
    if (!home?.kudos.length) return
    setKudos(old => [...home.kudos, ...old])
    openedKudos()
  }, [home?.kudos])
  useEffect(() => {
    if (!unseen.length) return
    setFresh(old => [...unseen, ...old.filter(x => !unseen.some(n => n.id === x.id))])
    if (synced) useTargetStore.getState().noticed(unseen.map(x => x.id))  // not before: a newer change could be on its way
  }, [unseen.map(x => x.id).join(), synced])
  const openedComments = useFriendsStore(s => s.openedComments)
  const [comments, setComments] = useState<NewKudos[]>([])   // as the kudos: seen now, shown until the page closes
  useEffect(() => {
    const fresh = home?.comments
    if (!fresh?.length) return
    setComments(old => [...fresh, ...old])
    openedComments(fresh[0].createdAt, null)
  }, [home?.comments])
  const pull = async () => { setRefreshing(true); await Promise.all([reloadPeople(), syncNow()]); setRefreshing(false) }

  const open = (p: Person, mode: 'approve' | 'choose') =>
    router.push({ pathname: '/friends/[id]', params: { id: p.id, mode, name: p.name, photo: p.photo ?? '', username: p.username ?? '' } })
  const approve = async (p: Person, call: () => Promise<{ data: boolean } | null>) => {
    if (busy) return
    setBusy(true)
    await answer(p, call)
    setBusy(false)
  }
  // my coach sees everything anyway, so there is nothing to choose (null)
  const approveFriend = (l: Link) => (l.coachesMe ? approve(l.person, () => approveRequest(l.person.id, null)) : open(l.person, 'approve'))

  const received = home?.received ?? []
  const keys = [...coachRequests.map(p => `coach-${p.id}`), ...received.map(l => l.person.id)]
  const { stages, later, undo } = useUndo(keys)
  const requests = received.filter(l => stages[l.person.id] !== 'sent'), coachAsks = coachRequests.filter(p => stages[`coach-${p.id}`] !== 'sent')
  // Accepted while this page is open, here or on the page that asks what they may see: shown until it closes.
  const asked = useRef(new Set<string>())
  useEffect(() => { keys.forEach(k => asked.current.add(k)) }, [keys.join()])
  const back = useIsFocused()   // they come together in front of the user, not behind the other page
  const met = useRef(new Set<string>())   // shown once: they stay, also while another page opens over this one
  const show = (k: string) => asked.current.has(k) && (back || met.current.has(k))
  const newFriends = (home?.friends ?? []).filter(l => show(l.person.id)), newCoaches = coaches.filter(p => show(`coach-${p.id}`))
  useEffect(() => { if (back) { newFriends.forEach(l => met.current.add(l.person.id)); newCoaches.forEach(p => met.current.add(`coach-${p.id}`)) } })
  const openPerson = (p: Person) => router.push({ pathname: '/person/[id]', params: { id: p.id, name: p.name, photo: p.photo ?? '', username: p.username ?? '' } })

  const choices = toChoose(home?.friends ?? []), byRun = kudosByRun(kudos), talked = kudosByRun(comments)
  const newTargets = fresh.flatMap(n => { const t = targets.find(x => x.target.id === n.id); return t?.target.set_by ? [{ ...n, t }] : [] })
  const askMaps = !!home?.askMaps
  const empty = home && !askMaps && !coachAsks.length && !requests.length && !newFriends.length && !newCoaches.length && !choices.length && !newTargets.length && !byRun.length && !talked.length

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}>
      {failed && <Text style={font.caption}>Couldn't load what's new. Check your connection and pull down to try again.</Text>}
      {empty && !failed && <Text style={s.empty}>Nothing is waiting for you.</Text>}

      {newCoaches.map(p => <Together key={`coach-${p.id}`} name={p.name} photo={p.photo} title={`${first(p)} coaches you now`} sub={`${first(p)} sees all your runs`} onPress={() => openPerson(p)} />)}
      {newFriends.map(({ person: p, shares, coachesMe }) => (
        <Together key={p.id} name={p.name} photo={p.photo} title={`You and ${first(p)} are friends`} onPress={() => openPerson(p)}
          sub={coachesMe ? `${first(p)} sees all your runs, because ${first(p)} coaches you` : shares ? `${first(p)} sees: ${sharesText(shares)}` : `${first(p)} sees none of your runs yet`} />
      ))}

      {(coachAsks.length > 0 || requests.length > 0) && (
        <Group title="Requests">
          {coachAsks.map(p => (
            <View key={`coach-${p.id}`} style={s.item}>
              <PersonRow name={p.name} photo={p.photo} sub={at(p)} onPress={openProfile(p)} />
              <Text style={font.caption}>{first(p)} wants to coach you. {COACH_SEES}</Text>
              {stages[`coach-${p.id}`] ? <Undo text="Request declined" onUndo={() => undo(`coach-${p.id}`)} /> : (
                <Answers>
                  <Big look="quiet" label="Decline" disabled={busy} onPress={() => later(`coach-${p.id}`, () => declineCoach(p.id))} />
                  <Big look="main" label="Accept" disabled={busy} onPress={() => approve(p, () => approveCoach(p.id))} />
                </Answers>
              )}
            </View>
          ))}
          {requests.map(l => (
            <View key={l.person.id} style={s.item}>
              <PersonRow name={l.person.name} photo={l.person.photo} sub={['Friend request', at(l.person)].filter(Boolean).join(' · ')} onPress={stages[l.person.id] ? undefined : openProfile(l.person)} />
              <Text style={font.caption}>{willSee(l)}</Text>
              {stages[l.person.id] ? <Undo text="Request declined" onUndo={() => undo(l.person.id)} /> : (
                <Answers>
                  <Big look="quiet" label="Decline" disabled={busy} onPress={() => later(l.person.id, () => dropFriendRequest(l.person.id))} />
                  <Big look="main" label="Accept" disabled={busy} onPress={() => approveFriend(l)} />
                </Answers>
              )}
            </View>
          ))}
        </Group>
      )}

      {(choices.length > 0 || askMaps) && (
        <Group title="To choose">
          {askMaps && (
            <TouchableOpacity style={s.row} activeOpacity={0.6} onPress={() => router.push('/friends/maps')} accessibilityRole="button">
              <Text style={[font.body, { flex: 1 }]}>Maps of your runs can now be shared. Choose who sees them.</Text>
              <Chevron />
            </TouchableOpacity>
          )}
          {choices.map(({ person: p }) => (
            <TouchableOpacity key={p.id} style={s.row} activeOpacity={0.6} onPress={() => open(p, 'choose')} accessibilityRole="button">
              <Text style={[font.body, { flex: 1 }]}>{first(p)} no longer coaches you. You're still friends. Choose what {first(p)} sees.</Text>
              <Chevron />
            </TouchableOpacity>
          ))}
        </Group>
      )}

      {newTargets.length > 0 && (
        <Group title="New targets">
          {newTargets.map(({ id, verb, t }) => (
            <TouchableOpacity key={id} style={s.row} activeOpacity={0.6} onPress={() => router.push('/targets')} accessibilityRole="button">
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={font.body}>{titleOf(t, dist)}</Text>
                <Text style={font.caption}>{setByText(t.target, coaches, verb)}</Text>
              </View>
              <Chevron />
            </TouchableOpacity>
          ))}
        </Group>
      )}

      {talked.length > 0 && (
        <Group title="Comments">
          {talked.map(({ runId, people }) => {
            const run = runs.find(r => r.id === runId)  // older than my start date: not on this phone, its comments still open
            return (
              <TouchableOpacity key={runId} style={s.row} activeOpacity={0.6} onPress={() => router.push(`/comments/me/${runId}`)} accessibilityRole="button">
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={font.body}>{names(people)} commented on your run</Text>
                  {run && <Text style={font.caption}>{fmtDistance(run.distanceKm, dist)} · {fmtDate(run.date)}</Text>}
                </View>
                <Chevron />
              </TouchableOpacity>
            )
          })}
        </Group>
      )}

      {byRun.length > 0 && (
        <Group title="Kudos">
          {byRun.map(({ runId, people }) => {
            const run = runs.find(r => r.id === runId)  // older than my start date: not on this phone
            return (
              <TouchableOpacity key={runId} style={s.row} activeOpacity={0.6} disabled={!run} onPress={() => router.push(`/run/${runId}`)} accessibilityRole={run ? 'button' : undefined}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={font.body}>{names(people)} gave you kudos</Text>
                  {run && <Text style={font.caption}>{fmtDistance(run.distanceKm, dist)} · {fmtDate(run.date)}</Text>}
                </View>
                {run && <Chevron />}
              </TouchableOpacity>
            )
          })}
        </Group>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12, gap: 20 },
  item:    { padding: 16, gap: 12 },
  row:     { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  empty:   { ...font.support, textAlign: 'center', marginTop: 40 },
})
