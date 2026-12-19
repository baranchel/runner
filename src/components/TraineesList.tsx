// RA-49: the Trainees side of the People tab, built for a coach with many trainees. Data from useCoachStore (memory only).
// Swipe a row left to remove the trainee.
import { useCallback, useState } from 'react'
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { removeCoaching } from '../api/coach'
import { hasNew, lastRunText, removeTraineeText, traineeList, type Trainee } from '../coach/coach'
import { useAuthStore } from '../store/useAuthStore'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { useUnits } from '../store/useProfileStore'
import { fmtDistance } from '../utils/format'
import { buttons, font, palette, shape } from '../utils/tokens'
import { PersonRow } from './Person'
import { SwipeToRemove } from './SwipeToRemove'

export function TraineesList() {
  const router = useRouter()
  const { dist } = useUnits()
  const { home, failed, seen, loadHome, drop } = useCoachStore()
  const me = useAuthStore(s => s.session?.user.id)
  const [text, setText] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  // the tab stays mounted, so reload every time it comes back
  useFocusEffect(useCallback(() => { loadHome() }, []))

  const pull = async () => { setRefreshing(true); await loadHome(); setRefreshing(false) }
  const isFriend = (id: string) => !!useFriendsStore.getState().home?.friends.some(l => l.person.id === id)
  const remove = (t: Trainee, close: () => void) => Alert.alert(`Remove ${t.name}?`, removeTraineeText(t.name.split(' ')[0], isFriend(t.id)), [
    { text: 'Cancel', style: 'cancel', onPress: close },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      if (!me || !(await removeCoaching(me, t.id))) { close(); return Alert.alert("Couldn't save", 'Check your connection and try again.') }
      drop(t.id)
      loadHome()
      useFriendsStore.getState().refresh()  // still a friend: back in that list
    } },
  ])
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
        <SwipeToRemove label="Remove" radius={14} ask={close => remove(t, close)}>
        <TouchableOpacity style={s.card} activeOpacity={0.7}
          onPress={() => router.push({ pathname: '/trainee/[tid]', params: { tid: t.id, name: t.name, username: t.username ?? '' } })}>
          <PersonRow name={t.name} sub={lastRunText(t, today)}>
            <View style={s.right}>
              <Text style={font.bodyStrong}>{hasNew(t.lastAt, seen[t.id]) && <Text style={{ color: palette.running }}>● </Text>}{fmtDistance(t.weekKm, dist)}</Text>
              <Text style={font.caption}>{t.weekRuns} {t.weekRuns === 1 ? 'run' : 'runs'} this week</Text>
            </View>
          </PersonRow>
        </TouchableOpacity>
        </SwipeToRemove>
      )}
      ListEmptyComponent={
        none ? (
          <View style={s.invite}>
            <Text style={font.section}>Coach a runner</Text>
            <Text style={[font.support, { textAlign: 'center' }]}>Find them by username and send a coach request. Once they approve, you see all their runs here.</Text>
            <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push('/friends')}>
              <Text style={buttons.primaryText}>Find a runner</Text>
            </TouchableOpacity>
          </View>
        ) : home && text ? <Text style={[font.support, s.empty]}>No trainee matches “{text}”.</Text> : undefined
      }
    />
  )
}

const s = StyleSheet.create({
  list:  { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  head:  { gap: 12, marginBottom: 12 },
  input: shape.field,
  card:  shape.card,
  right: { alignItems: 'flex-end', gap: 2 },
  invite: { alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 12 },
  empty:  { textAlign: 'center', marginTop: 40 },
})
