// The Friends side as a list of people: my coach, friends, requests I sent. Tap = their page, swipe left = remove.
import { useCallback, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router, useFocusEffect, useRouter } from 'expo-router'
import { lastRunText } from '../coach/coach'
import { askRemoveCoach, askRemoveFriend, dropFriendRequest, reloadPeople } from '../friends/endLinks'
import { justFriends, type Link, type Person } from '../friends/friends'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { buttons, font, palette } from '../utils/tokens'
import { NoFriends } from './NoFriends'
import { PeopleBones, PersonRow } from './Person'
import { Skeleton } from './Skeleton'
import { SwipeToRemove } from './SwipeToRemove'
import { Chevron, Group } from './ui'
import { ViewSwitch } from './ViewSwitch'

export function FriendsList({ onSwitch }: { onSwitch: () => void }) {
  const router = useRouter()
  const { home, homeFailed } = useFriendsStore()
  const failed = useCoachStore(s => s.failed) || homeFailed
  const coaches = useCoachStore(s => s.home?.coaches) ?? []
  const [refreshing, setRefreshing] = useState(false)
  useFocusEffect(useCallback(() => { useFriendsStore.getState().loadHome(); useCoachStore.getState().loadHome() }, []))
  const pull = async () => { setRefreshing(true); await reloadPeople(); setRefreshing(false) }

  const friendLink = (p: Person) => home?.friends.find(l => l.person.id === p.id)
  const friends = justFriends(home?.friends ?? [], coaches)
  const sent = home?.sent ?? []
  const open = (p: Person) => router.push({ pathname: '/person/[id]', params: { id: p.id, name: p.name, photo: p.photo ?? '', username: p.username ?? '' } })
  const last = (l: Link) => (l.lastDay ? lastRunText({ lastDay: l.lastDay, lastLabel: l.lastLabel ?? null }, new Date()) : 'No runs to show yet')

  return (
    <ScrollView contentContainerStyle={s.list} contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}>
      <View style={{ marginBottom: -12 }}><ViewSwitch list onPress={onSwitch} /></View>
      {failed && <Text style={font.caption}>Couldn't load your friends. Check your connection and pull down to try again.</Text>}
      {!home && !homeFailed && <Skeleton><PeopleBones n={4} title row={s.item} /></Skeleton>}
      {home && !coaches.length && !friends.length && !sent.length && <NoFriends />}

      {coaches.length > 0 && (
        <Group title={coaches.length === 1 ? 'Your coach' : 'Your coaches'}>
          {coaches.map(p => (
            <SwipeToRemove key={p.id} label="Remove" radius={0} background={palette.card} ask={close => askRemoveCoach(p, !!friendLink(p), {
              close,
              done: () => { if (friendLink(p)) router.push({ pathname: '/friends/[id]', params: { id: p.id, mode: 'choose', name: p.name, photo: p.photo ?? '', username: p.username ?? '' } }) },
            })}>
              <TouchableOpacity style={s.item} activeOpacity={0.7} onPress={() => open(p)} accessibilityRole="button">
                <PersonRow name={p.name} photo={p.photo} sub={friendLink(p) ? 'Also your friend' : p.username ? `@${p.username}` : null}><Chevron /></PersonRow>
              </TouchableOpacity>
            </SwipeToRemove>
          ))}
        </Group>
      )}
      {friends.length > 0 && (
        <Group title="Friends">
          {friends.map(l => (
            <SwipeToRemove key={l.person.id} label="Remove" radius={0} background={palette.card} ask={close => askRemoveFriend(l, { close })}>
              <TouchableOpacity style={s.item} activeOpacity={0.7} onPress={() => open(l.person)} accessibilityRole="button">
                <PersonRow name={l.person.name} photo={l.person.photo} sub={last(l)}><Chevron /></PersonRow>
              </TouchableOpacity>
            </SwipeToRemove>
          ))}
        </Group>
      )}
      <SentRequests people={sent.map(l => l.person)} onCancel={dropFriendRequest} />
    </ScrollView>
  )
}

/** Opens who someone is before we are connected; nothing for an account without a username. */
export const openProfile = (p: Person) => (p.username ? () => router.push({ pathname: '/friends/profile', params: { id: p.id, name: p.name, username: p.username!, photo: p.photo ?? '' } }) : undefined)

/** Requests waiting for the other person: friend requests here, coach requests under the trainees. */
export function SentRequests({ people, onCancel }: { people: readonly Person[]; onCancel: (id: string) => void }) {
  if (!people.length) return null
  return (
    <Group title="Sent">
      {people.map(p => (
        <PersonRow key={p.id} style={s.item} name={p.name} photo={p.photo} sub={p.username ? `@${p.username}` : null} onPress={openProfile(p)}>
          <TouchableOpacity style={buttons.link} onPress={() => onCancel(p.id)} activeOpacity={0.8} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Cancel the request to ${p.name}`}>
            <Text style={buttons.linkText}>Cancel</Text>
          </TouchableOpacity>
        </PersonRow>
      ))}
    </Group>
  )
}

const s = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32, gap: 20 },
  item: { padding: 16 },
})
