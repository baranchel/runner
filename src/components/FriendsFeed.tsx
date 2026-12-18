// RA-48: the Friends side of the People tab. Data from useFriendsStore (memory only).
import { useCallback, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { FEED_PAGE } from '../api/friends'
import { feedKey, names, type FeedItem } from '../friends/friends'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { useUnits } from '../store/useProfileStore'
import { fmtDate, fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { buttons, colors, fonts } from '../utils/tokens'
import { PersonRow } from './Person'

/** "Give kudos" / "Kudos given", shared by the feed card and the friend's run. */
export function KudosButton({ item, onPress }: { item: FeedItem; onPress: () => void }) {
  return (
    <View style={s.kudosRow}>
      <Text style={s.kudosCount}>{item.kudos === 0 ? 'No kudos yet' : `${item.kudos} kudos`}</Text>
      <TouchableOpacity style={item.mine ? buttons.primary : buttons.outline} activeOpacity={0.7} hitSlop={6} onPress={onPress}
        accessibilityRole="button" accessibilityState={{ selected: item.mine }}>
        <Text style={item.mine ? buttons.primaryText : buttons.outlineText}>{item.mine ? 'Kudos given' : 'Give kudos'}</Text>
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
  const noFriends = home != null && home.friends.length === 0

  return (
    <FlatList
      data={feed ?? []}
      keyExtractor={feedKey}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={s.list}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={colors.textSecondary} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <View style={s.head}>
          {home != null && (
            <TouchableOpacity style={s.link} activeOpacity={0.7} onPress={() => router.push('/friends')} accessibilityRole="button">
              <Text style={s.linkText}>Your friends ({home.friends.length})</Text>
              <Text style={s.linkText}>›</Text>
            </TouchableOpacity>
          )}
          {requests > 0 && (
            <TouchableOpacity style={s.news} activeOpacity={0.7} onPress={() => router.push('/friends')}>
              <Text style={s.newsText}>{requests === 1 ? '1 request is waiting for you' : `${requests} requests are waiting for you`}</Text>
              <Text style={s.newsText}>›</Text>
            </TouchableOpacity>
          )}
          {failed && <Text style={s.note}>Couldn't load new runs. Check your connection and pull down to try again.</Text>}
          {news.length > 0 && (
            <TouchableOpacity style={s.news} activeOpacity={0.7}
              onPress={() => { openedKudos(); router.push(`/run/${news[0].runId}`) }}>
              <Text style={s.newsText}>{names(news.map(k => k.person))} gave you kudos</Text>
              <Text style={s.newsText}>›</Text>
            </TouchableOpacity>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <TouchableOpacity style={s.card} activeOpacity={0.7} onPress={() => router.push(`/friend-run/${item.owner}/${item.id}`)}>
          <PersonRow name={item.person.name} sub={fmtDate(item.date)} />
          <Text style={s.meta}>
            {fmtDistance(item.distanceKm, dist)}  ·  {fmtMMSS(item.timeSec)}  ·  {fmtPace(item.timeSec / item.distanceKm, dist)}
          </Text>
          <KudosButton item={item} onPress={() => kudos(item)} />
        </TouchableOpacity>
      )}
      ListEmptyComponent={
        noFriends ? (
          <View style={s.empty}>
            <Text style={s.emptyText}>Add a friend to see their runs here.</Text>
            <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push('/friends')}>
              <Text style={buttons.primaryText}>Add a friend</Text>
            </TouchableOpacity>
          </View>
        ) : feed != null ? (
          <View style={s.empty}><Text style={s.emptyText}>No runs from your friends yet.</Text></View>
        ) : failed ? undefined : (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.textSecondary} />
        )
      }
    />
  )
}

const s = StyleSheet.create({
  list:  { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 32 },
  head:  { gap: 10, marginBottom: 10 },
  note:  { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  link:  { flexDirection: 'row', justifyContent: 'space-between', gap: 12, backgroundColor: colors.bgSurface, borderRadius: 16, padding: 14 },
  linkText:   { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  news:  { flexDirection: 'row', justifyContent: 'space-between', gap: 12, borderWidth: 1, borderColor: colors.lime, borderRadius: 16, padding: 14 },
  newsText:   { flexShrink: 1, fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.lime },
  card:       { backgroundColor: colors.bgSurface, borderRadius: 18, padding: 14, gap: 12 },
  meta:       { fontFamily: fonts.mono, fontSize: 13, fontWeight: '500', color: colors.textPrimary },
  kudosRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  kudosCount: { fontFamily: fonts.body, fontSize: 12, color: colors.textDim },
  empty:      { alignItems: 'center', gap: 14, marginTop: 40 },
  emptyText:  { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted, textAlign: 'center' },
})
