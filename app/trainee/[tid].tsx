// RA-49: one trainee for their coach: last 30 days, this week, 8 weeks, their runs. Memory only (useCoachStore).
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { removeCoaching } from '../../src/api/coach'
import { isNewRun, monthYear, newestAt, removeTraineeText, summary } from '../../src/coach/coach'
import { PersonRow } from '../../src/components/Person'
import { RunCard } from '../../src/components/RunCard'
import { Gone, RunSourceProvider, useTraineeSource } from '../../src/run/RunSource'
import { useAuthStore } from '../../src/store/useAuthStore'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useUnits } from '../../src/store/useProfileStore'
import { fmtDistance, fmtPace } from '../../src/utils/format'
import { Chevron, Section } from '../../src/components/ui'
import { linkMode } from '../../src/friends/friends'
import { font, palette, shape } from '../../src/utils/tokens'

const BAR_H = 56

export default function TraineePage() {
  const { tid, name, username } = useLocalSearchParams<{ tid: string; name: string; username: string }>()
  const router = useRouter()
  const navigation = useNavigation()
  const units = useUnits()
  const me = useAuthStore(s => s.session?.user.id)
  const gone = useCoachStore(s => s.trainees[tid] === 'gone')
  const since = useCoachStore(s => s.home?.trainees.find(t => t.id === tid)?.since)
  const friend = useFriendsStore(s => s.home?.friends.find(l => l.person.id === tid))
  const seen = useCoachStore(s => s.seen[tid])
  const source = useTraineeSource(tid)
  const [before] = useState(seen)  // dots = runs newer than the last visit; kept while the page is open
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const first = name.split(' ')[0]

  const load = async () => setFailed(!(await useCoachStore.getState().loadTrainee(tid)))
  useEffect(() => { load() }, [tid])
  useEffect(() => {
    const at = source && newestAt(source.runs)
    if (at) useCoachStore.getState().markSeen(tid, at)
  }, [source, tid])

  const pull = async () => { setRefreshing(true); await load(); setRefreshing(false) }
  const remove = () => Alert.alert(`Remove ${name}?`, removeTraineeText(first, !!friend), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      if (!me || !(await removeCoaching(me, tid))) return Alert.alert("Couldn't save", 'Check your connection and try again.')
      useCoachStore.getState().loadHome()
      useFriendsStore.getState().refresh()  // still a friend: back in that list
      if (navigation.isFocused()) router.back()
      useCoachStore.getState().drop(tid)
    } },
  ])

  const sum = useMemo(() => source && summary(source.runs, new Date(), units.weekStart, source.starts), [source, units.weekStart])

  if (gone) return <Gone text={`${first} isn't your trainee any more.`} />

  const maxWeek = sum ? Math.max(...sum.weeks.map(w => w.km)) : 0

  const header = (
    <View style={s.head}>
      <PersonRow name={name} sub={[username ? `@${username}` : null, since ? `your trainee since ${monthYear(since)}` : null].filter(Boolean).join(' · ')} />
      {friend && (
        <TouchableOpacity style={s.friend} activeOpacity={0.7} accessibilityRole="button"
          onPress={() => router.push({ pathname: '/friends/[id]', params: { id: tid, mode: linkMode(friend), name, username } })}>
          <Text style={[font.body, { flex: 1 }]}>Also your friend</Text>
          <Text style={font.support}>What {first} sees</Text>
          <Chevron />
        </TouchableOpacity>
      )}
      {failed && <Text style={font.caption}>Couldn't load {first}'s runs. Check your connection and pull down to try again.</Text>}
      {sum && (
        <>
          <View style={s.card}>
            <Text style={[font.support, s.title]}>Last 30 days</Text>
            <Text style={font.number}>{fmtDistance(sum.d30.km, units.dist)}</Text>
            <Text style={font.support}>
              {sum.d30.runs} {sum.d30.runs === 1 ? 'run' : 'runs'}
              {sum.d30.pace > 0 ? ` · avg ${fmtPace(sum.d30.pace, units.dist)}` : ''}
              {sum.d30.zone ? ` · Z${sum.d30.zone.n} ${sum.d30.zone.pct}%` : ''}
            </Text>
          </View>
          <View style={s.card}>
            <Text style={[font.support, s.title]}>This week</Text>
            <Text style={font.stat}>{fmtDistance(sum.week.km, units.dist)} · {sum.week.runs} {sum.week.runs === 1 ? 'run' : 'runs'}</Text>
          </View>
          <View style={s.card} accessible accessibilityLabel={`Last 8 weeks: ${sum.weeks.map(w => fmtDistance(w.km, units.dist)).join(', ')}`}>
            <Text style={[font.support, s.title]}>Last 8 weeks</Text>
            <View style={s.bars}>
              {sum.weeks.map(w => (
                <View key={w.from} style={s.barCol}>
                  {w.km > 0 && <View style={[s.bar, { height: BAR_H * w.km / maxWeek }, w.km === maxWeek && { backgroundColor: palette.running }]} />}
                </View>
              ))}
            </View>
          </View>
          <Section title="Runs" />
        </>
      )}
    </View>
  )

  return (
    <>
      {source ? (
        <RunSourceProvider value={source}>
          <FlatList
            data={source.runs}
            keyExtractor={r => r.id}
            style={s.safe}
            contentContainerStyle={s.list}
            contentInsetAdjustmentBehavior="automatic"
            ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}
            ListHeaderComponent={header}
            renderItem={({ item }) => <RunCard run={item} unit={units.dist} isNew={isNewRun(item, before)} />}
            ListEmptyComponent={<Text style={font.caption}>No runs from {first} yet.</Text>}
            ListFooterComponent={
              <TouchableOpacity onPress={remove} activeOpacity={0.7} style={s.remove}><Text style={s.removeText}>Remove trainee</Text></TouchableOpacity>
            }
          />
        </RunSourceProvider>
      ) : (
        <ScrollView style={s.safe} contentContainerStyle={s.list} contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}>
          {header}
          {!failed && <ActivityIndicator style={{ marginTop: 40 }} color={palette.inkSecondary} />}
        </ScrollView>
      )}
    </>
  )
}

const s = StyleSheet.create({
  safe:     shape.screen,
  list:     { paddingHorizontal: 16, paddingBottom: 32 },
  head:     { gap: 12, marginBottom: 12 },
  card:     { ...shape.card, gap: 6 },
  friend:   { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  title:    { fontWeight: '600' },
  bars:     { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: BAR_H, marginTop: 4 },
  barCol:   { flex: 1, height: BAR_H, justifyContent: 'flex-end' },
  bar:      { backgroundColor: palette.runningPale, borderRadius: 4 },
  remove:     { alignItems: 'center', paddingVertical: 20 },
  removeText: { ...font.link, color: palette.danger },
})
