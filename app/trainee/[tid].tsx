// RA-49: one trainee for their coach: last 30 days, this week, 8 weeks, their runs. Memory only (useCoachStore).
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { removeCoaching } from '../../src/api/coach'
import { isNewRun, monthYear, newestAt, summary } from '../../src/coach/coach'
import { PersonRow } from '../../src/components/Person'
import { RunCard } from '../../src/components/RunCard'
import { Gone, RunSourceProvider, useTraineeSource } from '../../src/run/RunSource'
import { useAuthStore } from '../../src/store/useAuthStore'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useUnits } from '../../src/store/useProfileStore'
import { fmtDistance, fmtPace } from '../../src/utils/format'
import { colors, fonts, palette } from '../../src/utils/tokens'

const BAR_H = 56

export default function TraineePage() {
  const { tid, name, username } = useLocalSearchParams<{ tid: string; name: string; username: string }>()
  const router = useRouter()
  const navigation = useNavigation()
  const units = useUnits()
  const me = useAuthStore(s => s.session?.user.id)
  const gone = useCoachStore(s => s.trainees[tid] === 'gone')
  const since = useCoachStore(s => s.home?.trainees.find(t => t.id === tid)?.since)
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
  const remove = () => Alert.alert(`Remove ${name}?`, `You won't see ${first}'s runs any more.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      if (!me || !(await removeCoaching(me, tid))) return Alert.alert("Couldn't save", 'Check your connection and try again.')
      useCoachStore.getState().loadHome()
      if (navigation.isFocused()) router.back()
      useCoachStore.getState().drop(tid)
    } },
  ])

  const sum = useMemo(() => source && summary(source.runs, new Date(), units.weekStart, source.starts), [source, units.weekStart])

  if (gone) return <Gone text={`${first} isn't your trainee any more.`} />

  const maxWeek = sum ? Math.max(...sum.weeks.map(w => w.km)) : 0

  const header = (
    <View style={s.head}>
      <TouchableOpacity onPress={() => router.back()} style={s.back} activeOpacity={0.7} accessibilityLabel="Back">
        <Text style={s.backIcon}>‹</Text>
      </TouchableOpacity>
      <PersonRow name={name} sub={[username ? `@${username}` : null, since ? `your trainee since ${monthYear(since)}` : null].filter(Boolean).join(' · ')} />
      {failed && <Text style={s.note}>Couldn't load {first}'s runs. Check your connection and pull down to try again.</Text>}
      {sum && (
        <>
          <View style={s.lime}>
            <Text style={s.limeEyebrow}>LAST 30 DAYS</Text>
            <Text style={s.limeValue}>{fmtDistance(sum.d30.km, units.dist)}</Text>
            <Text style={s.limeText}>
              {sum.d30.runs} {sum.d30.runs === 1 ? 'run' : 'runs'}
              {sum.d30.pace > 0 ? ` · avg ${fmtPace(sum.d30.pace, units.dist)}` : ''}
              {sum.d30.zone ? ` · Z${sum.d30.zone.n} ${sum.d30.zone.pct}%` : ''}
            </Text>
          </View>
          <View style={s.card}>
            <Text style={s.eyebrow}>THIS WEEK</Text>
            <Text style={s.value}>{fmtDistance(sum.week.km, units.dist)} · {sum.week.runs} {sum.week.runs === 1 ? 'run' : 'runs'}</Text>
          </View>
          <View style={s.card} accessible accessibilityLabel={`Last 8 weeks: ${sum.weeks.map(w => fmtDistance(w.km, units.dist)).join(', ')}`}>
            <Text style={s.eyebrow}>LAST 8 WEEKS</Text>
            <View style={s.bars}>
              {sum.weeks.map(w => (
                <View key={w.from} style={s.barCol}>
                  {w.km > 0 && <View style={[s.bar, { height: BAR_H * w.km / maxWeek }, w.km === maxWeek && { backgroundColor: palette.running }]} />}
                </View>
              ))}
            </View>
          </View>
          <Text style={s.label}>RUNS</Text>
        </>
      )}
    </View>
  )

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      {source ? (
        <RunSourceProvider value={source}>
          <FlatList
            data={source.runs}
            keyExtractor={r => r.id}
            contentContainerStyle={s.list}
            ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={colors.textSecondary} />}
            ListHeaderComponent={header}
            renderItem={({ item }) => <RunCard run={item} unit={units.dist} isNew={isNewRun(item, before)} />}
            ListEmptyComponent={<Text style={s.note}>No runs from {first} yet.</Text>}
            ListFooterComponent={
              <TouchableOpacity onPress={remove} activeOpacity={0.7} style={s.remove}><Text style={s.removeText}>Remove trainee</Text></TouchableOpacity>
            }
          />
        </RunSourceProvider>
      ) : (
        <View style={s.list}>
          {header}
          {!failed && <ActivityIndicator style={{ marginTop: 40 }} color={colors.textSecondary} />}
        </View>
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  safe:     { flex: 1, backgroundColor: colors.bgApp },
  list:     { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32 },
  head:     { gap: 12, marginBottom: 10 },
  back:     { width: 46, height: 44, borderRadius: 15, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontFamily: fonts.body, fontSize: 28, lineHeight: 30, color: colors.textPrimary, marginTop: -3 },
  note:     { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  lime:        { backgroundColor: colors.highlight, borderRadius: 18, padding: 16, gap: 4 },
  limeEyebrow: { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', letterSpacing: 0.4, color: colors.ink },
  limeValue:   { fontFamily: fonts.mono, fontSize: 26, fontWeight: '600', color: colors.ink },
  limeText:    { fontFamily: fonts.body, fontSize: 13, color: colors.ink },
  card:     { backgroundColor: colors.bgSurface, borderRadius: 18, padding: 16, gap: 6 },
  eyebrow:  { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', letterSpacing: 0.4, color: colors.textSecondary },
  value:    { fontFamily: fonts.mono, fontSize: 18, fontWeight: '500', color: colors.textPrimary },
  bars:     { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: BAR_H, marginTop: 4 },
  barCol:   { flex: 1, height: BAR_H, justifyContent: 'flex-end' },
  bar:      { backgroundColor: palette.runningPale, borderRadius: 4 },
  label:    { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', letterSpacing: 0.4, color: colors.textSecondary, marginTop: 10 },
  remove:     { alignItems: 'center', paddingVertical: 20 },
  removeText: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.danger },
})
