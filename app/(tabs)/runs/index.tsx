// Runs tab: Runs | Progress. Runs = all runs with the native search bar, Filters on the left of the bar and a … menu on the right.
// Progress = Targets + Achievements. Each side is built when first shown, then stays mounted, so each keeps its scroll position.
import { Alert, RefreshControl, ScrollView, SectionList, StyleSheet, Text, TouchableOpacity, View, type ViewProps } from 'react-native'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import type { SearchBarCommands } from 'react-native-screens'
import { SafeAreaView } from 'react-native-screens/experimental'
import { ROW_LIST, RunCard } from '../../../src/components/RunCard'
import { MonthHeader, SORTS, buildSections, pickRunType, type RunSection, type SortKey } from '../../../src/components/RunPickerList'
import { useNews } from '../../../src/achievements/useAchievements'
import { FiltersSheet } from '../../../src/components/FiltersSheet'
import { Icon } from '../../../src/components/Icon'
import { ProgressView } from '../../../src/components/ProgressView'
import { Segmented } from '../../../src/components/Segmented'
import { Side } from '../../../src/components/Side'
import { activeCount, chips as filterChips, clearGroup, keep, NO_FILTERS, subOptions, UNCLASSIFIED, type RunFilters } from '../../../src/runs/filters'
import { importNewRuns } from '../../../src/healthkit/importRuns'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useRunTypeStore, useTypeMap } from '../../../src/store/useRunTypeStore'
import { matchedValue, matches, search, splitDraft, suggest, textToken, type Ctx, type Token } from '../../../src/search/search'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import { key, label } from '../../../src/subtypes/subtypes'
import type { Run } from '../../../src/types'
import { fmtDate } from '../../../src/utils/format'
import { buttons, font, palette } from '../../../src/utils/tokens'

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
  const [view, setView] = useState<'runs' | 'progress'>('runs')  // the tab keeps its side while the app is open
  const [sort, setSort] = useState<SortKey>('newest')
  const eff = useEffectiveSubTypes()
  // RA-17: one Filters sheet + All time; nothing stored (resets on restart)
  const types = useRunTypeStore(s => s.types)
  const [picked, setFilters] = useState<RunFilters>(NO_FILTERS)
  const [sheet, setSheet] = useState(false)
  const [allTime, setAllTime] = useState(false)
  // picks that no longer exist (type deleted, sub-type unticked / re-saved) drop out here, so none can get stuck
  const pickedTypes = picked.types.filter(t => t === UNCLASSIFIED || types.some(x => x.id === t))
  const subs = subOptions(runs, eff, pickedTypes)
  const filters: RunFilters = { ...picked, types: pickedTypes, subKeys: picked.subKeys.filter(k => subs.some(o => key(o) === k)) }
  const active = activeCount(filters)
  // RA-35 search: every pill must match; the term being typed counts too, through its first chip.
  const typeMap = useTypeMap()
  const uctx = { dist: units.dist, temp: units.temp }
  const ctx: Ctx = {
    typeName: id => (id ? typeMap[id]?.name ?? null : null),
    subLabel: id => label(eff[id] ?? null, units.dist),
  }
  const [pills, setPills] = useState<Token[]>([])
  const [draft, setDraft] = useState('')
  const searchRef = useRef<SearchBarCommands>(null)  // the native field is uncontrolled; this sets / clears its text
  const base = search(runs, pills, ctx)
  const chips = draft.trim() ? suggest(draft, base, ctx, uctx) : []
  const draftToken = draft.trim() ? chips[0]?.token ?? textToken(draft) : null
  const tokens = draftToken ? [...pills, draftToken] : pills
  const searched = draftToken ? base.filter(r => matches(r, draftToken, ctx)) : base
  const searching = tokens.length > 0
  const showChips = chips.length > 1 || chips.some(c => c.token.metric !== 'text')

  function commit(terms: string[], first?: Token) {
    let next = pills
    terms.forEach((term, i) => {
      const tok = i === 0 && first ? first : suggest(term, search(runs, next, ctx), ctx, uctx)[0]?.token ?? textToken(term)
      if (!next.some(p => p.metric === tok.metric && p.label === tok.label)) next = [...next, tok]  // a late key event can send the same term twice
    })
    setPills(next)
  }
  function onType(text: string) {
    const { commits, rest } = splitDraft(text)
    // the term just finished keeps the chip it showed while typing, also when iOS autocorrected it on the space (the native field can't turn that off)
    if (commits.length) {
      const same = commits[0] === draft.trim() || (commits.length === 1 && rest === '')
      commit(commits, same && draftToken ? draftToken : undefined)
      searchRef.current?.setText(rest)  // may fire onType(rest) again: it has no finished term, so nothing is added twice
    }
    setDraft(rest)
  }
  function pickChip(tok: Token) {
    setPills([...pills, tok])
    setDraft('')
    searchRef.current?.clearText()
  }
  function onSubmit() {  // the keyboard's Search key
    if (draftToken) pickChip(draftToken)
  }
  function clearSearch() {
    setPills([])
    setDraft('')
    searchRef.current?.clearText()
  }

  const subKeyOf = (r: Run) => key(eff[r.id] ?? null)
  const sections = buildSections(searched, active ? r => keep(r, filters, subKeyOf) : null, sort, allTime)
  const chipList = filterChips(filters, {
    typeName: id => (id === UNCLASSIFIED ? 'Unclassified' : typeMap[id]?.name ?? '—'),
    subLabel: k => label(subs.find(o => key(o) === k) ?? null, units.dist) ?? '1 sub-type',
  }, units.dist)

  useEffect(() => useNews.setState({ hold: sheet }), [sheet])  // RA-37: no full-screen moment over the open sheet

  const [refreshing, setRefreshing] = useState(false)
  const refresh = async () => {
    setRefreshing(true)
    await importNewRuns()  // syncs first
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
    setFilters(NO_FILTERS)
    setAllTime(false)
    clearSearch()
    setSelectedIds(useRunStore.getState().runs.filter(r => r.needsType).map(r => r.id))
    router.setParams({ bulk: undefined })
  }, [bulk])

  function enterMode(m: 'none' | 'compare' | 'bulk') {
    setMode(m)
    setSelectedIds([])
  }
  const exitSelection = () => enterMode('none')
  function switchView(v: 'runs' | 'progress') {
    exitSelection()
    if (v === 'progress') setDraft('')  // the search field leaves with its side; pills stay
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
          ref={searchRef}
          placeholder="Search your runs"
          placement="stacked"
          hideWhenScrolling={false}
          hideNavigationBar={false}  // Filters and the menu stay reachable while searching
          autoCapitalize="none"
          onChangeText={e => onType(e.nativeEvent.text)}
          onSearchButtonPress={onSubmit}
          onCancelButtonPress={clearSearch}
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
                <Stack.Toolbar.MenuAction key={x.key} isOn={sort === x.key} onPress={() => setSort(x.key)}>{x.label}</Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
            <Stack.Toolbar.MenuAction isOn={allTime} onPress={() => setAllTime(v => !v)}>All time</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        )}
        {view === 'runs' && mode !== 'none' && (
          <Stack.Toolbar.Button variant="done" onPress={exitSelection}>Done</Stack.Toolbar.Button>
        )}
      </Stack.Toolbar>

      <Side on={view === 'runs'}>
        {(pills.length > 0 || showChips || chipList.length > 0) && (
          <View style={s.top}>
            {pills.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
                {pills.map((p, i) => (
                  <TouchableOpacity key={`${i}-${p.label}`} style={s.pill} hitSlop={CHIP_SLOP} accessibilityLabel={`Remove ${p.label}`} onPress={() => setPills(pills.filter((_, j) => j !== i))}>
                    <Text style={s.pillText}>{p.label}</Text>
                    <Icon name="xmark" size={10} color={palette.inkSecondary} weight="bold" />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            {showChips && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
                {chips.map((c, i) => (
                  <TouchableOpacity key={c.token.label} style={[s.pill, i === 0 && s.chipOn]} hitSlop={CHIP_SLOP} onPress={() => pickChip(c.token)}>
                    <Text style={[s.pillText, i === 0 && s.chipTextOn]}>{c.token.label} · {c.count}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            {chipList.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
                {chipList.map(c => (
                  <TouchableOpacity key={c.group} style={s.pill} hitSlop={CHIP_SLOP} accessibilityLabel={`Remove ${c.label}`} onPress={() => setFilters(clearGroup(filters, c.group))}>
                    <Text style={s.pillText}>{c.label}</Text>
                    <Icon name="xmark" size={10} color={palette.inkSecondary} weight="bold" />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>
        )}

        <SectionList
          {...ROW_LIST}
          sections={sections}
          keyExtractor={run => run.id}
          stickySectionHeadersEnabled
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.inkSecondary} />}
          renderSectionHeader={({ section }) => (allTime ? null : (
            <MonthHeader section={section as RunSection} badge={active ? { name: 'Filtered', color: palette.runningStrong } : null} />
          ))}
          renderSectionFooter={() => <View style={{ height: 14 }} />}
          extraData={[mode, selectedIds, tokens, units.dist, units.temp]}
          renderItem={({ item }) => (
            <RunCard
              run={item}
              unit={units.dist}
              checked={mode !== 'none' ? selectedIds.includes(item.id) : undefined}
              onPress={pressRow}
              extra={searching ? matchedValue(item, tokens, units.temp) : null}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          contentContainerStyle={[s.listContent, barShown && { paddingBottom: 32 + BAR_SPACE }]}
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={font.support}>{searching ? 'No runs match your search.' : active ? 'No runs match these filters.' : 'No runs yet.'}</Text>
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
                    <Text style={s.barBtnText}>Compare ›</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={exitSelection} hitSlop={14} accessibilityLabel="Stop comparing">
                    <Icon name="xmark" size={15} color={palette.inkSecondary} weight="semibold" />
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity hitSlop={12} onPress={() => setSelectedIds(allChecked ? [] : visibleIds)}>
                    <Text style={s.barLink}>{allChecked ? 'Deselect all' : 'Select all'}</Text>
                  </TouchableOpacity>
                  <Text style={[s.barText, { textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit>{chosen.length} selected</Text>
                  <TouchableOpacity
                    style={[s.barBtn, chosen.length === 0 && { opacity: 0.4 }]}
                    disabled={chosen.length === 0}
                    onPress={() =>
                      pickRunType(`Set type for ${chosen.length} run${chosen.length === 1 ? '' : 's'}`, undefined, id => {
                        setType(chosen, id)
                        exitSelection()
                      })}
                  >
                    <Text style={s.barBtnText}>Set type ▾</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={exitSelection} hitSlop={14} accessibilityLabel="Stop selecting">
                    <Icon name="xmark" size={15} color={palette.inkSecondary} weight="semibold" />
                  </TouchableOpacity>
                </>
              )}
            </FloatingBar>
          </SafeAreaView>
        )}
      </Side>

      <Side on={view === 'progress'}><ProgressView /></Side>

      <FiltersSheet visible={sheet} filters={filters} types={types} subs={subs} onChange={setFilters} onClose={() => setSheet(false)} />
    </>
  )
}

// The row is 44 pt high: a horizontal ScrollView cuts off touches outside itself, so the space is inside it.
const CHIP_SLOP = { top: 8, bottom: 8, left: 4, right: 4 }

const s = StyleSheet.create({
  top:         { paddingHorizontal: 16 },
  chips:       { gap: 8, paddingVertical: 8 },
  pill:        { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: palette.fill },
  pillText:    { ...font.caption, fontWeight: '600', color: palette.ink },
  chipOn:      { backgroundColor: palette.runningTint },
  chipTextOn:  { color: palette.ink },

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
