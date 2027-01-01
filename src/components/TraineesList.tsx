// RA-49: the Trainees side of the People tab, built for a coach with many trainees. Data from useCoachStore (memory only).
// Swipe a row left to remove the trainee.
import { useCallback, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { hasNew, lastRunText, traineeList } from '../coach/coach'
import { askRemoveTrainee, cancelCoachRequest } from '../friends/endLinks'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { useUnits } from '../store/useProfileStore'
import { fmtDistance } from '../utils/format'
import { buttons, font, palette, shape } from '../utils/tokens'
import { SentRequests } from './FriendsList'
import { PersonBones, PersonRow } from './Person'
import { Bone, Skeleton } from './Skeleton'
import { SwipeToRemove } from './SwipeToRemove'

export function TraineesList() {
  const router = useRouter()
  const { dist } = useUnits()
  const { home, failed, seen, loadHome, drop } = useCoachStore()
  const [text, setText] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  // the tab stays mounted, so reload every time it comes back
  useFocusEffect(useCallback(() => { loadHome() }, []))

  const pull = async () => { setRefreshing(true); await loadHome(); setRefreshing(false) }
  const isFriend = (id: string) => !!useFriendsStore.getState().home?.friends.some(l => l.person.id === id)
  const list = traineeList(home?.trainees ?? [], text)
  const today = new Date()
  const none = home != null && home.trainees.length === 0

  return (
    <FlatList
      data={list}
      keyExtractor={t => t.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={s.list}
      keyboardShouldPersistTaps="handled"
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}
      ListHeaderComponent={
        <View style={s.head}>
          {(home?.trainees.length ?? 0) > 0 && (
            <TextInput style={s.input} value={text} onChangeText={setText} placeholder="Search trainees" placeholderTextColor={palette.inkTertiary}
              autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" />
          )}
          {failed && <Text style={font.caption}>Couldn't load your trainees. Check your connection and pull down to try again.</Text>}
        </View>
      }
      renderItem={({ item: t }) => (
        <SwipeToRemove label="Remove" radius={14} ask={close => askRemoveTrainee(t, isFriend(t.id), { close, done: () => drop(t.id) })}>
        <TouchableOpacity style={s.card} activeOpacity={0.7}
          onPress={() => router.push({ pathname: '/trainee/[tid]', params: { tid: t.id, name: t.name, photo: t.photo ?? '', username: t.username ?? '' } })}>
          <PersonRow name={t.name} photo={t.photo} sub={lastRunText(t, today)}>
            <View style={s.right}>
              <Text style={font.bodyStrong}>{hasNew(t.lastAt, seen[t.id]) && <Text style={{ color: palette.running }}>● </Text>}{fmtDistance(t.weekKm, dist)}</Text>
              <Text style={font.caption}>{t.weekRuns} {t.weekRuns === 1 ? 'run' : 'runs'} this week</Text>
            </View>
          </PersonRow>
        </TouchableOpacity>
        </SwipeToRemove>
      )}
      ListFooterComponent={home?.sent.length ? <View style={s.sent}><SentRequests people={home.sent} onCancel={cancelCoachRequest} /></View> : undefined}
      ListEmptyComponent={
        !home ? (failed ? undefined : (
          <Skeleton style={s.bones}>
            <View style={s.input}><Bone text={font.body} w={130} /></View>
            {[0, 1, 2].map(i => (
              <View key={i} style={s.card}>
                <PersonBones><View style={s.right}><Bone text={font.bodyStrong} w={64} /><Bone text={font.caption} w={90} /></View></PersonBones>
              </View>
            ))}
          </Skeleton>
        )) : none ? (
          <View style={s.invite}>
            <Text style={font.section}>Coach a runner</Text>
            <Text style={[font.support, { textAlign: 'center' }]}>Find them by username and send a coach request. Once they approve, you see all their runs here.</Text>
            <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push('/friends')}>
              <Text style={buttons.primaryText}>Find a runner</Text>
            </TouchableOpacity>
          </View>
        ) : text ? <Text style={[font.support, s.empty]}>No trainee matches “{text}”.</Text> : undefined
      }
    />
  )
}

const s = StyleSheet.create({
  list:  { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  head:  { gap: 12, marginBottom: 12 },
  bones: { gap: 12, marginTop: -12 },   // starts where the search field will be
  input: shape.field,
  card:  shape.card,
  right: { alignItems: 'flex-end', gap: 2 },
  invite: { alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 12 },
  sent:   { marginTop: 24 },
  empty:  { textAlign: 'center', marginTop: 40 },
})
