// RA-88: a coach searches and filters one trainee's runs, like their own in the Runs tab. Read-only, nothing stored.
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { RefreshControl, ScrollView, SectionList, StyleSheet, Text, View, type RefreshControlProps } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useNews } from '../../../src/achievements/useAchievements'
import type { TraineeSet } from '../../../src/coach/coach'
import { FiltersSheet } from '../../../src/components/FiltersSheet'
import { ROW_LIST, RunCard, RunCardBones } from '../../../src/components/RunCard'
import { MonthHeader, SORTS, type RunSection } from '../../../src/components/RunPickerList'
import { RunSearchChips } from '../../../src/components/RunSearchChips'
import { Bone, Skeleton } from '../../../src/components/Skeleton'
import { Gone, RunSourceProvider, useTraineeSource } from '../../../src/run/RunSource'
import { useRunSearch } from '../../../src/runs/useRunSearch'
import { useCoachStore } from '../../../src/store/useCoachStore'
import { useUnits } from '../../../src/store/useProfileStore'
import { font, palette, shape } from '../../../src/utils/tokens'

export default function TraineeRunsPage() {
  const { tid, name } = useLocalSearchParams<{ tid: string; name: string }>()
  const first = name?.split(' ')[0] || 'Trainee'
  const set = useCoachStore(s => s.trainees[tid])
  const source = useTraineeSource(tid)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const load = async () => setFailed(!(await useCoachStore.getState().loadTrainee(tid)))
  const pull = async () => { setRefreshing(true); await load(); setRefreshing(false) }
  // the trainee page has just loaded them; only a start on this page finds nothing
  useEffect(() => { if (!useCoachStore.getState().trainees[tid]) load() }, [tid])

  const refresh = <RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />
  const note = failed ? <Text style={s.note}>Couldn't load {first}'s runs. Check your connection and pull down to try again.</Text> : null

  return (
    <>
      <Stack.Screen options={{ title: `${first}'s runs` }} />
      {set === 'gone' ? <Gone text={`${first} isn't your trainee any more.`} />
        : set && source ? (
          <RunSourceProvider value={source}>
            <List set={set} first={first} refresh={refresh} note={note} />
          </RunSourceProvider>
        ) : (
          <ScrollView style={shape.screen} contentInsetAdjustmentBehavior="automatic" refreshControl={refresh}>
            {note ?? (
              <Skeleton style={s.bones}>
                <View style={s.month}><Bone text={font.section} w={120} /><Bone text={font.caption} w={150} /></View>
                {[0, 1, 2, 3, 4, 5].map(i => <RunCardBones key={i} />)}
              </Skeleton>
            )}
          </ScrollView>
        )}
    </>
  )
}

function List({ set, first, refresh, note }: { set: TraineeSet; first: string; refresh: ReactElement<RefreshControlProps>; note: ReactNode }) {
  const units = useUnits()
  const q = useRunSearch({ runs: set.runs, types: set.types, typeMap: set.typeMap, eff: set.eff })
  const [sheet, setSheet] = useState(false)
  useEffect(() => {  // RA-37: no full-screen moment over the open sheet
    useNews.setState({ hold: sheet })
    return () => useNews.setState({ hold: false })
  }, [sheet])

  return (
    <View style={shape.screen}>
      <Stack.SearchBar
        ref={q.searchRef}
        placeholder={`Search ${first}'s runs`}
        placement="stacked"
        hideWhenScrolling={false}
        hideNavigationBar={false}
        autoCapitalize="none"
        onChangeText={e => q.onType(e.nativeEvent.text)}
        onSearchButtonPress={q.onSubmit}
        onCancelButtonPress={q.clearSearch}
      />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="line.3.horizontal.decrease"
          accessibilityLabel={q.active ? `Filters, ${q.active} on` : 'Filters'}
          selected={q.active > 0}
          onPress={() => setSheet(true)}
        />
        <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="More options">
          <Stack.Toolbar.Menu title="Sort by" icon="arrow.up.arrow.down">
            {SORTS.map(x => (
              <Stack.Toolbar.MenuAction key={x.key} isOn={q.sort === x.key} onPress={() => q.setSort(x.key)}>{x.label}</Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.MenuAction isOn={q.allTime} onPress={() => q.setAllTime(v => !v)}>All time</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>

      <RunSearchChips q={q} />
      {note}
      <SectionList
        {...ROW_LIST}
        sections={q.sections}
        keyExtractor={run => run.id}
        stickySectionHeadersEnabled
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={refresh}
        renderSectionHeader={({ section }) => (q.allTime ? null : (
          <MonthHeader section={section as RunSection} badge={q.active ? { name: 'Filtered', color: palette.runningStrong } : null} />
        ))}
        renderSectionFooter={() => <View style={{ height: 14 }} />}
        extraData={[q.tokens, units.dist, units.temp]}
        renderItem={({ item }) => <RunCard run={item} unit={units.dist} extra={q.extra(item)} />}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        contentContainerStyle={s.list}
        ListEmptyComponent={
          <Text style={s.empty}>
            {set.runs.length === 0 ? `No runs from ${first} yet.` : q.searching ? 'No runs match your search.' : 'No runs match these filters.'}
          </Text>
        }
      />
      <FiltersSheet visible={sheet} filters={q.filters} types={set.types} subs={q.subs} onChange={q.setFilters} onClose={() => setSheet(false)} />
    </View>
  )
}

const s = StyleSheet.create({
  list:  { paddingHorizontal: 16, paddingBottom: 32 },
  bones: { paddingHorizontal: 16, gap: 10 },
  month: { paddingTop: 16, gap: 4 },   // as MonthHeader
  note:  { ...font.caption, paddingHorizontal: 16, paddingVertical: 8 },
  empty: { ...font.support, textAlign: 'center', paddingTop: 60 },
})
