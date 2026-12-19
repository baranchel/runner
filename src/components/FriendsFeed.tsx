// RA-48: the Friends side of the People tab. Data from useFriendsStore (memory only).
import { useCallback, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { FEED_PAGE } from '../api/friends'
import { feedKey, inFeed, names, toChoose, type FeedItem } from '../friends/friends'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { useUnits } from '../store/useProfileStore'
import { fmtDate, fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { buttons, font, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { PersonRow } from './Person'
import { Chevron } from './ui'

/** "Give kudos" / "Kudos given", shared by the feed card, the friend's run and a trainee's run. */
export function KudosButton({ item, onPress }: { item: Pick<FeedItem, 'kudos' | 'mine'>; onPress: () => void }) {
  return (
    <View style={s.kudosRow}>
      <Text style={font.caption}>{item.kudos === 0 ? 'No kudos yet' : `${item.kudos} kudos`}</Text>
      <TouchableOpacity style={[item.mine ? buttons.primary : buttons.link, s.kudosBtn]} activeOpacity={0.7} hitSlop={8} onPress={onPress}
        accessibilityRole="button" accessibilityState={{ selected: item.mine }}>
        <Icon name={item.mine ? 'hand.thumbsup.fill' : 'hand.thumbsup'} size={15} color={item.mine ? palette.onRunning : palette.runningStrong} />
        <Text style={item.mine ? buttons.primaryText : buttons.linkText}>{item.mine ? 'Kudos given' : 'Give kudos'}</Text>
      </TouchableOpacity>
    </View>
  )
}

export function FriendsFeed() {
  const router = useRouter()
  const { dist } = useUnits()
  const { home, feed, failed, refresh, loadMore, giveKudos, openedKudos } = useFriendsStore()
  const [refreshing, setRefreshing] = useState(false)

  const coachRequests = useCoachStore(s => s.home?.received.length ?? 0)
  const requests = (home?.received.length ?? 0) + coachRequests  // friend + coach requests
  // the tab stays mounted, so reload when it comes back; past the first page only the header, or the list would jump back to 30 runs
  useFocusEffect(useCallback(() => {
    const st = useFriendsStore.getState()
    if ((st.feed?.length ?? 0) > FEED_PAGE) st.loadHome()
    else st.refresh()
  }, []))

  const pull = async () => { setRefreshing(true); await refresh(); setRefreshing(false) }
  const kudos = async (x: FeedItem) => {
    if ((await giveKudos(x, !x.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  const news = home?.kudos ?? []
  const noFriends = home != null && inFeed(home.friends).length === 0

  // someone became my trainee after these rows were loaded: their runs moved to Trainees
  const trainees = new Set(home?.friends.filter(l => l.coachedByMe).map(l => l.person.id))

  return (
    <FlatList
      data={(feed ?? []).filter(x => !trainees.has(x.owner))}
      keyExtractor={feedKey}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={s.list}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <View style={s.head}>
          {home != null && (
            <TouchableOpacity style={s.link} activeOpacity={0.7} onPress={() => router.push('/friends')} accessibilityRole="button">
              <Text style={font.bodyStrong}>Your friends ({inFeed(home.friends).length})</Text>
              <Chevron />
            </TouchableOpacity>
          )}
          {requests > 0 && (
            <TouchableOpacity style={s.news} activeOpacity={0.7} onPress={() => router.push('/friends')}>
              <Text style={s.newsText}>{requests === 1 ? '1 request is waiting for you' : `${requests} requests are waiting for you`}</Text>
              <Chevron />
            </TouchableOpacity>
          )}
          {toChoose(home?.friends ?? []).map(({ person: p }) => (
            <TouchableOpacity key={p.id} style={s.news} activeOpacity={0.7} accessibilityRole="button"
              onPress={() => router.push({ pathname: '/friends/[id]', params: { id: p.id, mode: 'choose', name: p.name, username: p.username ?? '' } })}>
              <Text style={s.newsText}>{p.name.split(' ')[0]} no longer coaches you. You're still friends. Choose what {p.name.split(' ')[0]} sees.</Text>
              <Chevron />
            </TouchableOpacity>
          ))}
          {failed && <Text style={font.caption}>Couldn't load new runs. Check your connection and pull down to try again.</Text>}
          {news.length > 0 && (
            <TouchableOpacity style={s.news} activeOpacity={0.7}
              onPress={() => { openedKudos(); router.push(`/run/${news[0].runId}`) }}>
              <Text style={s.newsText}>{names(news.map(k => k.person))} gave you kudos</Text>
              <Chevron />
            </TouchableOpacity>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <TouchableOpacity style={s.card} activeOpacity={0.7} onPress={() => router.push(`/friend-run/${item.owner}/${item.id}`)}>
          <PersonRow name={item.person.name} sub={fmtDate(item.date)} />
          <Text style={font.stat}>
            {fmtDistance(item.distanceKm, dist)}
            <Text style={font.support}>  ·  {fmtMMSS(item.timeSec)}  ·  {fmtPace(item.timeSec / item.distanceKm, dist)}</Text>
          </Text>
          <KudosButton item={item} onPress={() => kudos(item)} />
        </TouchableOpacity>
      )}
      ListEmptyComponent={
        noFriends ? (
          <View style={s.empty}>
            <Text style={font.support}>Add a friend to see their runs here.</Text>
            <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push('/friends')}>
              <Text style={buttons.primaryText}>Add a friend</Text>
            </TouchableOpacity>
          </View>
        ) : feed != null ? (
          <View style={s.empty}><Text style={font.support}>No runs from your friends yet.</Text></View>
        ) : failed ? undefined : (
          <ActivityIndicator style={{ marginTop: 40 }} color={palette.inkSecondary} />
        )
      }
    />
  )
}

const s = StyleSheet.create({
  list:  { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  head:  { gap: 12, marginBottom: 12 },
  link:  { ...shape.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  news:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: palette.runningTint, borderRadius: 14, padding: 14 },
  newsText:   { ...font.support, flexShrink: 1, fontWeight: '600', color: palette.ink },
  card:       { ...shape.card, gap: 12 },
  kudosRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  kudosBtn:   { flexDirection: 'row', gap: 6 },
  empty:      { alignItems: 'center', gap: 14, marginTop: 40 },
})
