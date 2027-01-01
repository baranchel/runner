// One page per person, for coaches and friends: who they are to me, what they see, their runs, and ending it.
// A trainee has their own page (app/trainee/[tid].tsx). Memory only, like the feed.
import { useCallback, useRef, useState } from 'react'
import { Alert, RefreshControl, SectionList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import Animated from 'react-native-reanimated'
import { FEED_PAGE, friendFeed } from '../../src/api/friends'
import { FeedBones, FeedDay, FeedGap, feedStyles } from '../../src/components/FriendsFeed'
import { FriendRunCard } from '../../src/components/FriendRunCard'
import { PersonNotify } from '../../src/components/PersonNotify'
import { PersonTop, RemoveButton, usePersonScroll } from '../../src/components/Person'
import { Chevron, Group, Row, Section } from '../../src/components/ui'
import { askRemoveCoach, askRemoveFriend, reloadPeople } from '../../src/friends/endLinks'
import { byDay, feedKey, linkMode, mergeFeed, sharedSummary, withKudos, type FeedItem } from '../../src/friends/friends'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { font, palette, shape } from '../../src/utils/tokens'

const PersonList = Animated.createAnimatedComponent(SectionList<FeedItem, { title: string; data: FeedItem[] }>)
const LATEST = 3  // runs shown until "Show all runs", so Remove stays in reach

export default function PersonPage() {
  const { id, name, username, photo: sent } = useLocalSearchParams<{ id: string; name: string; username: string; photo: string }>()
  const router = useRouter()
  const navigation = useNavigation()
  const first = name.split(' ')[0]
  const home = useFriendsStore(s => s.home)
  const homeFailed = useFriendsStore(s => s.homeFailed)
  const coachHome = useCoachStore(s => s.home)
  const friend = home?.friends.find(l => l.person.id === id)
  const isCoach = !!coachHome?.coaches.some(c => c.id === id) || !!friend?.coachesMe
  const isTrainee = !!coachHome?.trainees.some(t => t.id === id) || !!friend?.coachedByMe
  const known = friend?.person ?? coachHome?.coaches.find(c => c.id === id) ?? coachHome?.trainees.find(t => t.id === id)
  const photo = known ? known.photo ?? '' : sent
  const { runs, failed, load, more, kudos } = useRunsOf(id)
  const [refreshing, setRefreshing] = useState(false)
  const [all, setAll] = useState(false)
  const { onScroll, scrolled, under } = usePersonScroll()
  const listFailed = useCoachStore(s => s.failed) || homeFailed

  useFocusEffect(useCallback(() => { reloadPeople(); load() }, [id]))
  const pull = async () => { setRefreshing(true); await Promise.all([reloadPeople(), load(true)]); setRefreshing(false) }

  const person = { id, name, username: username || null }
  const sharing = (mode: string) => ({ pathname: '/friends/[id]' as const, params: { id, mode, name, username, photo } })
  const leave = () => { if (navigation.isFocused()) router.back() }
  const removeCoach = () => askRemoveCoach(person, !!friend, { done: () => { if (friend && navigation.isFocused()) router.push(sharing('choose')); else if (!friend) leave() } })
  const removeFriend = () => friend && askRemoveFriend(friend, { done: () => { if (!isCoach) leave() } })

  if (home && coachHome && !friend && !isCoach && !isTrainee) return <Text style={s.gone}>You and {first} aren't connected any more.</Text>

  const showRuns = !!friend && !isTrainee
  const header = (
    <View style={s.head}>
      <PersonTop name={name} photo={photo} username={username} role={[isCoach && 'Your coach', friend && 'Your friend'].filter(Boolean).join(' · ')} scrolled={scrolled} />
      {listFailed && <Text style={font.caption}>Couldn't load everything. Check your connection and pull down to try again.</Text>}
      {(isCoach || friend) && <Group title={`What ${first} sees`}>
        {isCoach
          ? <Text style={[font.body, s.text]}>All your runs, because {first} coaches you.</Text>
          : friend && <Row label={friend.shares ? sharedSummary(friend.shares) : 'Nothing until you choose'} chevron onPress={() => router.push(sharing(linkMode(friend)))} />}
      </Group>}
      {isTrainee && (
        <TouchableOpacity style={s.link} activeOpacity={0.7} accessibilityRole="button" onPress={() => router.push({ pathname: '/trainee/[tid]', params: { tid: id, name, username, photo } })}>
          <Text style={[font.body, { flex: 1 }]}>Also your trainee</Text>
          <Chevron />
        </TouchableOpacity>
      )}
      {friend && !isTrainee && <PersonNotify id={id} first={first} asTrainee={false} saved={friend.notify} />}
      {showRuns && <Section title={`${first}'s runs`} />}
      {showRuns && failed && !listFailed && <Text style={font.caption}>Couldn't load {first}'s runs. Check your connection and pull down to try again.</Text>}
    </View>
  )

  return (
    <>
    <Stack.Screen options={{ title: under ? name : '' }} />
    <PersonList
      onScroll={onScroll}
      sections={showRuns ? byDay(all ? runs ?? [] : (runs ?? []).slice(0, LATEST), new Date()) : []}
      keyExtractor={feedKey}
      style={shape.screen}
      stickySectionHeadersEnabled={false}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={feedStyles.list}
      ItemSeparatorComponent={FeedGap}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}
      onEndReached={showRuns && all ? more : undefined}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={header}
      renderSectionHeader={({ section }) => <FeedDay title={section.title} />}
      renderItem={({ item }) => <FriendRunCard item={item} onKudos={() => kudos(item)} />}
      ListEmptyComponent={!showRuns ? undefined
        : runs ? <Text style={font.support}>No runs from {first} to show yet.</Text>
        : failed ? undefined : <FeedBones />}
      ListFooterComponent={
        <View style={s.foot}>
          {showRuns && !all && (runs?.length ?? 0) > LATEST && (
            <TouchableOpacity style={s.all} activeOpacity={0.7} onPress={() => setAll(true)} accessibilityRole="button"><Text style={font.link}>Show all runs</Text></TouchableOpacity>
          )}
          {isCoach && <RemoveButton label="Remove as coach" onPress={removeCoach} />}
          {friend && <RemoveButton label="Remove friend" onPress={removeFriend} />}
        </View>
      }
    />
    </>
  )
}

/** One friend's runs, newest first, kept in this page only. Kudos given anywhere (here, the feed, the run) show through `given`. */
function useRunsOf(id: string) {
  const [runs, setRuns] = useState<FeedItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const now = useRef<FeedItem[] | null>(null)
  const end = useRef(false), busy = useRef(false), turn = useRef(0)  // turn: an answer from before a reload is dropped
  const given = useFriendsStore(s => s.given)
  const show = (x: FeedItem[]) => { now.current = x; setRuns(x) }

  const load = async (again = false) => {
    if (!again && (now.current?.length ?? 0) > FEED_PAGE) return  // coming back further down keeps the place
    const t = ++turn.current, known = useFriendsStore.getState().commented
    const res = await friendFeed(undefined, id)
    if (t !== turn.current) return
    if (res) useFriendsStore.getState().freshCounts(known, res.data)
    setFailed(!res)
    if (res) { end.current = res.data.length < FEED_PAGE; show(res.data) }
  }
  const more = async () => {
    const last = now.current?.at(-1)
    if (!last || end.current || busy.current) return
    busy.current = true
    const t = turn.current
    const res = await friendFeed(last, id)
    busy.current = false
    if (!res || t !== turn.current) return
    end.current = res.data.length < FEED_PAGE
    show(mergeFeed(now.current ?? [], res.data))
  }
  const kudos = async (x: FeedItem) => {
    if ((await useFriendsStore.getState().giveKudos(x, !x.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  return { runs: runs?.map(x => withKudos(x, given[feedKey(x)] ?? x.mine)) ?? null, failed, load, more, kudos }
}

const s = StyleSheet.create({
  head: { gap: 16 },
  text: { padding: 16 },
  link: { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  foot: { marginTop: 12, gap: 4 },
  all:  { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginBottom: 12 },
  gone: { ...font.support, textAlign: 'center', marginTop: 160, paddingHorizontal: 32 },
})
