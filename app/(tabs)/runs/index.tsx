// Runs tab: Runs | Progress. Runs = all runs with the native search bar, Filters on the left of the bar and a … menu on the right.
// Progress = Targets + Achievements. Each side is built when first shown, then stays mounted, so each keeps its scroll position.
import { Alert, RefreshControl, SectionList, StyleSheet, Text, TouchableOpacity, View, type ViewProps } from 'react-native'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { SafeAreaView } from 'react-native-screens/experimental'
import { ROW_LIST, RunCard } from '../../../src/components/RunCard'
import { MonthHeader, SORTS, pickRunType, type RunSection } from '../../../src/components/RunPickerList'
import { RunSearchChips } from '../../../src/components/RunSearchChips'
import { useNews } from '../../../src/achievements/useAchievements'
import { FiltersSheet } from '../../../src/components/FiltersSheet'
import { Icon } from '../../../src/components/Icon'
import { ProgressView } from '../../../src/components/ProgressView'
import { Segmented } from '../../../src/components/Segmented'
import { Side } from '../../../src/components/Side'
import { NO_FILTERS } from '../../../src/runs/filters'
import { useRunSearch } from '../../../src/runs/useRunSearch'
import { importNewRuns } from '../../../src/healthkit/importRuns'
import { prepare, useDraft } from '../../../src/merge/actions'
import { problem } from '../../../src/merge/merge'
import { useRunMenu } from '../../../src/run/useRunMenu'
import { useFriendsStore } from '../../../src/store/useFriendsStore'
import { useUnits } from '../../../src/store/useProfileStore'
import { useMine } from '../../../src/store/useRaceStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useRunTypeStore, useTypeMap } from '../../../src/store/useRunTypeStore'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import type { Run } from '../../../src/types'
import { fmtDate } from '../../../src/utils/format'
import { buttons, font, palette } from '../../../src/utils/tokens'
import { useRemembered } from '../../../src/utils/useRemembered'

const VIEWS = [{ key: 'runs', label: 'Runs' }, { key: 'progress', label: 'Progress' }] as const

const BAR_SPACE = 76 // extra list bottom padding while the compare bar is showing

// Floats over the list: Liquid Glass on iOS 26+, a plain card before that.
function FloatingBar({ children }: ViewProps) {
  return isLiquidGlassAvailable()
    ? <GlassView style={s.bar} glassEffectStyle="regular" colorScheme="light">{children}</GlassView>
    : <View style={[s.bar, s.barFlat]}>{children}</View>
}

export default function Runs() {
  const runs = useRunStore(s => s.runs)
  const units = useUnits()
  const [view, setView] = useRemembered('runs', 'runs', ['runs', 'progress'] as const)
  const eff = useEffectiveSubTypes()
  const types = useRunTypeStore(s => s.types)
  const typeMap = useTypeMap()
  const q = useRunSearch({ runs, types, typeMap, eff, remember: true })  // RA-35 search + RA-17 filters
  const { sections, active } = q
  const [sheet, setSheet] = useState(false)

  useEffect(() => useNews.setState({ hold: sheet }), [sheet])  // RA-37: no full-screen moment over the open sheet

  const [refreshing, setRefreshing] = useState(false)
  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([importNewRuns(), useFriendsStore.getState().loadMine()])  // the import syncs first
    setRefreshing(false)
  }

  const router = useRouter()
  const { select, bulk, mine } = useLocalSearchParams<{ select?: string; bulk?: string; mine?: string }>()
  const setType = useRunStore(s => s.setType)
  // compare = pick 2 runs to compare; bulk = set one type on many runs (RA-39).
  // Tab screens stay mounted, so the mode persists until Done / the bar's ✕.
  const [mode, setMode] = useState<'none' | 'compare' | 'bulk'>('none')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Arriving from the Dashboard "All runs": the tab may still be on Progress.
  useEffect(() => {
    if (!mine) return
    setView('runs')
    router.setParams({ mine: undefined })
  }, [mine])

  // Arriving from Run Detail's "Choose from all runs": start fresh with that run checked.
  useEffect(() => {
    if (!select) return
    setView('runs')
    setMode('compare')
    setSelectedIds([select])
    router.setParams({ select: undefined })
  }, [select])

  // Arriving from the Dashboard "Set all N": bulk mode with every waiting run checked.
  useEffect(() => {
    if (!bulk) return
    setView('runs')
    setMode('bulk')
    q.setFilters(NO_FILTERS)
    q.setAllTime(false)
    q.clearSearch()
    setSelectedIds(useRunStore.getState().runs.filter(r => r.needsType).map(r => r.id))
    router.setParams({ bulk: undefined })
  }, [bulk])

  const asked = useRef(0)   // RA-66: changes when a merge that is being read is not wanted any more
  function enterMode(m: 'none' | 'compare' | 'bulk') {
    asked.current++
    setMode(m)
    setSelectedIds([])
  }
  const exitSelection = () => enterMode('none')
  function switchView(v: 'runs' | 'progress') {
    exitSelection()
    if (v === 'progress') q.dropDraft()  // the search field leaves with its side; pills stay
    setView(v)
  }

  // switchView only calls state setters, so a bar built per `view` never goes stale
  const bar = useMemo(() => ({ headerTitle: () => <Segmented options={VIEWS} value={view} onChange={switchView} width={220} /> }), [view])  // same object between renders, so the bar isn't re-set every time

  // Bulk acts only on runs the current filter shows, so a filter change can't hide checked runs.
  const visibleIds = sections.flatMap(sec => sec.data.map(r => r.id))
  const visible = new Set(visibleIds)
  const chosen = selectedIds.filter(id => visible.has(id))
  const allChecked = visibleIds.length > 0 && chosen.length === visibleIds.length

  function onPressRun(run: Run) {
    if (mode === 'none') {
      router.push(`/run/${run.id}`)
      return
    }
    if (selectedIds.includes(run.id)) {
      setSelectedIds(ids => ids.filter(id => id !== run.id))
      return
    }
    if (mode === 'bulk') {
      setSelectedIds(ids => (ids.includes(run.id) ? ids : [...ids, run.id]))
      return
    }
    if (selectedIds.length >= 2) {
      Alert.alert('You can compare only 2 runs. Uncheck one first.')
      return
    }
    // guard inside the updater too: two fast taps before a re-render can't add a dup or a 3rd run
    setSelectedIds(ids => (ids.includes(run.id) || ids.length >= 2 ? ids : [...ids, run.id]))
  }

  const press = useRef(onPressRun)
  press.current = onPressRun
  const pressRow = useCallback((run: Run) => press.current(run), [])   // stable, so RunCard's memo works

  const menu = useRunMenu()
  useFocusEffect(useCallback(() => { useFriendsStore.getState().loadMine() }, []))   // kudos and comment numbers in the rows
  const races = useMine()
  const [reading, setReading] = useState(false)   // RA-66: Apple Health is being read
  useFocusEffect(useCallback(() => () => { asked.current++ }, []))
  const why = mode === 'bulk' ? problem(chosen, runs, id => races.find(m => m.row.run_id === id)?.name ?? null) : null
  const merge = async () => {
    if (why) return Alert.alert("Can't merge", why)
    const mine = ++asked.current
    setReading(true)
    const failed = await prepare(chosen)
    setReading(false)
    if (mine !== asked.current) { useDraft.setState({ draft: null }); return }   // Done was tapped, or the page was left
    if (failed) return Alert.alert("Can't merge", failed)
    exitSelection()
    router.push('/merge')
  }

  // newer run first → A, older → B
  const pair = mode === 'compare' && selectedIds.length === 2
    ? selectedIds
        .map(id => runs.find(r => r.id === id))
        .filter((r): r is Run => r !== undefined)
        .sort((x, y) => y.date.localeCompare(x.date))
    : null
  const barShown = (pair && pair.length === 2) || mode === 'bulk'

  return (
    <>
      <Stack.Screen options={bar} />
      {view === 'runs' && (
        <Stack.SearchBar
          ref={q.searchRef}
          placeholder="Search your runs"
          placement="stacked"
          hideWhenScrolling={false}
          hideNavigationBar={false}  // Filters and the menu stay reachable while searching
          autoCapitalize="none"
          onChangeText={e => q.onType(e.nativeEvent.text)}
          onSearchButtonPress={q.onSubmit}
          onCancelButtonPress={q.clearSearch}
        />
      )}
      {/* Children come and go with the side and the mode; an empty toolbar clears the bar.
          One button on each side keeps the switch in the middle: two on the right pushed it left, so it jumped while it was gliding. */}
      <Stack.Toolbar placement="left">
        {view === 'runs' && (
          <Stack.Toolbar.Button
            icon="line.3.horizontal.decrease"
            accessibilityLabel={active ? `Filters, ${active} on` : 'Filters'}
            selected={active > 0}
            onPress={() => setSheet(true)}
          />
        )}
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        {view === 'runs' && mode === 'none' && (
          <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="More options">
            <Stack.Toolbar.MenuAction icon="checkmark.circle" onPress={() => enterMode('bulk')}>Select runs</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction icon="arrow.left.arrow.right" onPress={() => enterMode('compare')}>Compare two runs</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.Menu title="Sort by" icon="arrow.up.arrow.down">
              {SORTS.map(x => (
                <Stack.Toolbar.MenuAction key={x.key} isOn={q.sort === x.key} onPress={() => q.setSort(x.key)}>{x.label}</Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
            <Stack.Toolbar.MenuAction isOn={q.allTime} onPress={() => q.setAllTime(v => !v)}>All time</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        )}
        {view === 'runs' && mode !== 'none' && (
          <Stack.Toolbar.Button variant="done" onPress={exitSelection}>Done</Stack.Toolbar.Button>
        )}
      </Stack.Toolbar>

      <Side on={view === 'runs'}>
        <RunSearchChips q={q} />

        <SectionList
          {...ROW_LIST}
          sections={sections}
          keyExtractor={run => run.id}
          stickySectionHeadersEnabled
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.inkSecondary} />}
          renderSectionHeader={({ section }) => (q.allTime ? null : (
            <MonthHeader section={section as RunSection} badge={active ? { name: 'Filtered', color: palette.runningStrong } : null} />
          ))}
          renderSectionFooter={() => <View style={{ height: 14 }} />}
          extraData={[mode, selectedIds, q.tokens, units.dist, units.temp]}
          renderItem={({ item }) => (
            <RunCard
              run={item}
              unit={units.dist}
              checked={mode !== 'none' ? selectedIds.includes(item.id) : undefined}
              onPress={pressRow}
              menu={mode === 'none' ? menu : undefined}
              extra={q.extra(item)}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          contentContainerStyle={[s.listContent, barShown && { paddingBottom: 32 + BAR_SPACE }]}
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={font.support}>{q.searching ? 'No runs match your search.' : active ? 'No runs match these filters.' : 'No runs yet.'}</Text>
            </View>
          }
        />

        {/* bottom edge = above the native tab bar; box-none lets touches reach the list around the bar */}
        {barShown && (
          <SafeAreaView edges={{ bottom: true }} style={s.barHost} pointerEvents="box-none">
            <FloatingBar>
              {pair && pair.length === 2 ? (
                <>
                  <Text style={s.barText} numberOfLines={1}>
                    {fmtDate(pair[0].date)} vs {fmtDate(pair[1].date)}
                  </Text>
                  <TouchableOpacity
                    style={s.barBtn} hitSlop={4}
                    onPress={() => router.push({ pathname: '/compare/result', params: { a: pair[0].id, b: pair[1].id } })}
                  >
                    <Text style={s.barBtnText}>Compare</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={exitSelection} hitSlop={14} accessibilityLabel="Stop comparing">
                    <Icon name="xmark" size={15} color={palette.inkSecondary} weight="semibold" />
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity hitSlop={12} onPress={() => setSelectedIds(allChecked ? [] : visibleIds)} accessibilityRole="button" accessibilityLabel={allChecked ? 'Deselect all' : 'Select all'}>
                    <Text style={s.barLink}>{allChecked ? 'None' : 'All'}</Text>
                  </TouchableOpacity>
                  <Text style={[s.barText, { textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit>{chosen.length} selected</Text>
                  <TouchableOpacity style={[buttons.link, (!!why || reading) && { opacity: 0.4 }]} hitSlop={8} disabled={reading} onPress={merge}
                    accessibilityRole="button" accessibilityLabel="Merge runs" accessibilityHint={why ?? undefined}>
                    <Text style={s.barLink}>{reading ? 'Reading…' : 'Merge'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.barBtn, chosen.length === 0 && { opacity: 0.4 }]}
                    disabled={chosen.length === 0}
                    onPress={() =>
                      pickRunType(`Set type for ${chosen.length} run${chosen.length === 1 ? '' : 's'}`, undefined, id => {
                        setType(chosen, id)
                        exitSelection()
                      })}
                  >
                    <Text style={s.barBtnText}>Set type</Text>
                  </TouchableOpacity>
                </>
              )}
            </FloatingBar>
          </SafeAreaView>
        )}
      </Side>

      <Side on={view === 'progress'}><ProgressView /></Side>

      <FiltersSheet visible={sheet} filters={q.filters} types={types} subs={q.subs} onChange={q.setFilters} onClose={() => setSheet(false)} />
    </>
  )
}

const s = StyleSheet.create({
  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  empty:       { alignItems: 'center', paddingTop: 60 },

  barHost:    { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingBottom: 8 },
  bar:        { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 14 },
  barFlat:    { backgroundColor: palette.card },
  barText:    { ...font.support, fontWeight: '600', color: palette.ink, flex: 1 },
  barBtn:     buttons.primary,
  barBtnText: buttons.primaryText,
  barLink:    buttons.linkText,
})
