// RA-48: the Friends side of the People tab, friends' runs by day. Data from useFriendsStore (memory only).
// What waits for the user is under the bell (app/friends/waiting.tsx).
import { useCallback, useState } from 'react'
import { Alert, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { FEED_PAGE } from '../api/friends'
import { byDay, feedKey, inFeed, type FeedItem } from '../friends/friends'
import { useFriendsStore } from '../store/useFriendsStore'
import { font, palette } from '../utils/tokens'
import { FriendRunBones, FriendRunCard } from './FriendRunCard'
import { NoFriends } from './NoFriends'
import { Bone, Skeleton } from './Skeleton'
import { ViewSwitch } from './ViewSwitch'

export function FriendsFeed({ onSwitch }: { onSwitch: () => void }) {
  const { home, feed, failed, refresh, loadMore, giveKudos } = useFriendsStore()
  const [refreshing, setRefreshing] = useState(false)
  // the tab stays mounted, so reload when it comes back; past the first page only who my friends are, or the list would jump back to 30 runs
  useFocusEffect(useCallback(() => {
    const st = useFriendsStore.getState()
    if ((st.feed?.length ?? 0) > FEED_PAGE) st.loadHome()
    else st.refresh()
  }, []))

  const pull = async () => { setRefreshing(true); await refresh(); setRefreshing(false) }
  const kudos = async (x: FeedItem) => {
    if ((await giveKudos(x, !x.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  const noFriends = home != null && inFeed(home.friends).length === 0

  // someone became my trainee after these rows were loaded: their runs moved to Trainees
  const trainees = new Set(home?.friends.filter(l => l.coachedByMe).map(l => l.person.id))

  return (
    <SectionList
      sections={byDay((feed ?? []).filter(x => !trainees.has(x.owner)), new Date())}
      keyExtractor={feedKey}
      stickySectionHeadersEnabled={false}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={feedStyles.list}
      ItemSeparatorComponent={FeedGap}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <View>
          <ViewSwitch list={false} onPress={onSwitch} />
          {failed && <Text style={font.caption}>Couldn't load new runs. Check your connection and pull down to try again.</Text>}
        </View>
      }
      renderSectionHeader={({ section }) => <FeedDay title={section.title} />}
      renderItem={({ item }) => <FriendRunCard item={item} named onKudos={() => kudos(item)} />}
      ListEmptyComponent={
        noFriends ? <NoFriends />
          : feed != null ? <Text style={feedStyles.empty}>No runs from your friends yet.</Text>
          : failed ? undefined : <FeedBones named />
      }
    />
  )
}

// shared with the person page, which lists one friend's runs the same way
export const FeedGap = () => <View style={{ height: 12 }} />
export const FeedDay = ({ title }: { title: string }) => <Text style={feedStyles.day} accessibilityRole="header">{title}</Text>
/** A day with two runs, while they load (RA-87). */
export const FeedBones = ({ named }: { named?: boolean }) => (
  <Skeleton>
    <Bone text={font.section} w={90} style={feedStyles.dayGap} />
    <FriendRunBones named={named} /><FeedGap /><FriendRunBones named={named} />
  </Skeleton>
)
export const feedStyles = StyleSheet.create({
  list:  { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  day:   { ...font.section, marginTop: 16, marginBottom: 8 },
  dayGap: { marginTop: 16, marginBottom: 8 },
  empty: { ...font.support, textAlign: 'center', marginTop: 40 },
})
