# RA-17 Sub-Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Runs tab gets one Filters sheet (multi-select run type + sub-type, min–max distance + time), removable chips, an All time toggle, and a "Filtered" month-header line.

**Architecture:** Pure filter logic in `src/runs/filters.ts` (self-check, no React Native). `buildSections()` takes a keep-predicate instead of a type id, plus `allTime`. A new `FiltersSheet` modal edits a `RunFilters` object held in `runs.tsx` state; edits apply live. Nothing stored.

**Tech Stack:** TypeScript, Expo Router, React Native (`Modal`, `Switch`, `TextInput`), Zustand stores, `node` self-checks.

**Spec:** `docs/superpowers/specs/2026-12-09-sub-filters-design.md`. **Branch:** `feature/sub-filters`. Bar runs all git commands ("Commit" steps list what to commit).

---

## File map

- Create `src/runs/filters.ts` — `RunFilters`, `NO_FILTERS`, `UNCLASSIFIED`, `keep`, `parseKm`, `parseTime`, `fmtTime`, `activeCount`, `chips`, `clearGroup`, `subOptions`.
- Create `src/runs/filters.check.ts`.
- Modify `src/components/RunPickerList.tsx` — `UNCLASSIFIED` re-exported from filters; `buildSections(runs, keep, sort, allTime)`; `MonthHeader` takes `badge`; `FilterPill` takes `tint`; compare picker adapted.
- Create `src/components/FiltersSheet.tsx`.
- Modify `app/(tabs)/runs.tsx` — new state, bar, chips, toggle, sheet; old type / sub-type pills removed.
- Docs: `CLAUDE.md`, `architecture.md`, `docs/HANDOFF.md`.

---

### Task 1: Pure filter logic

**Files:** Create `src/runs/filters.ts`, `src/runs/filters.check.ts`.

- [ ] **Step 1: Write the failing check** — `src/runs/filters.check.ts`:

```ts
// Run: node src/runs/filters.check.ts
import type { Run, SubType } from '../types/index.ts'
import { activeCount, chips, clearGroup, fmtTime, keep, NO_FILTERS, parseKm, parseTime, subOptions, UNCLASSIFIED, type RunFilters } from './filters.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const run = (id: string, typeId: string | null, km: number, sec: number) => ({ id, typeId, distanceKm: km, timeSec: sec, subType: null }) as unknown as Run
const runs = [run('a', 'int', 10, 2700), run('b', 'tmp', 8, 2400), run('c', null, 5, 1500), run('d', 'long', 21.1, 6600)]
const subKey = (r: Run) => ({ a: 'K800', b: 'K6KM' } as Record<string, string>)[r.id] ?? null
const ids = (f: RunFilters) => runs.filter(r => keep(r, f, subKey)).map(r => r.id)
const F = (p: Partial<RunFilters>): RunFilters => ({ ...NO_FILTERS, ...p })

eq(ids(NO_FILTERS), ['a', 'b', 'c', 'd'], 'no filters keep all')
eq(ids(F({ types: ['int', 'tmp'] })), ['a', 'b'], 'any of the ticked types')
eq(ids(F({ types: [UNCLASSIFIED, 'long'] })), ['c', 'd'], 'Unclassified = no type')
eq(ids(F({ types: ['int', 'tmp'], subKeys: ['K800'] })), ['a'], 'sub-type applies to every run (Tempo hidden)')
eq(ids(F({ km: [8, 12] })), ['a', 'b'], 'distance inclusive')
eq(ids(F({ km: [null, 8] })), ['b', 'c'], 'distance max only')
eq(ids(F({ km: [12, 8] })), ['a', 'b'], 'min > max swapped')
eq(ids(F({ sec: [2400, 3600] })), ['a', 'b'], 'time range')
eq(ids(F({ types: ['int', 'tmp'], km: [9, null] })), ['a'], 'groups combine with AND')

eq([parseTime('45'), parseTime('45:00'), parseTime('1:05:00'), parseTime(' 5:30 '), parseTime('')], [2700, 2700, 3900, 330, null], 'parseTime')
eq([parseTime('1:7x'), parseTime('5:75'), parseTime('1:60:00'), parseTime('0')], [null, null, null, null], 'parseTime rejects bad input')
eq([parseKm('8,5'), parseKm('12'), parseKm(''), parseKm('abc'), parseKm('0')], [8.5, 12, null, null, null], 'parseKm')
eq([fmtTime(2700), fmtTime(3900), fmtTime(330)], ['45:00', '1:05:00', '5:30'], 'fmtTime')

eq([activeCount(NO_FILTERS), activeCount(F({ types: ['int'], km: [8, null], sec: [null, 3600] }))], [0, 3], 'activeCount = groups')
const names = { typeName: (id: string) => ({ int: 'Interval', tmp: 'Tempo', long: 'Long' } as Record<string, string>)[id] ?? 'Unclassified', subLabel: () => '6 × 800 m / 90 s' }
eq(chips(F({ types: ['int', 'tmp'], subKeys: ['K800'], km: [8, 12], sec: [2400, null] }), names).map(c => c.label),
  ['Interval, Tempo', '6 × 800 m / 90 s', '8–12 km', '≥ 40:00'], 'chip labels')
eq(chips(F({ types: ['int', 'tmp', 'long'], subKeys: ['x', 'y'], km: [null, 12], sec: [null, 3900] }), names).map(c => c.label),
  ['Interval +2', '2 sub-types', '≤ 12 km', '≤ 1:05:00'], 'chip labels, many')
eq(clearGroup(F({ types: ['int'], km: [8, 12] }), 'km'), F({ types: ['int'] }), 'clearGroup')

const s800: SubType = { blocks: [{ reps: 6, steps: [{ km: 0.8, effort: 'work' }, { sec: 90, effort: 'rest' }] }] }
const s6k: SubType = { blocks: [{ reps: 1, steps: [{ km: 6, effort: 'work' }] }] }
const sr = (id: string, typeId: string, sub: SubType) => ({ ...run(id, typeId, 10, 3000), subType: sub }) as Run
const subRuns = [sr('x', 'int', s800), sr('y', 'tmp', s6k), sr('z', 'int', s800)]
const eff = { x: s800, y: s6k, z: s800 }
eq(subOptions(subRuns, eff, ['int', 'tmp']).length, 2, 'sub-type options merged, no duplicates')
eq(subOptions(subRuns, eff, [UNCLASSIFIED]).length, 0, 'Unclassified has no sub-types')

console.log('filters.check: all passed')
```

- [ ] **Step 2: Run to verify it fails**

Run: `node src/runs/filters.check.ts` → FAIL: cannot find `./filters.ts`.

- [ ] **Step 3: Implement** — `src/runs/filters.ts`:

```ts
// RA-17: All runs filters. Pure (no React Native): `node src/runs/filters.check.ts` imports it. Nothing stored.
import { inUse, key } from '../subtypes/subtypes.ts'
import type { Run, SubType } from '../types/index.ts'

/** Type-filter value for runs with no type. */
export const UNCLASSIFIED = 'unclassified'

export type Range = [number | null, number | null]
export interface RunFilters { types: string[]; subKeys: string[]; km: Range; sec: Range }
export const NO_FILTERS: RunFilters = { types: [], subKeys: [], km: [null, null], sec: [null, null] }
export type Group = 'types' | 'subKeys' | 'km' | 'sec'

const ordered = ([a, b]: Range): Range => (a != null && b != null && a > b ? [b, a] : [a, b])
const inRange = (v: number, r: Range) => { const [lo, hi] = ordered(r); return (lo == null || v >= lo) && (hi == null || v <= hi) }
const set = (r: Range) => r[0] != null || r[1] != null

/** Every group must match; inside a group, any ticked value. subKey = key() of the run's effective sub-type. */
export function keep(r: Run, f: RunFilters, subKey: (r: Run) => string | null): boolean {
  if (f.types.length && !f.types.some(t => (t === UNCLASSIFIED ? r.typeId === null : r.typeId === t))) return false
  if (f.subKeys.length) { const k = subKey(r); if (!k || !f.subKeys.includes(k)) return false }
  return inRange(r.distanceKm, f.km) && inRange(r.timeSec, f.sec)
}

/** "8,5" / "8.5" → 8.5; empty or not a positive number → null. */
export function parseKm(text: string): number | null {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d+)?$/.test(t) && Number(t) > 0 ? Number(t) : null
}

/** "45" (minutes) / "45:00" / "1:05:00" → seconds; empty or bad → null. */
export function parseTime(text: string): number | null {
  const p = text.trim().split(':')
  if (p.some(x => !/^\d+$/.test(x))) return null
  const n = p.map(Number)
  const sec = p.length === 1 ? n[0] * 60
    : p.length === 2 && n[1] < 60 ? n[0] * 60 + n[1]
    : p.length === 3 && n[1] < 60 && n[2] < 60 ? n[0] * 3600 + n[1] * 60 + n[2]
    : 0
  return sec > 0 ? sec : null
}

const two = (n: number) => String(n).padStart(2, '0')
/** 330 → "5:30", 3900 → "1:05:00". */
export const fmtTime = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60)
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
const fmtKm = (km: number) => String(+km.toFixed(2))

export const activeCount = (f: RunFilters) =>
  [f.types.length > 0, f.subKeys.length > 0, set(f.km), set(f.sec)].filter(Boolean).length

function rangeLabel(r: Range, fmt: (v: number) => string, unit: string): string {
  const [lo, hi] = ordered(r)
  return lo != null && hi != null ? `${fmt(lo)}–${fmt(hi)}${unit}` : lo != null ? `≥ ${fmt(lo)}${unit}` : `≤ ${fmt(hi!)}${unit}`
}

/** One chip per active group, in a fixed order. */
export function chips(f: RunFilters, n: { typeName: (id: string) => string; subLabel: (key: string) => string }): { group: Group; label: string }[] {
  const out: { group: Group; label: string }[] = []
  if (f.types.length) {
    const names = f.types.map(n.typeName)
    out.push({ group: 'types', label: names.length <= 2 ? names.join(', ') : `${names[0]} +${names.length - 1}` })
  }
  if (f.subKeys.length) out.push({ group: 'subKeys', label: f.subKeys.length === 1 ? n.subLabel(f.subKeys[0]) : `${f.subKeys.length} sub-types` })
  if (set(f.km)) out.push({ group: 'km', label: rangeLabel(f.km, fmtKm, ' km') })
  if (set(f.sec)) out.push({ group: 'sec', label: rangeLabel(f.sec, fmtTime, '') })
  return out
}

export function clearGroup(f: RunFilters, g: Group): RunFilters {
  return { ...f, [g]: g === 'km' || g === 'sec' ? [null, null] : [] }
}

/** Sub-type choices for the ticked types: every real type's sub-types in use, merged by key (newest first). */
export function subOptions(runs: Run[], eff: Record<string, SubType | null>, typeIds: string[]): SubType[] {
  const seen = new Set<string>()
  const out: SubType[] = []
  for (const t of typeIds) {
    if (t === UNCLASSIFIED) continue
    for (const sub of inUse(runs, eff, t)) {
      const k = key(sub)!
      if (!seen.has(k)) { seen.add(k); out.push(sub) }
    }
  }
  return out
}
```

- [ ] **Step 4: Run** — `node src/runs/filters.check.ts` → `filters.check: all passed`. Fix the implementation (not the check) until it does. `npx tsc --noEmit` → no errors.

- [ ] **Step 5: Commit** (Bar) — `git add src/runs/filters.ts src/runs/filters.check.ts` · `git commit -m "Runs filters: multi type / sub-type, distance and time ranges, chips (pure)"`

---

### Task 2: Shared list pieces take a predicate, All time and a badge

**Files:** Modify `src/components/RunPickerList.tsx`.

- [ ] **Step 1: `UNCLASSIFIED` from filters** — replace line 28's constant with a re-export, so the dashboard's imports keep working:
```ts
/** Type-filter value for runs with no type (null already means "All types"). */
export { UNCLASSIFIED } from '../runs/filters'
import { UNCLASSIFIED } from '../runs/filters'
```

- [ ] **Step 2: `buildSections`** — replace the function (lines 51–81):
```ts
/** Month sections (newest month first, sort inside each month). keep = the active filters (null = none): headers
 *  show all runs passed in plus the kept ones. allTime = one untitled section sorted across every month (RA-17). */
export function buildSections(runs: Run[], keep: ((r: Run) => boolean) | null, sort: SortKey = 'newest', allTime = false): RunSection[] {
  const cmp = SORTS.find(x => x.key === sort)!.cmp
  if (allTime) {
    const data = (keep ? runs.filter(keep) : runs).sort(cmp)
    return data.length ? [{ key: 'all', title: '', allStats: computeStats(runs), filteredStats: null, data, zoneHists: [] }] : []
  }
  const groups = new Map<string, Run[]>()
  for (const run of runs) {
    const k = run.date.slice(0, 7)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(run)
  }
  const sections: RunSection[] = []
  for (const k of [...groups.keys()].sort((a, b) => b.localeCompare(a))) {
    const monthRuns = groups.get(k)!
    const kept = keep ? monthRuns.filter(keep) : monthRuns
    if (keep && kept.length === 0) continue  // skip a month with no matching runs
    const [year, month] = k.split('-').map(Number)
    sections.push({
      key: k,
      title: `${MONTH_NAMES[month - 1]} ${year}`,
      allStats: computeStats(monthRuns),
      filteredStats: keep ? computeStats(kept) : null,
      data: [...kept].sort(cmp),
      zoneHists: kept.map(r => r.hrHist),
    })
  }
  return sections
}
```

- [ ] **Step 3: `MonthHeader` takes a badge** — replace its signature and the `t` / `filtered` lines (87–94):
```ts
export type Badge = { name: string; color: string }
/** The compare picker's single type filter → its header badge (RA-17's All runs uses "Filtered"). */
export function typeBadge(typeId: string | null, typeMap: Record<string, { name: string; hue: number }>): Badge | null {
  if (typeId === UNCLASSIFIED) return { name: 'Unclassified', color: colors.textGhost }
  const t = typeId ? typeMap[typeId] : null
  return t ? { name: t.name, color: runTypeColor(t.hue) } : null
}

export function MonthHeader({ section, badge }: { section: RunSection; badge: Badge | null }) {
  const starts = useZoneStarts()
  const zsec = sumZoneTimes(section.zoneHists, starts)
  const top = zsec ? topZones(zsec) : []
  const filtered = badge
```
(the JSX below stays; it already reads `filtered.name` / `filtered.color`; remove the now-unused `typeMap` line).

- [ ] **Step 4: `FilterPill` tint** — replace the component:
```tsx
export function FilterPill({ label, onPress, tint }: { label: string; onPress: () => void; tint?: string }) {
  return (
    <TouchableOpacity style={[s.pill, tint ? { borderColor: tint } : null]} onPress={onPress}>
      <Text style={[s.pillText, tint ? { color: tint } : null]}>{label}</Text>
      <Text style={[s.pillChevron, tint ? { color: tint } : null]}>▾</Text>
    </TouchableOpacity>
  )
}
```

- [ ] **Step 5: Compare picker** (`RunPickerList`, lines ~165–181):
```tsx
  const typeMap = useTypeMap()
  const sections = buildSections(runs, selectedTypeId ? r => matchesType(r, selectedTypeId) : null)
  …
          <MonthHeader section={section as RunSection} badge={typeBadge(selectedTypeId, typeMap)} />
```

- [ ] **Step 6: tsc** — `npx tsc --noEmit`: the only errors left must be in `app/(tabs)/runs.tsx` (fixed in Task 4). Note them.

- [ ] **Step 7: Commit** (Bar, with Task 4).

---

### Task 3: Filters sheet

**Files:** Create `src/components/FiltersSheet.tsx`.

- [ ] **Step 1: Implement**

```tsx
// RA-17: one sheet for all All runs filters. Edits apply live (the list behind updates); Done closes. Nothing stored.
import { useEffect, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { fmtTime, NO_FILTERS, parseKm, parseTime, UNCLASSIFIED, type Range, type RunFilters } from '../runs/filters'
import { key, label } from '../subtypes/subtypes'
import type { RunType, SubType } from '../types'
import { colors, fonts } from '../utils/tokens'

const kmText = (v: number | null) => (v == null ? '' : String(v))
const secText = (v: number | null) => (v == null ? '' : fmtTime(v))
const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter(y => y !== x) : [...xs, x])

export function FiltersSheet({ visible, filters, types, subs, onChange, onClose }: {
  visible: boolean; filters: RunFilters; types: RunType[]; subs: SubType[]
  onChange: (f: RunFilters) => void; onClose: () => void
}) {
  // text boxes keep what is typed ("8," / "1:0") until it parses; reloaded from the filters on open
  const [text, setText] = useState({ km0: '', km1: '', sec0: '', sec1: '' })
  useEffect(() => {
    if (visible) setText({ km0: kmText(filters.km[0]), km1: kmText(filters.km[1]), sec0: secText(filters.sec[0]), sec1: secText(filters.sec[1]) })
  }, [visible])

  const setTypes = (ts: string[]) => onChange({ ...filters, types: ts, subKeys: ts.length ? filters.subKeys : [] })
  const editRange = (field: 'km0' | 'km1' | 'sec0' | 'sec1', v: string) => {
    const next = { ...text, [field]: v }
    setText(next)
    const km: Range = [parseKm(next.km0), parseKm(next.km1)]
    const sec: Range = [parseTime(next.sec0), parseTime(next.sec1)]
    onChange({ ...filters, km, sec })
  }
  const bad = (v: string, parse: (t: string) => number | null) => v.trim() !== '' && parse(v) === null
  const reset = () => { onChange(NO_FILTERS); setText({ km0: '', km1: '', sec0: '', sec1: '' }) }

  const typeRows = [...types.map(t => ({ id: t.id, name: t.name })), { id: UNCLASSIFIED, name: 'Unclassified' }]

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={s.screen}>
        <View style={s.header}>
          <TouchableOpacity onPress={reset} hitSlop={8}><Text style={s.link}>Reset</Text></TouchableOpacity>
          <Text style={s.title}>Filters</Text>
          <TouchableOpacity onPress={onClose} hitSlop={8}><Text style={[s.link, s.done]}>Done</Text></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Text style={s.section}>RUN TYPE</Text>
          {typeRows.map(t => (
            <Check key={t.id} label={t.name} on={filters.types.includes(t.id)} onPress={() => setTypes(toggle(filters.types, t.id))} />
          ))}

          {subs.length > 0 && (
            <>
              <Text style={s.section}>SUB-TYPE</Text>
              {subs.map(sub => {
                const k = key(sub)!
                return <Check key={k} label={label(sub) ?? ''} on={filters.subKeys.includes(k)} onPress={() => onChange({ ...filters, subKeys: toggle(filters.subKeys, k) })} />
              })}
            </>
          )}

          <Text style={s.section}>DISTANCE (KM)</Text>
          <View style={s.rangeRow}>
            <Box value={text.km0} onChange={v => editRange('km0', v)} placeholder="min" bad={bad(text.km0, parseKm)} keyboard="decimal-pad" />
            <Text style={s.to}>to</Text>
            <Box value={text.km1} onChange={v => editRange('km1', v)} placeholder="max" bad={bad(text.km1, parseKm)} keyboard="decimal-pad" />
          </View>

          <Text style={s.section}>TIME</Text>
          <View style={s.rangeRow}>
            <Box value={text.sec0} onChange={v => editRange('sec0', v)} placeholder="45:00" bad={bad(text.sec0, parseTime)} keyboard="numbers-and-punctuation" />
            <Text style={s.to}>to</Text>
            <Box value={text.sec1} onChange={v => editRange('sec1', v)} placeholder="1:05:00" bad={bad(text.sec1, parseTime)} keyboard="numbers-and-punctuation" />
          </View>
          {(bad(text.sec0, parseTime) || bad(text.sec1, parseTime)) && <Text style={s.hint}>Time as 45, 45:00 or 1:05:00</Text>}
          {(bad(text.km0, parseKm) || bad(text.km1, parseKm)) && <Text style={s.hint}>Distance as a number, e.g. 8 or 8.5</Text>}
        </ScrollView>
      </View>
    </Modal>
  )
}

function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.check} onPress={onPress} activeOpacity={0.7}>
      <View style={[s.box, on && s.boxOn]}>{on && <Text style={s.tick}>✓</Text>}</View>
      <Text style={s.checkText} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  )
}

function Box({ value, onChange, placeholder, bad, keyboard }: {
  value: string; onChange: (v: string) => void; placeholder: string; bad: boolean; keyboard: 'decimal-pad' | 'numbers-and-punctuation'
}) {
  return (
    <TextInput style={[s.input, bad && s.inputBad]} value={value} onChangeText={onChange} placeholder={placeholder}
      placeholderTextColor={colors.textGhost} keyboardType={keyboard} autoCorrect={false} />
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  header:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16 },
  title:    { fontFamily: fonts.body, fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  link:     { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary },
  done:     { color: colors.lime, fontWeight: '600' },
  body:     { paddingHorizontal: 20, paddingBottom: 40 },
  section:  { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', letterSpacing: 0.6, color: colors.textDim, marginTop: 22, marginBottom: 8 },
  check:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  box:      { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn:    { backgroundColor: colors.accent, borderColor: colors.accent },
  tick:     { fontSize: 13, fontWeight: '700', color: colors.ink },
  checkText:{ flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.textPrimary },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  to:       { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  input:    { flex: 1, height: 44, borderRadius: 12, backgroundColor: colors.bgSurface, paddingHorizontal: 14,
              fontFamily: fonts.mono, fontSize: 15, color: colors.textPrimary, borderWidth: 1, borderColor: 'transparent' },
  inputBad: { borderColor: colors.hrLine },
  hint:     { fontFamily: fonts.body, fontSize: 12, color: colors.hrLine, marginTop: 8 },
})
```
(If a token named here doesn't exist in `src/utils/tokens.ts`, use the closest existing one — check `colors` there first: `textDim`, `textGhost`, `borderStrong`, `bgSurface`, `hrLine`, `accent`, `ink`, `lime` are used elsewhere in the app.)

- [ ] **Step 2: Prune sub-types when types change** — done in `runs.tsx` (Task 4) where the options are known.

- [ ] **Step 3: tsc** — `npx tsc --noEmit`: no errors in this file.

---

### Task 4: Runs tab wiring

**Files:** Modify `app/(tabs)/runs.tsx`.

- [ ] **Step 1: Imports** — replace the `RunPickerList` import and add:
```ts
import { FilterPill, MonthHeader, SORTS, buildSections, pick, pickRunType, type RunSection, type SortKey } from '../../src/components/RunPickerList'
import { FiltersSheet } from '../../src/components/FiltersSheet'
import { activeCount, chips, clearGroup, keep, NO_FILTERS, subOptions, type RunFilters } from '../../src/runs/filters'
import { useRunTypeStore, useTypeMap } from '../../src/store/useRunTypeStore'
import { Switch } from 'react-native'   // add to the existing react-native import instead
```
Remove `inUse` from the subtypes import (keep `key`, `label`).

- [ ] **Step 2: State** — replace lines 26–33 (`selectedTypeId`, `subKey`, `realType`, `subOptions`, `activeKey`) with:
```ts
  const [sort, setSort] = useState<SortKey>('newest')
  const eff = useEffectiveSubTypes()
  // RA-17: one Filters sheet + All time; nothing stored (resets on restart)
  const types = useRunTypeStore(s => s.types)
  const [filters, setFiltersRaw] = useState<RunFilters>(NO_FILTERS)
  const [sheet, setSheet] = useState(false)
  const [allTime, setAllTime] = useState(false)
  const subs = subOptions(runs, eff, filters.types)
  // a sub-type of a type that was unticked drops out
  const setFilters = (f: RunFilters) => {
    const opts = new Set(subOptions(runs, eff, f.types).map(o => key(o)!))
    setFiltersRaw({ ...f, subKeys: f.subKeys.filter(k => opts.has(k)) })
  }
  const active = activeCount(filters)
```

- [ ] **Step 3: Sections** — replace lines 79–80:
```ts
  const subKeyOf = (r: Run) => key(eff[r.id] ?? null)
  const sections = buildSections(searched, active ? r => keep(r, filters, subKeyOf) : null, sort, allTime)
  const chipList = chips(filters, {
    typeName: id => (id === 'unclassified' ? 'Unclassified' : typeMap[id]?.name ?? '—'),
    subLabel: k => label(subs.find(o => key(o) === k) ?? null) ?? '1 sub-type',
  })
```
(use the imported `UNCLASSIFIED` constant instead of the `'unclassified'` literal — import it from `../../src/runs/filters`).

- [ ] **Step 4: "Set all N" clears filters** — in the `bulk` effect replace `setSelectedTypeId(null); setSubKey(null)` with `setFiltersRaw(NO_FILTERS); setAllTime(false)`.

- [ ] **Step 5: Bar + chips** — replace the `<View style={s.filters}>…</View>` block (lines 215–227):
```tsx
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
```
and add the sheet right before `</SafeAreaView>`:
```tsx
      <FiltersSheet visible={sheet} filters={filters} types={types} subs={subs} onChange={setFilters} onClose={() => setSheet(false)} />
```

- [ ] **Step 6: List header** — replace `renderSectionHeader`:
```tsx
        renderSectionHeader={({ section }) => (allTime ? null : (
          <MonthHeader section={section as RunSection} badge={active ? { name: 'Filtered', color: colors.accent } : null} />
        ))}
```
and the empty text: `{searching ? 'No runs match your search.' : active ? 'No runs match these filters.' : 'No runs yet.'}`.

- [ ] **Step 7: Styles** — change `filters` and add:
```ts
  filters:     { flexDirection: 'row', gap: 10, alignItems: 'center' },
  toggle:      { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  toggleText:  { fontFamily: fonts.body, fontSize: 12, fontWeight: '600', color: colors.textSecondary },
```

- [ ] **Step 8: tsc + checks** — `npx tsc --noEmit` → no errors (remove any leftover `selectedTypeId` / `pickType` / `typeLabel` / `UNCLASSIFIED`-literal references). `node src/runs/filters.check.ts`, `node src/subtypes/subtypes.check.ts` → all passed.

- [ ] **Step 9: Commit** (Bar) — `git add src/components/RunPickerList.tsx src/components/FiltersSheet.tsx "app/(tabs)/runs.tsx"` · `git commit -m "All runs: Filters sheet, filter chips, All time toggle, Filtered month line (RA-17)"`

---

### Task 5: Docs, Jira draft, device test

- [ ] **Step 1: Docs** — `CLAUDE.md` stack list: add "**Filters (RA-17)** — `src/runs/filters.ts` pure (self-check `node src/runs/filters.check.ts`): multi type / sub-type, distance + time ranges, chips; sheet `src/components/FiltersSheet.tsx`, state in `app/(tabs)/runs.tsx`, nothing stored; All time = one list sorted across months." `architecture.md`: same under the All runs / Search section. `docs/HANDOFF.md`: "Current task: RA-17 — `feature/sub-filters`" with decisions, state (not committed, not device-tested).
- [ ] **Step 2: Jira RA-17** — draft a rewritten description (what exists, what this adds, the AND / any-of rule, the Tempo-hidden simplification); post only after Bar approves.
- [ ] **Step 3: Device test (Bar)** — JS only, `npx expo start --dev-client`: tick Interval + Tempo → both show, header "● Filtered"; add a sub-type → chip, Tempo hidden; 8–12 km; time 40–60 min; ✕ on each chip; Reset; bad time "1:7x" → red hint, ignored; All time + Distance sort → longest run first, no month headers; search still narrows; Select all + Set type only on visible runs; Dashboard "Set all N" clears filters and All time; Compare picker's type pill still works.
- [ ] **Step 4: Commit** (Bar) — docs.
