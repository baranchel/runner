// RA-49: one trainee for their coach: last 30 days, this week, 8 weeks, their runs. Memory only (useCoachStore).
import { useEffect, useMemo, useState } from 'react'
import { RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import Animated from 'react-native-reanimated'
import { isNewRun, monthYear, newestAt, summary } from '../../src/coach/coach'
import { PersonNotify } from '../../src/components/PersonNotify'
import { PersonTop, RemoveButton, usePersonScroll } from '../../src/components/Person'
import { RunCard, RunCardBones } from '../../src/components/RunCard'
import { Bone, Skeleton } from '../../src/components/Skeleton'
import { TraineeTargets } from '../../src/components/TraineeTargets'
import { Gone, RunSourceProvider, useTraineeSource } from '../../src/run/RunSource'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useUnits } from '../../src/store/useProfileStore'
import { fmtDistance, fmtPace } from '../../src/utils/format'
import { Chevron, Section } from '../../src/components/ui'
import { askRemoveFriend, askRemoveTrainee } from '../../src/friends/endLinks'
import { linkMode } from '../../src/friends/friends'
import { font, palette, shape } from '../../src/utils/tokens'

const BAR_H = 56

export default function TraineePage() {
  const { tid, name, username, photo: sent } = useLocalSearchParams<{ tid: string; name: string; username: string; photo: string }>()
  const router = useRouter()
  const navigation = useNavigation()
  const units = useUnits()
  const set = useCoachStore(s => s.trainees[tid])
  const gone = set === 'gone'
  const link = useCoachStore(s => s.home?.trainees.find(t => t.id === tid)), since = link?.since
  const friend = useFriendsStore(s => s.home?.friends.find(l => l.person.id === tid))
  const photo = link ? link.photo ?? '' : sent
  const seen = useCoachStore(s => s.seen[tid])
  const source = useTraineeSource(tid)
  const [before] = useState(seen)  // dots = runs newer than the last visit; kept while the page is open
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const first = name.split(' ')[0]
  const { onScroll, scrolled, under } = usePersonScroll()

  const load = async () => setFailed(!(await useCoachStore.getState().loadTrainee(tid)))
  useEffect(() => { load() }, [tid])
  useEffect(() => {
    const at = source && newestAt(source.runs)
    if (at) useCoachStore.getState().markSeen(tid, at)
  }, [source, tid])

  const pull = async () => { setRefreshing(true); await load(); setRefreshing(false) }
  const remove = () => askRemoveTrainee({ id: tid, name, username: username || null }, !!friend, { done: () => {
    if (navigation.isFocused()) router.back()
    useCoachStore.getState().drop(tid)
  } })

  const sum = useMemo(() => source && summary(source.runs, new Date(), units.weekStart, source.starts), [source, units.weekStart])

  if (gone) return <Gone text={`${first} isn't your trainee any more.`} />

  const maxWeek = sum ? Math.max(...sum.weeks.map(w => w.km)) : 0

  const header = (
    <View style={s.head}>
      <PersonTop name={name} photo={photo} username={username} role={[since ? `Your trainee since ${monthYear(since)}` : 'Your trainee', friend && 'Your friend'].filter(Boolean).join(' · ')} scrolled={scrolled} />
      {friend && (
        <TouchableOpacity style={s.friend} activeOpacity={0.7} accessibilityRole="button"
          onPress={() => router.push({ pathname: '/friends/[id]', params: { id: tid, mode: linkMode(friend), name, username, photo } })}>
          <Text style={[font.body, { flex: 1 }]}>Also your friend</Text>
          <Text style={font.support}>What {first} sees</Text>
          <Chevron />
        </TouchableOpacity>
      )}
      {link && <PersonNotify id={tid} first={first} asTrainee saved={link.notify} />}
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
          {set && <TraineeTargets tid={tid} name={name} set={set} />}
          <Section title="Runs" />
        </>
      )}
    </View>
  )

  return (
    <>
      <Stack.Screen options={{ title: under ? name : '' }} />
      <Stack.Toolbar placement="right">
        {source && source.runs.length > 0 && (
          <Stack.Toolbar.Button icon="magnifyingglass" accessibilityLabel={`Search ${first}'s runs`}
            onPress={() => router.push({ pathname: '/trainee/[tid]/runs', params: { tid, name } })} />
        )}
      </Stack.Toolbar>
      {source ? (
        <RunSourceProvider value={source}>
          <Animated.FlatList
            onScroll={onScroll}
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
              <View style={s.foot}>
                <RemoveButton label="Remove trainee" onPress={remove} />
                {friend && <RemoveButton label="Remove friend" onPress={() => askRemoveFriend(friend)} />}
              </View>
            }
          />
        </RunSourceProvider>
      ) : (
        <Animated.ScrollView onScroll={onScroll} style={s.safe} contentContainerStyle={s.list} contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}>
          {header}
          {!failed && <TraineeBones />}
        </Animated.ScrollView>
      )}
    </>
  )
}

/** The numbers, targets and runs while they load (RA-87). */
const TraineeBones = () => (
  <Skeleton style={s.bones}>
    <View style={s.card}><Bone text={font.support} w={100} /><Bone text={font.number} w={130} /><Bone text={font.support} w={190} /></View>
    <View style={s.card}><Bone text={font.support} w={80} /><Bone text={font.stat} w={150} /></View>
    <View style={s.card}><Bone text={font.support} w={100} /><Bone h={BAR_H} style={{ marginTop: 4 }} /></View>
    <Bone text={font.section} w={80} style={s.title2} />
    <Bone text={font.caption} w={170} />
    <Bone text={font.section} w={60} style={s.title2} />
    {[0, 1, 2].map(i => <RunCardBones key={i} />)}
  </Skeleton>
)

const s = StyleSheet.create({
  safe:     shape.screen,
  list:     { paddingHorizontal: 16, paddingBottom: 32 },
  head:     { gap: 12, marginBottom: 12 },
  card:     { ...shape.card, gap: 6 },
  friend:   { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  bones:    { gap: 12 },
  title2:   { marginTop: 12 },   // as Section
  title:    { fontWeight: '600' },
  bars:     { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: BAR_H, marginTop: 4 },
  barCol:   { flex: 1, height: BAR_H, justifyContent: 'flex-end' },
  bar:      { backgroundColor: palette.runningPale, borderRadius: 4 },
  foot:     { marginTop: 12, gap: 4 },
})
