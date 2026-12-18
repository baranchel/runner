// RA-49: the Trainees side of the People tab, built for a coach with many trainees. Data from useCoachStore (memory only).
// Swipe a row left to remove the trainee.
import { useCallback, useState } from 'react'
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { removeCoaching } from '../api/coach'
import { hasNew, lastRunText, traineeList, type Trainee } from '../coach/coach'
import { useAuthStore } from '../store/useAuthStore'
import { useCoachStore } from '../store/useCoachStore'
import { useUnits } from '../store/useProfileStore'
import { fmtDistance } from '../utils/format'
import { buttons, colors, fonts } from '../utils/tokens'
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
  const remove = (t: Trainee, close: () => void) => Alert.alert(`Remove ${t.name}?`, `You won't see ${t.name.split(' ')[0]}'s runs any more.`, [
    { text: 'Cancel', style: 'cancel', onPress: close },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      if (!me || !(await removeCoaching(me, t.id))) { close(); return Alert.alert("Couldn't save", 'Check your connection and try again.') }
      drop(t.id)
      loadHome()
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
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={colors.textSecondary} />}
      ListHeaderComponent={
        <View style={s.head}>
          {(home?.trainees.length ?? 0) > 0 && (
            <TextInput style={s.input} value={text} onChangeText={setText} placeholder="Search trainees" placeholderTextColor={colors.textGhost}
              autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" />
          )}
          {failed && <Text style={s.note}>Couldn't load your trainees. Check your connection and pull down to try again.</Text>}
        </View>
      }
      renderItem={({ item: t }) => (
        <SwipeToRemove label="Remove" radius={18} ask={close => remove(t, close)}>
        <TouchableOpacity style={s.card} activeOpacity={0.7}
          onPress={() => router.push({ pathname: '/trainee/[tid]', params: { tid: t.id, name: t.name, username: t.username ?? '' } })}>
          <PersonRow name={t.name} sub={lastRunText(t, today)}>
            <View style={s.right}>
              <Text style={s.km}>{hasNew(t.lastAt, seen[t.id]) && <Text style={{ color: colors.lime }}>● </Text>}{fmtDistance(t.weekKm, dist)}</Text>
              <Text style={s.small}>{t.weekRuns} {t.weekRuns === 1 ? 'run' : 'runs'} this week</Text>
            </View>
          </PersonRow>
        </TouchableOpacity>
        </SwipeToRemove>
      )}
      ListEmptyComponent={
        none ? (
          <View style={s.invite}>
            <Text style={s.inviteTitle}>Coach a runner</Text>
            <Text style={s.inviteText}>Find them by username and send a coach request. Once they approve, you see all their runs here.</Text>
            <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push('/friends')}>
              <Text style={buttons.primaryText}>Find a runner</Text>
            </TouchableOpacity>
          </View>
        ) : home && text ? <Text style={s.empty}>No trainee matches “{text}”.</Text> : undefined
      }
    />
  )
}

const s = StyleSheet.create({
  list:  { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 32 },
  head:  { gap: 10, marginBottom: 10 },
  input: { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderFocus, borderRadius: 12,
           paddingVertical: 11, paddingHorizontal: 14, color: colors.textPrimary, fontFamily: fonts.body, fontSize: 14 },
  note:  { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  card:  { backgroundColor: colors.bgSurface, borderRadius: 18, padding: 14 },
  right: { alignItems: 'flex-end', gap: 2 },
  km:    { fontFamily: fonts.mono, fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  small: { fontFamily: fonts.body, fontSize: 11, color: colors.textDim },
  invite:      { alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 12 },
  inviteTitle: { fontFamily: fonts.body, fontSize: 19, fontWeight: '600', color: colors.textPrimary },
  inviteText:  { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textMuted, textAlign: 'center' },
  empty: { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
})
