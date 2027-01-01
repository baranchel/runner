# Coach searches a trainee's runs (RA-88) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a coach searches and filters a trainee's runs on a page of its own, the same way as in the Runs tab.

**Architecture:** the search / filter state of the Runs tab moves into the hook `useRunSearch`, and its chip rows into `RunSearchChips`. The new page `app/trainee/[tid]/runs.tsx` uses both with the trainee's runs from `useCoachStore`. The pure logic (`src/search/search.ts`, `src/runs/filters.ts`) doesn't change.

**Tech stack:** Expo SDK 58, expo-router (`Stack.SearchBar`, `Stack.Toolbar`), Zustand. JS only: no migration, no new build.

**Spec:** `docs/superpowers/specs/2027-01-01-coach-search-design.md` (approved by Bar, 2027-01-01). Branch `feature/coach-search`.

## Global constraints

- Commit only after Bar OKs the files and message; no `Co-Authored-By` or AI attribution; push only when Bar says. So the tasks have no commit step; the split is in Task 4.
- A trainee's runs never reach the run store or SQLite. No new server call.
- No raw hex in screens, no all-caps labels. Every list needs `contentInsetAdjustmentBehavior="automatic"`.
- The Runs tab must look and work exactly as before.

---

### Task 1: Shared search state and chips

**Files:** Create `src/runs/useRunSearch.ts`, `src/components/RunSearchChips.tsx`. Modify `app/(tabs)/runs/index.tsx`.

- [ ] **Step 1: Create `src/runs/useRunSearch.ts`**

```ts
// RA-35 search + RA-17 filters as screen state, for whoever's runs are passed in: the Runs tab (own) and
// app/trainee/[tid]/runs.tsx (RA-88, a trainee's). Nothing stored: it lives as long as the screen.
import { useRef, useState } from 'react'
import type { SearchBarCommands } from 'react-native-screens'
import { buildSections, type SortKey } from '../components/RunPickerList'
import { matchedValue, matches, search, splitDraft, suggest, textToken, type Ctx, type Token } from '../search/search'
import { useUnits } from '../store/useProfileStore'
import { key, label } from '../subtypes/subtypes'
import type { Run, RunType, SubType } from '../types'
import { activeCount, chips as filterChips, clearGroup, keep, NO_FILTERS, subOptions, UNCLASSIFIED, type Group, type RunFilters } from './filters'

export function useRunSearch({ runs, types, typeMap, eff }: {
  runs: Run[]; types: RunType[]; typeMap: Record<string, RunType>
  eff: Record<string, SubType | null>   // saved ?? detected sub-type per run
}) {
  const units = useUnits()
  const [sort, setSort] = useState<SortKey>('newest')
  const [allTime, setAllTime] = useState(false)

  const [picked, setFilters] = useState<RunFilters>(NO_FILTERS)
  // picks that no longer exist (type deleted, sub-type unticked / re-saved) drop out here, so none can get stuck
  const pickedTypes = picked.types.filter(t => t === UNCLASSIFIED || types.some(x => x.id === t))
  const subs = subOptions(runs, eff, pickedTypes)
  const filters: RunFilters = { ...picked, types: pickedTypes, subKeys: picked.subKeys.filter(k => subs.some(o => key(o) === k)) }
  const active = activeCount(filters)

  // Every pill must match; the term being typed counts too, through its first chip.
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
  return {
    // the native search field
    searchRef, onType, onSubmit, clearSearch,
    dropDraft: () => setDraft(''),  // the field leaves the screen; pills stay
    // chip rows
    pills, removePill: (i: number) => setPills(pills.filter((_, j) => j !== i)),
    chips: showChips ? chips : [], pickChip,
    filterChips: filterChips(filters, {
      typeName: id => (id === UNCLASSIFIED ? 'Unclassified' : typeMap[id]?.name ?? '—'),
      subLabel: k => label(subs.find(o => key(o) === k) ?? null, units.dist) ?? '1 sub-type',
    }, units.dist),
    clearFilter: (g: Group) => setFilters(clearGroup(filters, g)),
    // filters sheet and menu
    filters, setFilters, subs, active, sort, setSort, allTime, setAllTime,
    // the list
    sections: buildSections(searched, active ? r => keep(r, filters, subKeyOf) : null, sort, allTime),
    searching, tokens,
    extra: (r: Run) => (searching ? matchedValue(r, tokens, units.temp) : null),  // the matched value a row doesn't show itself
  }
}

export type RunSearch = ReturnType<typeof useRunSearch>
```

- [ ] **Step 2: Create `src/components/RunSearchChips.tsx`**

```tsx
// The rows under the search field: pills (tap removes), suggestions for the typed term, active filters (tap clears). Runs tab and RA-88.
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { RunSearch } from '../runs/useRunSearch'
import { font, palette } from '../utils/tokens'
import { Icon } from './Icon'

export function RunSearchChips({ q }: { q: RunSearch }) {
  if (!q.pills.length && !q.chips.length && !q.filterChips.length) return null
  return (
    <View style={s.top}>
      {q.pills.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
          {q.pills.map((p, i) => (
            <TouchableOpacity key={`${i}-${p.label}`} style={s.pill} hitSlop={SLOP} accessibilityLabel={`Remove ${p.label}`} onPress={() => q.removePill(i)}>
              <Text style={s.pillText}>{p.label}</Text>
              <Icon name="xmark" size={10} color={palette.inkSecondary} weight="bold" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      {q.chips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
          {q.chips.map((c, i) => (
            <TouchableOpacity key={c.token.label} style={[s.pill, i === 0 && s.chipOn]} hitSlop={SLOP} onPress={() => q.pickChip(c.token)}>
              <Text style={s.pillText}>{c.token.label} · {c.count}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      {q.filterChips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {q.filterChips.map(c => (
            <TouchableOpacity key={c.group} style={s.pill} hitSlop={SLOP} accessibilityLabel={`Remove ${c.label}`} onPress={() => q.clearFilter(c.group)}>
              <Text style={s.pillText}>{c.label}</Text>
              <Icon name="xmark" size={10} color={palette.inkSecondary} weight="bold" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  )
}

// The row is 44 pt high: a horizontal ScrollView cuts off touches outside itself, so the space is inside it.
const SLOP = { top: 8, bottom: 8, left: 4, right: 4 }

const s = StyleSheet.create({
  top:      { paddingHorizontal: 16 },
  chips:    { gap: 8, paddingVertical: 8 },
  pill:     { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: palette.fill },
  pillText: { ...font.caption, fontWeight: '600', color: palette.ink },
  chipOn:   { backgroundColor: palette.runningTint },
})
```

- [ ] **Step 3: Use both in `app/(tabs)/runs/index.tsx`**

Replace everything from `const [sort, setSort]` to the end of `clearSearch()`, plus the three constants `subKeyOf`, `sections` and `chipList`, with:

```tsx
  const eff = useEffectiveSubTypes()
  const types = useRunTypeStore(s => s.types)
  const typeMap = useTypeMap()
  const q = useRunSearch({ runs, types, typeMap, eff })  // RA-35 search + RA-17 filters
  const { sections, active } = q
  const [sheet, setSheet] = useState(false)
```

Then, in the same file:

| Old | New |
|---|---|
| `setFilters(NO_FILTERS)`, `setAllTime(false)`, `clearSearch()` in the `bulk` effect | `q.setFilters(NO_FILTERS)`, `q.setAllTime(false)`, `q.clearSearch()` |
| `setDraft('')` in `switchView` | `q.dropDraft()` |
| `ref={searchRef}`, `onType(…)`, `onSubmit`, `clearSearch` on `Stack.SearchBar` | `ref={q.searchRef}`, `q.onType(…)`, `q.onSubmit`, `q.clearSearch` |
| `sort === x.key`, `setSort(x.key)` | `q.sort === x.key`, `q.setSort(x.key)` |
| `isOn={allTime}`, `setAllTime(v => !v)` | `isOn={q.allTime}`, `q.setAllTime(v => !v)` |
| the whole `{(pills.length > 0 \|\| showChips \|\| chipList.length > 0) && (…)}` block | `<RunSearchChips q={q} />` |
| `allTime ? null` in `renderSectionHeader` | `q.allTime ? null` |
| `tokens` in `extraData` | `q.tokens` |
| `extra={searching ? matchedValue(item, tokens, units.temp) : null}` | `extra={q.extra(item)}` |
| `searching ?` in `ListEmptyComponent` | `q.searching ?` |
| `filters={filters}`, `subs={subs}`, `onChange={setFilters}` on `FiltersSheet` | `filters={q.filters}`, `subs={q.subs}`, `onChange={q.setFilters}` |

Delete `CHIP_SLOP` and the styles `top`, `chips`, `pill`, `pillText`, `chipOn`, `chipTextOn`. Imports: add `useRunSearch` and `RunSearchChips`; keep only `NO_FILTERS` from `filters`; remove the `search`, `subtypes`, `SearchBarCommands`, `buildSections` and `SortKey` imports and `ScrollView`, which nothing uses any more.

- [ ] **Step 4: Check**

Run `npx tsc --noEmit` (no output), `node src/search/search.check.ts` and `node src/runs/filters.check.ts` (both pass).

Run `grep -nE "\b(pills|draft|chipList|showChips|searchRef|picked)\b" "app/(tabs)/runs/index.tsx"`. Expected: only `q.searchRef`.

---

### Task 2: Month header with the owner's zones

**Files:** Modify `src/components/RunPickerList.tsx`.

- [ ] **Step 1: Change the import and the hook**

```tsx
import { useSourceStarts } from '../run/RunSource'
import { useUnits } from '../store/useProfileStore'
```

In `MonthHeader`:

```tsx
  const starts = useSourceStarts()  // RA-88: a trainee's zones on their page, else the user's own
```

- [ ] **Step 2: Check**

Run `npx tsc --noEmit`. Expected: no output. `useSourceStarts()` falls back to `useZoneStarts()` without a provider, so Runs and the compare picker keep the user's zones.

---

### Task 3: The search page and its button

**Files:** Create `app/trainee/[tid]/runs.tsx`. Modify `app/_layout.tsx`, `app/trainee/[tid].tsx`.

- [ ] **Step 1: Create `app/trainee/[tid]/runs.tsx`**

```tsx
// RA-88: a coach searches and filters one trainee's runs, like their own in the Runs tab. Read-only, nothing stored.
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { ActivityIndicator, RefreshControl, ScrollView, SectionList, StyleSheet, Text, View, type RefreshControlProps } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useNews } from '../../../src/achievements/useAchievements'
import type { TraineeSet } from '../../../src/coach/coach'
import { FiltersSheet } from '../../../src/components/FiltersSheet'
import { ROW_LIST, RunCard } from '../../../src/components/RunCard'
import { MonthHeader, SORTS, type RunSection } from '../../../src/components/RunPickerList'
import { RunSearchChips } from '../../../src/components/RunSearchChips'
import { Gone, RunSourceProvider, useTraineeSource } from '../../../src/run/RunSource'
import { useRunSearch } from '../../../src/runs/useRunSearch'
import { useCoachStore } from '../../../src/store/useCoachStore'
import { useUnits } from '../../../src/store/useProfileStore'
import { font, palette, shape } from '../../../src/utils/tokens'

export default function TraineeRunsPage() {
  const { tid, name } = useLocalSearchParams<{ tid: string; name: string }>()
  const first = name.split(' ')[0]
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
            {note ?? <ActivityIndicator style={{ marginTop: 40 }} color={palette.inkSecondary} />}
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
  note:  { ...font.caption, paddingHorizontal: 16, paddingVertical: 8 },
  empty: { ...font.support, textAlign: 'center', paddingTop: 60 },
})
```


- [ ] **Step 2: Register it in `app/_layout.tsx`**, right after `trainee/[tid]`:

```tsx
          {/* solid: the search chips sit fixed under the bar */}
          <Stack.Screen name="trainee/[tid]/runs" options={{ ...solidHeader, title: '' }} />
```

- [ ] **Step 3: The magnifier in `app/trainee/[tid].tsx`**, right after its `<Stack.Screen options=… />`:

```tsx
      <Stack.Toolbar placement="right">
        {source && source.runs.length > 0 && (
          <Stack.Toolbar.Button icon="magnifyingglass" accessibilityLabel={`Search ${first}'s runs`}
            onPress={() => router.push({ pathname: '/trainee/[tid]/runs', params: { tid, name } })} />
        )}
      </Stack.Toolbar>
```

- [ ] **Step 4: Check everything**

```bash
npx tsc --noEmit
for f in $(find src -name "*.check.ts"); do node "$f" > /dev/null 2>&1 || echo "FAILED $f"; done
npx expo export --platform ios --output-dir "$SCRATCH/bundle"
```

Expected: no tsc output, no `FAILED` line, the export ends with "Exported". `$SCRATCH` is a folder outside the project.

---

### Task 4: Review, docs, phone test, commits

- [ ] **Step 1: Independent review** of the diff against the spec, with one question first: does the Runs tab behave exactly as before? Fix what it finds and run Task 3 Step 4 again.

- [ ] **Step 2: Docs**

- `architecture.md` → Search: "The state lives in `useRunSearch()` (`src/runs/useRunSearch.ts`), which takes the runs, types and sub-types, so the Runs tab and a coach's page for one trainee (RA-88) share it. The chip rows are `RunSearchChips`." → Filters: the same pointer. → Coach: "Search (RA-88): `app/trainee/[tid]/runs.tsx`, in memory only, no server call; month headers use the trainee's zones through `useSourceStarts()`."
- `FRONTEND_SPEC.md` → Trainees: "A magnifier at the top right opens \"Dana's runs\": search field, Filters and ••• (Sort by, All time) at the top right, the month list of Runs; no selecting, no comparing, no red dots."
- `CLAUDE.md` → Search and Filters lines: state in `src/runs/useRunSearch.ts`, used by the Runs tab and `app/trainee/[tid]/runs.tsx`.
- `docs/HANDOFF.md`: a section for this branch and the two phone lists below.

- [ ] **Step 3: Phone test.** After Bar's OK: `eas update --branch preview --environment preview --message "Coach search"` (reaches build 1.7.0).

Coach account:
- [ ] The magnifier opens "Dana's runs"; back returns to the same place.
- [ ] Search by type, distance, pace and month; two pills; remove one.
- [ ] Filters show the trainee's types; a sub-type; distance and time; Reset.
- [ ] Sort by and All time.
- [ ] Open a run and go back: search, filters and scroll position are still there.
- [ ] Aeroplane mode and pull down: the message shows, the runs stay and can be searched.
- [ ] A month's zone line fits the trainee's zones.

Own Runs tab (its code moved):
- [ ] Search with two pills, Filters, Sort by, All time.
- [ ] Select runs with a filter on; Compare two runs; "Set all" from Home.
- [ ] Switch to Progress and back: pills stay, the typed text is gone.

- [ ] **Step 4: Commits** (Bar OKs files and messages first)

| Message | Files |
|---|---|
| `docs: coach search spec and plan (RA-88)` | spec, plan |
| `refactor: share run search and filters between screens` | `useRunSearch.ts`, `RunSearchChips.tsx`, `app/(tabs)/runs/index.tsx` |
| `feat: coach searches and filters a trainee's runs (RA-88)` | `app/trainee/[tid]/runs.tsx`, `app/trainee/[tid].tsx`, `app/_layout.tsx`, `RunPickerList.tsx` |
| `docs: coach search in architecture, UI spec and handoff` | `architecture.md`, `FRONTEND_SPEC.md`, `CLAUDE.md`, `docs/HANDOFF.md` |
