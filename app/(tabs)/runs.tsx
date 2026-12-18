import { Alert, Image, RefreshControl, ScrollView, SectionList, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useEffect, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { RunCard } from '../../src/components/RunCard'
import {
  FilterPill, MonthHeader, SORTS, buildSections, pick, pickRunType, type RunSection, type SortKey,
} from '../../src/components/RunPickerList'
import { useNews } from '../../src/achievements/useAchievements'
import { FriendsFeed } from '../../src/components/FriendsFeed'
import { TraineesList } from '../../src/components/TraineesList'
import { useCoachStore } from '../../src/store/useCoachStore'
import { FiltersSheet } from '../../src/components/FiltersSheet'
import { activeCount, chips as filterChips, clearGroup, keep, NO_FILTERS, subOptions, UNCLASSIFIED, type RunFilters } from '../../src/runs/filters'
import { importNewRuns } from '../../src/healthkit/importRuns'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore, useTypeMap } from '../../src/store/useRunTypeStore'
import { matchedValue, matches, search, splitDraft, suggest, textToken, type Ctx, type Token } from '../../src/search/search'
import { useEffectiveSubTypes } from '../../src/subtypes/useSubTypes'
import { key, label } from '../../src/subtypes/subtypes'
import type { Run } from '../../src/types'
import { fmtDate } from '../../src/utils/format'
import { buttons, colors, fonts } from '../../src/utils/tokens'

const SIDE_LABEL = { mine: 'Mine', friends: 'Friends', trainees: 'Trainees' } as const

const BAR_SPACE = 76 // extra list bottom padding while the compare bar is showing

export default function Runs() {
  const runs = useRunStore(s => s.runs)
  const units = useUnits()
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
      next = [...next, tok]
    })
    setPills(next)
  }
  function onType(text: string) {
    const { commits, rest } = splitDraft(text)
    // the term just finished keeps the chip it showed while typing
    if (commits.length) commit(commits, commits[0] === draft.trim() && draftToken ? draftToken : undefined)
    setDraft(rest)
  }
  function pickChip(tok: Token) {
    setPills([...pills, tok])
    setDraft('')
  }
  function onSubmit() {
    if (draftToken) pickChip(draftToken)
  }
  function onKey(k: string) {
    if (k === 'Backspace' && draft === '' && pills.length) setPills(p => p.slice(0, -1))
  }
  function clearSearch() {
    setPills([])
    setDraft('')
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
  // Tab screens stay mounted, so the mode persists until ✕ / Done / icon re-tap.
  const [mode, setMode] = useState<'none' | 'compare' | 'bulk'>('none')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [side, setSide] = useState<'mine' | 'friends' | 'trainees'>('mine')  // RA-48, RA-49
  const friends = useFriendsStore(s => s.home?.friends.length ?? 0)
  const coaching = useCoachStore(s => (s.home?.trainees.length ?? 0) > 0)  // the Trainees side only for a coach
  useEffect(() => { if (side === 'trainees' && !coaching) setSide('mine') }, [coaching])

  // Arriving from the Dashboard "All runs": the tab may still be on the Friends side.
  useEffect(() => {
    if (!mine) return
    setSide('mine')
    router.setParams({ mine: undefined })
  }, [mine])

  // Arriving from Run Detail's "Choose from all runs": start fresh with that run checked.
  useEffect(() => {
    if (!select) return
    setSide('mine')
    setMode('compare')
    setSelectedIds([select])
    router.setParams({ select: undefined })
  }, [select])

  // Arriving from the Dashboard "Set all N": bulk mode with every waiting run checked.
  useEffect(() => {
    if (!bulk) return
    setSide('mine')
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

  // newer run first → A, older → B
  const pair = mode === 'compare' && selectedIds.length === 2
    ? selectedIds
        .map(id => runs.find(r => r.id === id))
        .filter((r): r is Run => r !== undefined)
        .sort((x, y) => y.date.localeCompare(x.date))
    : null

  const sortLabel = SORTS.find(x => x.key === sort)!.label

  const sides = (
    <View style={s.sides}>
      {(coaching ? ['mine', 'friends', 'trainees'] as const : ['mine', 'friends'] as const).map(x => (
        <TouchableOpacity key={x} style={[s.side, side === x && s.sideOn]} activeOpacity={0.7} accessibilityRole="button"
          accessibilityState={{ selected: side === x }} onPress={() => { exitSelection(); setSide(x) }}>
          <Text style={[s.sideText, side === x && s.sideTextOn]}>{SIDE_LABEL[x]}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )

  if (side === 'trainees' && coaching) return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <View style={s.top}>
        <View style={s.titleRow}><Text style={s.title}>Runs</Text></View>
        {sides}
      </View>
      <TraineesList />
    </SafeAreaView>
  )

  if (side === 'friends') return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <View style={s.top}>
        <View style={s.titleRow}>
          <Text style={s.title}>Runs</Text>
          <TouchableOpacity hitSlop={8} onPress={() => router.push('/friends')}>
            <Text style={s.selectText}>Friends{friends ? ` (${friends})` : ''} ›</Text>
          </TouchableOpacity>
        </View>
        {sides}
      </View>
      <FriendsFeed />
    </SafeAreaView>
  )

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      <View style={s.top}>
        <View style={s.titleRow}>
          <Text style={s.title}>Runs</Text>
          <TouchableOpacity hitSlop={8} onPress={() => enterMode(mode === 'bulk' ? 'none' : 'bulk')}>
            <Text style={s.selectText}>{mode === 'bulk' ? 'Done' : 'Select'}</Text>
          </TouchableOpacity>
        </View>

        {sides}

        <View style={s.searchRow}>
          <View style={s.search}>
            {pills.map((p, i) => (
              <TouchableOpacity key={`${i}-${p.label}`} style={s.pill} onPress={() => setPills(pills.filter((_, j) => j !== i))}>
                <Text style={s.pillText}>{p.label}  ✕</Text>
              </TouchableOpacity>
            ))}
            <TextInput
              style={s.searchInput}
              value={draft}
              onChangeText={onType}
              onSubmitEditing={onSubmit}
              onKeyPress={e => onKey(e.nativeEvent.key)}
              placeholder={pills.length ? '' : 'Search your runs'}
              placeholderTextColor={colors.textSecondary}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {searching && (
              <TouchableOpacity hitSlop={8} onPress={clearSearch}>
                <Text style={s.clear}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          {/* Figma "+" slot → compare-mode toggle */}
          <TouchableOpacity
            style={[s.compareBtn, mode === 'compare' && s.compareBtnOn]}
            onPress={() => enterMode(mode === 'compare' ? 'none' : 'compare')}
          >
            <Image
              source={require('../../assets/compare.png')}
              style={[s.compareIcon, { tintColor: mode === 'compare' ? colors.ink : colors.textPrimary }]}
            />
          </TouchableOpacity>
        </View>
        {showChips && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
            {chips.map((c, i) => (
              <TouchableOpacity key={c.token.label} style={[s.chip, i === 0 && s.chipOn]} onPress={() => pickChip(c.token)}>
                <Text style={[s.chipText, i === 0 && s.chipTextOn]}>{c.token.label} · {c.count}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        <View style={s.filters}>
          <FilterPill label={active ? `Filters · ${active}` : 'Filters'} tint={active ? colors.accent : undefined} onPress={() => setSheet(true)} />
          <FilterPill label={sortLabel} onPress={() => pick('Sort by', SORTS.map(x => x.label), i => setSort(SORTS[i].key))} />
          <View style={s.toggle}>
            <Text style={s.toggleText}>All time</Text>
            <Switch value={allTime} onValueChange={setAllTime} trackColor={{ true: colors.lime, false: colors.bgElevated }} thumbColor={allTime ? colors.ink : colors.textPrimary} />
          </View>
        </View>
        {chipList.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {chipList.map(c => (
              <TouchableOpacity key={c.group} style={s.pill} onPress={() => setFilters(clearGroup(filters, c.group))}>
                <Text style={s.pillText}>{c.label}  ✕</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={run => run.id}
        stickySectionHeadersEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.textSecondary} />}
        renderSectionHeader={({ section }) => (allTime ? null : (
          <MonthHeader section={section as RunSection} badge={active ? { name: 'Filtered', color: colors.accent } : null} />
        ))}
        renderSectionFooter={() => <View style={{ height: 14 }} />}
        extraData={[mode, selectedIds, tokens, units.dist, units.temp]}
        renderItem={({ item }) => (
          <RunCard
            run={item}
            unit={units.dist}
            checked={mode !== 'none' ? selectedIds.includes(item.id) : undefined}
            onPress={() => onPressRun(item)}
            extra={searching ? matchedValue(item, tokens, units.temp) : null}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        contentContainerStyle={[s.listContent, (pair || mode === 'bulk') && { paddingBottom: 32 + BAR_SPACE }]}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyText}>{searching ? 'No runs match your search.' : active ? 'No runs match these filters.' : 'No runs yet.'}</Text>
          </View>
        }
      />

      {pair && pair.length === 2 && (
        <View style={s.bar}>
          <Text style={s.barText} numberOfLines={1}>
            {fmtDate(pair[0].date)} vs {fmtDate(pair[1].date)}
          </Text>
          <TouchableOpacity
            style={s.barBtn}
            onPress={() => router.push({ pathname: '/compare/result', params: { a: pair[0].id, b: pair[1].id } })}
          >
            <Text style={s.barBtnText}>Compare ›</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={exitSelection} hitSlop={8}>
            <Text style={s.barClose}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {mode === 'bulk' && (
        <View style={s.bar}>
          <TouchableOpacity hitSlop={8} onPress={() => setSelectedIds(allChecked ? [] : visibleIds)}>
            <Text style={s.barLink}>{allChecked ? 'Deselect all' : 'Select all'}</Text>
          </TouchableOpacity>
          <Text style={[s.barText, { textAlign: 'center' }]} numberOfLines={1}>{chosen.length} selected</Text>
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
          <TouchableOpacity onPress={exitSelection} hitSlop={8}>
            <Text style={s.barClose}>✕</Text>
          </TouchableOpacity>
        </View>
      )}
      <FiltersSheet visible={sheet} filters={filters} types={types} subs={subs} onChange={setFilters} onClose={() => setSheet(false)} />
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  safe:        { flex: 1, backgroundColor: colors.bgApp },
  top:         { paddingHorizontal: 24, paddingTop: 14, gap: 16, paddingBottom: 6 },
  title:       { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },

  sides:       { flexDirection: 'row', backgroundColor: colors.bgElevated, borderRadius: 12, padding: 3 },
  side:        { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 9 },
  sideOn:      { backgroundColor: colors.accent },
  sideText:    { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  sideTextOn:  { color: colors.ink },
  titleRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  selectText:  { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.lime },
  searchRow:   { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  search:      { flex: 1, minHeight: 44, borderRadius: 15, backgroundColor: colors.bgSurface, flexDirection: 'row', flexWrap: 'wrap',
                 alignItems: 'center', alignContent: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6 },  // alignContent: a wrapping box packs its lines at the top otherwise, so the text sat high
  searchInput: { flex: 1, minWidth: 80, fontFamily: fonts.body, fontSize: 12, color: colors.textPrimary, paddingVertical: 4 },
  pill:        { backgroundColor: colors.bgElevated, borderRadius: 10, paddingVertical: 4, paddingHorizontal: 8 },
  pillText:    { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.textPrimary },
  clear:       { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary, paddingHorizontal: 4 },
  chips:       { gap: 8 },
  chip:        { borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: colors.bgElevated },
  chipOn:      buttons.outline,
  chipText:    { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.textSecondary },
  chipTextOn:  { color: colors.lime },
  compareBtn:  { width: 46, height: 44, borderRadius: 15, backgroundColor: colors.bgElevated, alignItems: 'center', justifyContent: 'center' },
  compareBtnOn: { backgroundColor: colors.lime },
  compareIcon: { width: 20, height: 20 },

  filters:     { flexDirection: 'row', gap: 10, alignItems: 'center' },
  toggle:      { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  toggleText:  { fontFamily: fonts.body, fontSize: 12, fontWeight: '600', color: colors.textSecondary },

  listContent: { paddingHorizontal: 24, paddingBottom: 32 },
  empty:       { alignItems: 'center', paddingTop: 60 },
  emptyText:   { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted },

  bar:        { position: 'absolute', left: 24, right: 24, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12,
                backgroundColor: colors.bgElevated, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14,
                shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  barText:    { flex: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  barBtn:     buttons.primary,
  barBtnText: buttons.primaryText,
  barLink:     { fontFamily: fonts.body, fontSize: 12, fontWeight: '600', color: colors.lime },
  barClose:   { fontFamily: fonts.body, fontSize: 18, color: colors.textSecondary },
})
