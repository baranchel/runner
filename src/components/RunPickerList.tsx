import { useState } from 'react'
import { ActionSheetIOS, SectionList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Icon } from './Icon'
import { ROW_LIST, RunCard } from './RunCard'
import { useRunTypeStore } from '../store/useRunTypeStore'
import type { Run } from '../types'
import { nearest } from '../utils/compare'
import { fmtDistance, fmtMMSS } from '../utils/format'
import { buttons, font, palette, runTypeColor, zoneColor } from '../utils/tokens'
import { useRunSource, useSourceStarts } from '../run/RunSource'
import { useUnits } from '../store/useProfileStore'
import type { DistUnit } from '../utils/units'
import { sumZoneTimes, topZones, type HrHist } from '../utils/zones'

// Shared month-grouped run list pieces — used by All runs and the compare run picker.

// ponytail: hardcoded until useUserStore lands; replace with store selector

const MONTH_NAMES = ['January','February','March','April','May','June',
  'July','August','September','October','November','December']

export type SortKey = 'newest' | 'distance' | 'time'
export const SORTS: { key: SortKey; label: string; cmp: (a: Run, b: Run) => number }[] = [
  { key: 'newest',   label: 'Newest',   cmp: (a, b) => b.date.localeCompare(a.date) },
  { key: 'distance', label: 'Distance', cmp: (a, b) => b.distanceKm - a.distanceKm },
  { key: 'time',     label: 'Time',     cmp: (a, b) => b.timeSec - a.timeSec },
]

/** Type-filter value for runs with no type (null already means "All types"); lives in filters.ts (RA-17). */
export { UNCLASSIFIED } from '../runs/filters'
import { UNCLASSIFIED } from '../runs/filters'
export const matchesType = (r: Run, filterId: string) => (filterId === UNCLASSIFIED ? r.typeId === null : r.typeId === filterId)

type SectionStats = { runCount: number; totalDistanceKm: number; totalTimeSec: number }

export type RunSection = {
  key: string
  title: string
  allStats: SectionStats
  filteredStats: SectionStats | null
  data: Run[]
  /** RA-22: HR histograms of the runs shown (after the type filter) → header zone line */
  zoneHists: (HrHist | null)[]
}

function computeStats(runs: Run[]): SectionStats {
  return {
    runCount: runs.length,
    totalDistanceKm: runs.reduce((s, r) => s + r.distanceKm, 0),
    totalTimeSec: runs.reduce((s, r) => s + r.timeSec, 0),
  }
}

/** Month sections (newest month first, sort inside each month). keep = the active filters (null = none): headers
 *  show all runs passed in plus the kept ones. allTime = one untitled section sorted across every month (RA-17). */
export function buildSections(runs: Run[], keep: ((r: Run) => boolean) | null, sort: SortKey = 'newest', allTime = false): RunSection[] {
  const cmp = SORTS.find(x => x.key === sort)!.cmp
  if (allTime) {
    const data = (keep ? runs.filter(keep) : [...runs]).sort(cmp)
    return data.length ? [{ key: 'all', title: '', allStats: computeStats(runs), filteredStats: null, data, zoneHists: [] }] : []
  }
  const groups = new Map<string, Run[]>()
  for (const run of runs) {
    const k = run.date.slice(0, 7)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(run)
  }
  const sections: RunSection[] = []
  // months always newest first; sort applies within each month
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

/** Runs, distance and time of a month, in three equal columns: the units say what each one is. */
function Stats({ stats, u }: { stats: SectionStats; u: DistUnit }) {
  const list = [`${stats.runCount} ${stats.runCount === 1 ? 'run' : 'runs'}`, fmtDistance(stats.totalDistanceKm, u), fmtMMSS(stats.totalTimeSec)]
  return <View style={s.stats}>{list.map((x, i) => <Text key={i} style={[font.caption, s.stat]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{x}</Text>)}</View>
}

export type Badge = { name: string; color: string }
/** The compare picker's single type filter → its header badge (All runs uses "Filtered"). */
export function typeBadge(typeId: string | null, typeMap: Record<string, { name: string; hue: number }>): Badge | null {
  if (typeId === UNCLASSIFIED) return { name: 'Unclassified', color: palette.inkTertiary }
  const t = typeId ? typeMap[typeId] : null
  return t ? { name: t.name, color: runTypeColor(t.hue) } : null
}

export function MonthHeader({ section, badge }: { section: RunSection; badge: Badge | null }) {
  const starts = useSourceStarts()  // RA-88: a trainee's zones on their page, else the user's own
  const { dist } = useUnits()
  const zsec = sumZoneTimes(section.zoneHists, starts)
  const top = zsec ? topZones(zsec) : []
  return (
    <View style={s.monthHeader}>
      <Text style={font.section}>{section.title}</Text>
      <Stats stats={section.allStats} u={dist} />
      {section.filteredStats && badge && (
        <>
          <View style={s.filteredRow}>
            <View style={[s.dot, { backgroundColor: badge.color }]} />
            <Text style={[font.caption, { color: palette.ink, fontWeight: '600' }]}>{badge.name}</Text>
          </View>
          <Stats stats={section.filteredStats} u={dist} />
        </>
      )}
      {top.length > 0 && (
        <View style={s.filteredRow}>
          {top.map(z => (
            <View key={z.zone} style={s.zone}>
              <View style={[s.dot, { backgroundColor: zoneColor(z.zone - 1) }]} />
              <Text style={font.caption}>Z{z.zone} {z.pct}%</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

// Native iOS picker sheet — no dropdown component needed
export function pick(title: string, labels: string[], onPick: (i: number) => void) {
  ActionSheetIOS.showActionSheetWithOptions(
    { title, options: [...labels, 'Cancel'], cancelButtonIndex: labels.length },
    i => { if (i < labels.length) onPick(i) },
  )
}

export function FilterPill({ label, onPress, tint }: { label: string; onPress: () => void; tint?: string }) {
  return (
    <TouchableOpacity style={s.pill} hitSlop={8} onPress={onPress}>
      <Text style={[buttons.linkText, tint ? { color: tint } : null]}>{label}</Text>
      <Icon name="chevron.up.chevron.down" size={12} color={tint ?? palette.runningStrong} weight="semibold" />
    </TouchableOpacity>
  )
}

export function pickType(onPick: (typeId: string | null) => void) {
  const types = useRunTypeStore.getState().types
  pick('Run type', ['All types', 'Unclassified', ...types.map(t => t.name)],
    i => onPick(i === 0 ? null : i === 1 ? UNCLASSIFIED : types[i - 2].id))
}

export function typeLabel(typeId: string | null) {
  if (!typeId) return 'All types'
  if (typeId === UNCLASSIFIED) return 'Unclassified'
  return useRunTypeStore.getState().typeMap[typeId]?.name ?? 'All types'
}

const NEAR = 'near'

/** RA-39 run-type picker (pill, Dashboard card, bulk; RA-15 "Change"). current undefined = no ✓ (bulk). */
export function pickRunType(title: string, current: string | null | undefined, onPick: (typeId: string | null) => void) {
  const types = useRunTypeStore.getState().types
  const ids: (string | null)[] = [null, ...types.map(t => t.id)]
  const names = ['Unclassified', ...types.map(t => t.name)]
  pick(title, names.map((n, i) => (ids[i] === current ? `✓ ${n}` : n)), i => onPick(ids[i]))
}

// Picker list for choosing a run (compare): my own, or a trainee's inside their RunSourceProvider.
// disabledIds = runs that can't be picked. near = a distance: the three closest runs come first (RA-53). filter = the type filter, which knows only my types.
export function RunPickerList({ onPressRun, disabledIds = [], near, filter = true }: {
  onPressRun: (run: Run) => void
  disabledIds?: string[]
  near?: number
  filter?: boolean
}) {
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null)
  const { runs, typeMap } = useRunSource()
  const units = useUnits()
  const keep = selectedTypeId ? (r: Run) => matchesType(r, selectedTypeId) : null
  const months = buildSections(runs, keep)
  const close = near == null ? [] : nearest((keep ? runs.filter(keep) : runs).filter(r => !disabledIds.includes(r.id)), near)
  const sections = close.length ? [{ ...months[0], key: NEAR, title: `Closest to ${fmtDistance(near!, units.dist)}`, data: close }, ...months] : months

  return (
    <View style={s.flex}>
      {filter && <View style={s.filters}>
        <FilterPill label={typeLabel(selectedTypeId)} onPress={() => pickType(setSelectedTypeId)} />
      </View>}
      <SectionList
        {...ROW_LIST}
        sections={sections}
        keyExtractor={run => run.id}
        extraData={[disabledIds, units.dist]}
        stickySectionHeadersEnabled
        renderSectionHeader={({ section }) => (section.key === NEAR
          ? <View style={s.monthHeader}><Text style={font.section}>{section.title}</Text></View>
          : <MonthHeader section={section as RunSection} badge={typeBadge(selectedTypeId, typeMap)} />
        )}
        renderSectionFooter={() => <View style={{ height: 14 }} />}
        renderItem={({ item }) => (
          <RunCard run={item} unit={units.dist} onPress={onPressRun} disabled={disabledIds.includes(item.id)} />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        contentContainerStyle={s.listContent}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={font.support}>No runs match this filter.</Text>
          </View>
        }
      />
    </View>
  )
}

const s = StyleSheet.create({
  flex:        { flex: 1 },
  filters:     { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 6 },
  pill:        { ...buttons.link, flexDirection: 'row', gap: 6 },

  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  monthHeader: { backgroundColor: palette.page, paddingTop: 16, paddingBottom: 8, gap: 4 },
  stats:       { flexDirection: 'row', gap: 12 },
  stat:        { flex: 1 },
  zone:        { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 6 },
  filteredRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  dot:         { width: 8, height: 8, borderRadius: 4 },

  empty:       { alignItems: 'center', paddingTop: 60 },
})
