import { Fragment, useState } from 'react'
import { ActionSheetIOS, SectionList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { RunCard } from './RunCard'
import { useRunStore } from '../store/useRunStore'
import { useRunTypeStore, useTypeMap } from '../store/useRunTypeStore'
import type { Run } from '../types'
import { fmtDistance, fmtDuration } from '../utils/format'
import { buttons, colors, fonts, runTypeColor, zoneColor } from '../utils/tokens'
import { useUnits, useZoneStarts } from '../store/useProfileStore'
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

function fmtStats(stats: SectionStats, u: DistUnit): string {
  return `${stats.runCount} runs · ${fmtDistance(stats.totalDistanceKm, u)} · ${fmtDuration(stats.totalTimeSec)}`
}

export type Badge = { name: string; color: string }
/** The compare picker's single type filter → its header badge (All runs uses "Filtered"). */
export function typeBadge(typeId: string | null, typeMap: Record<string, { name: string; hue: number }>): Badge | null {
  if (typeId === UNCLASSIFIED) return { name: 'Unclassified', color: colors.textGhost }
  const t = typeId ? typeMap[typeId] : null
  return t ? { name: t.name, color: runTypeColor(t.hue) } : null
}

export function MonthHeader({ section, badge }: { section: RunSection; badge: Badge | null }) {
  const starts = useZoneStarts()
  const { dist } = useUnits()
  const zsec = sumZoneTimes(section.zoneHists, starts)
  const top = zsec ? topZones(zsec) : []
  return (
    <View style={s.monthHeader}>
      <View style={s.rowBetween}>
        <Text style={s.monthTitle}>{section.title}</Text>
        <Text style={s.monthStats}>{fmtStats(section.allStats, dist)}</Text>
      </View>
      {section.filteredStats && badge && (
        <View style={s.filteredRow}>
          <View style={[s.dot, { backgroundColor: badge.color }]} />
          <Text style={[s.filteredLabel, { color: badge.color }]}>{badge.name}</Text>
          <Text style={s.monthStats}>{fmtStats(section.filteredStats, dist)}</Text>
        </View>
      )}
      {top.length > 0 && (
        <View style={s.filteredRow}>
          {top.map((z, k) => (
            <Fragment key={z.zone}>
              {k > 0 && <Text style={s.monthStats}>·</Text>}
              <View style={[s.dot, { backgroundColor: zoneColor(z.zone - 1) }]} />
              <Text style={s.monthStats}>Z{z.zone} {z.pct}%</Text>
            </Fragment>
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
    <TouchableOpacity style={[s.pill, tint ? { borderColor: tint } : null]} onPress={onPress}>
      <Text style={[s.pillText, tint ? { color: tint } : null]}>{label}</Text>
      <Text style={[s.pillChevron, tint ? { color: tint } : null]}>▾</Text>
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

/** RA-39 run-type picker (pill, Dashboard card, bulk; RA-15 "Change"). current undefined = no ✓ (bulk). */
export function pickRunType(title: string, current: string | null | undefined, onPick: (typeId: string | null) => void) {
  const types = useRunTypeStore.getState().types
  const ids: (string | null)[] = [null, ...types.map(t => t.id)]
  const names = ['Unclassified', ...types.map(t => t.name)]
  pick(title, names.map((n, i) => (ids[i] === current ? `✓ ${n}` : n)), i => onPick(ids[i]))
}

// Picker list for choosing a run (compare). disabledIds = runs that can't be picked.
export function RunPickerList({ onPressRun, disabledIds = [] }: {
  onPressRun: (run: Run) => void
  disabledIds?: string[]
}) {
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null)
  const runs = useRunStore(s => s.runs)
  const typeMap = useTypeMap()
  const units = useUnits()
  const sections = buildSections(runs, selectedTypeId ? r => matchesType(r, selectedTypeId) : null)

  return (
    <View style={s.flex}>
      <View style={s.filters}>
        <FilterPill label={typeLabel(selectedTypeId)} onPress={() => pickType(setSelectedTypeId)} />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={run => run.id}
        extraData={[disabledIds, units.dist]}
        stickySectionHeadersEnabled
        renderSectionHeader={({ section }) => (
          <MonthHeader section={section as RunSection} badge={typeBadge(selectedTypeId, typeMap)} />
        )}
        renderSectionFooter={() => <View style={{ height: 14 }} />}
        renderItem={({ item }) => (
          <RunCard run={item} unit={units.dist} onPress={() => onPressRun(item)} disabled={disabledIds.includes(item.id)} />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        contentContainerStyle={s.listContent}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyText}>No runs match this filter.</Text>
          </View>
        }
      />
    </View>
  )
}

const s = StyleSheet.create({
  flex:        { flex: 1 },
  filters:     { flexDirection: 'row', gap: 10, paddingHorizontal: 24, paddingBottom: 6 },
  pill:        { ...buttons.outline, flexDirection: 'row', gap: 8, height: 34, borderRadius: 17, paddingVertical: 0, paddingHorizontal: 13 },
  pillText:    buttons.outlineText,
  pillChevron: { fontSize: 10, color: colors.lime },

  listContent: { paddingHorizontal: 24, paddingBottom: 32 },
  monthHeader: { backgroundColor: colors.bgApp, paddingTop: 16, paddingBottom: 12, gap: 6 },
  rowBetween:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  monthTitle:  { fontFamily: fonts.body, fontSize: 18, fontWeight: '600', color: colors.textPrimary },
  monthStats:  { fontFamily: fonts.mono, fontSize: 10, fontWeight: '500', color: colors.textSecondary, flexShrink: 1 },
  filteredRow: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'flex-end' },
  dot:         { width: 8, height: 8, borderRadius: 4 },
  filteredLabel: { fontFamily: fonts.body, fontSize: 10, fontWeight: '600' },

  empty:       { alignItems: 'center', paddingTop: 60 },
  emptyText:   { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted },
})
