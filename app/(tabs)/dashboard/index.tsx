import { useMemo, useRef, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Icon, type IconName } from '../../../src/components/Icon'
import { RunCard } from '../../../src/components/RunCard'
import { matchesType, pickRunType, pickType, typeLabel } from '../../../src/components/RunPickerList'
import { TargetHero, TargetRow } from '../../../src/components/TargetCard'
import { useUnits, useZoneStarts } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useRunTypeStore } from '../../../src/store/useRunTypeStore'
import { suggestType } from '../../../src/autotype/suggest'
import { cardLevel, displayName, shoeDistance, shoeKmText } from '../../../src/shoes/shoes'
import { useShoeStore } from '../../../src/store/useShoeStore'
import { useTargets } from '../../../src/store/useTargetStore'
import { onDashboard } from '../../../src/targets/targets'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import { blockLabels, defaultFor, detect, isFartlek, label, subProblem } from '../../../src/subtypes/subtypes'
import type { Run } from '../../../src/types'
import { fmtDate, fmtDistance, fmtDuration, fmtPace } from '../../../src/utils/format'
import { getPeriodStats, inLast30Days } from '../../../src/utils/stats'
import { daysIntoWeek, type DistUnit, type WeekStart } from '../../../src/utils/units'
import { colors, fonts, spacing, buttons, runTypeColor, zoneColor } from '../../../src/utils/tokens'
import { sumZoneTimes, zonePcts } from '../../../src/utils/zones'

// ─── Module-level constants ───────────────────────────────────────────────────

const TODAY = new Date()

// Local-date ISO (toISOString would shift to UTC)
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

// Split "24.8 km" into ["24.8", "km"] so the number and unit can be styled apart
const splitDist = (km: number, u: DistUnit) => fmtDistance(km, u).split(' ')

// ─── Week stats (calendar week, from the user's first weekday) ──────────────────────────────────────

function getWeek(runs: Run[], today: Date, ws: WeekStart) {
  const first = addDays(today, -daysIntoWeek(today, ws))
  const days = Array.from({ length: 7 }, (_, i) => iso(addDays(first, i)))
  const inRange = (from: string, to: string) => runs.filter(r => r.date >= from && r.date <= to)

  const week = inRange(days[0], days[6])
  const dayKm = days.map(d => week.filter(r => r.date === d).reduce((s, r) => s + r.distanceKm, 0))
  const dist = week.reduce((s, r) => s + r.distanceKm, 0)
  const time = week.reduce((s, r) => s + r.timeSec, 0)
  // Last week up to the same weekday, so mid-week isn't compared against a full week
  const lastDist = inRange(iso(addDays(first, -7)), iso(addDays(today, -7))).reduce((s, r) => s + r.distanceKm, 0)

  return {
    days, dayKm, dist, time,
    runCount: week.length,
    pace: dist > 0 ? time / dist : 0,
    pct: lastDist > 0 ? Math.round((dist - lastDist) / lastDist * 100) : null,
  }
}

const DAY_LETTERS = (ws: WeekStart) => (ws === 0 ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'])
const TRACK_H = 64

function WeekCard() {
  const runs = useRunStore(s => s.runs)
  const units = useUnits()
  const { weekStart } = units
  const w = getWeek(runs, TODAY, weekStart)
  const max = Math.max(...w.dayKm)
  const [num, unit] = splitDist(w.dist, units.dist)

  return (
    <View style={s.weekCard}>
      <Text style={s.weekTitle}>This week</Text>
      <Text style={s.weekRange}>{fmtDate(w.days[0])} – {fmtDate(w.days[6])}</Text>

      <View style={s.heroRow}>
        <View style={s.heroNum}>
          <Text style={s.heroValue}>{num}</Text>
          <Text style={s.heroUnit}>{unit}</Text>
        </View>
        {w.pct != null && (
          <View style={s.growth}>
            <View style={s.growthPill}>
              <Text style={s.growthText}>{w.pct >= 0 ? '↗' : '↘'}  {Math.abs(w.pct)}%</Text>
            </View>
            <Text style={s.growthLabel}>vs. last week</Text>
          </View>
        )}
      </View>

      <View style={s.bars}>
        {w.dayKm.map((km, i) => {
          const isMax = km > 0 && km === max
          return (
            <View key={i} style={s.barCol}>
              <View style={s.track}>
                {km > 0 && (
                  <View style={[s.bar, { height: TRACK_H * km / max }, isMax && { backgroundColor: colors.lime }]} />
                )}
              </View>
              <Text style={[s.barLabel, isMax && { color: colors.ink }]}>{DAY_LETTERS(weekStart)[i]}</Text>
            </View>
          )
        })}
      </View>

      <View style={s.weekDivider} />
      <View style={s.weekFooter}>
        <Text style={s.footerStrong}>{w.runCount} runs</Text>
        <Text style={s.footerText}>{fmtDuration(w.time)}</Text>
        <Text style={s.footerText}>{w.pace > 0 ? fmtPace(w.pace, units.dist) : '—'} avg. pace</Text>
      </View>
    </View>
  )
}

// ─── 30-day card ──────────────────────────────────────────────────────────────

type DeltaDir = 'up' | 'down' | 'flat'

function deltaDir(current: number, previous: number, lowerIsBetter = false, useAbsolute = false): DeltaDir {
  if (previous === 0 && current === 0) return 'flat'
  if (previous === 0) return lowerIsBetter ? 'down' : 'up'
  if (useAbsolute) {
    const diff = current - previous
    if (diff === 0) return 'flat'
    return (lowerIsBetter ? diff < 0 : diff > 0) ? 'up' : 'down'
  }
  const pct = (current - previous) / previous
  if (Math.abs(pct) < 0.02) return 'flat'
  return (lowerIsBetter ? pct < 0 : pct > 0) ? 'up' : 'down'
}

function fmtDelta(current: number, previous: number, formatter: (n: number) => string): string {
  const diff = current - previous
  return `${diff >= 0 ? '+' : '−'}${formatter(Math.abs(diff))}`
}

function fmtPaceDelta(currentSec: number, previousSec: number, unit: 'km' | 'mi'): string {
  const factor = unit === 'mi' ? 1.60934 : 1
  const absDiff = Math.abs(currentSec - previousSec) * factor
  const m = Math.floor(absDiff / 60)
  const sec = Math.round(absDiff % 60)
  return `${m}:${String(sec).padStart(2, '0')}${unit === 'mi' ? '/mi' : '/km'}`
}

const ARROW: Record<DeltaDir, IconName> = { up: 'arrow.up', down: 'arrow.down', flat: 'arrow.right' }

interface Stat { label: string; value: string; dir: DeltaDir; delta: string }

function StatCell({ label, value, dir, delta }: Stat) {
  return (
    <View style={s.cell}>
      <Text style={s.cellLabel}>{label}</Text>
      <Text style={s.cellValue}>{value}</Text>
      <View style={s.deltaRow}>
        <Icon name={ARROW[dir]} size={11} color={colors.ink} weight="semibold" />
        {dir !== 'flat' && <Text style={s.deltaText}>{delta}</Text>}
      </View>
    </View>
  )
}

function ThirtyDayCard() {
  const runs = useRunStore(s => s.runs)
  const [zoneType, setZoneType] = useState<string | null>(null)  // null = All types; resets on app restart
  const starts = useZoneStarts()
  const { dist: du } = useUnits()
  const zoneRuns = inLast30Days(runs, TODAY).filter(r => !zoneType || matchesType(r, zoneType))
  const zoneSec = sumZoneTimes(zoneRuns.map(r => r.hrHist), starts)
  const { current: c, previous: p } = getPeriodStats(runs, TODAY)
  const hasPrev = p.runCount > 0
  const d = (dir: DeltaDir, delta: string) => hasPrev ? { dir, delta } : { dir: 'flat' as DeltaDir, delta: '' }

  const paceDir = deltaDir(c.avgPaceSecPerKm, p.avgPaceSecPerKm, true)
  const stats: Stat[] = [
    { label: 'Total time', value: fmtDuration(c.totalTimeSec),
      ...d(deltaDir(c.totalTimeSec, p.totalTimeSec), fmtDelta(c.totalTimeSec, p.totalTimeSec, fmtDuration)) },
    { label: 'Runs', value: String(c.runCount),
      ...d(deltaDir(c.runCount, p.runCount, false, true), fmtDelta(c.runCount, p.runCount, n => String(Math.round(n)))) },
    { label: 'Avg pace', value: c.avgPaceSecPerKm > 0 ? fmtPace(c.avgPaceSecPerKm, du) : '—',
      ...d(paceDir, `${paceDir === 'up' ? 'Faster' : 'Slower'} ${fmtPaceDelta(c.avgPaceSecPerKm, p.avgPaceSecPerKm, du)}`) },
    { label: 'Avg distance', value: fmtDistance(c.avgDistanceKm, du),
      ...d(deltaDir(c.avgDistanceKm, p.avgDistanceKm), fmtDelta(c.avgDistanceKm, p.avgDistanceKm, n => fmtDistance(n, du))) },
    { label: 'Avg time', value: fmtDuration(c.avgTimeSec),
      ...d(deltaDir(c.avgTimeSec, p.avgTimeSec), fmtDelta(c.avgTimeSec, p.avgTimeSec, fmtDuration)) },
  ]

  const distPct = hasPrev && p.totalDistanceKm > 0
    ? Math.round((c.totalDistanceKm - p.totalDistanceKm) / p.totalDistanceKm * 100)
    : null

  return (
    <View style={s.limeCard}>
      <Text style={s.limeEyebrow}>LAST 30 DAYS</Text>
      <View style={s.limeHero}>
        <View>
          <Text style={s.limeValue}>{fmtDistance(c.totalDistanceKm, du)}</Text>
          {hasPrev && <Text style={s.limeSub}>vs. {fmtDistance(p.totalDistanceKm, du)} prev 30 days</Text>}
        </View>
        {distPct != null && (
          <View style={s.limeRight}>
            <Text style={s.limePct}>{distPct >= 0 ? '+' : '−'}{Math.abs(distPct)}%</Text>
            <Text style={s.limeSub}>{distPct >= 0 ? 'more' : 'less'} distance</Text>
          </View>
        )}
      </View>
      <View style={s.limeDivider} />
      <View style={s.grid}>
        {stats.map(st => <StatCell key={st.label} {...st} />)}
      </View>
      <View style={s.limeDivider} />
      <View style={s.zonesHead}>
        <Text style={s.limeEyebrow}>TIME IN ZONES</Text>
        <TouchableOpacity style={s.inkPill} onPress={() => pickType(setZoneType)}>
          <Text style={s.inkPillText}>{typeLabel(zoneType)} ▾</Text>
        </TouchableOpacity>
      </View>
      {zoneSec ? (
        <View style={s.zoneRows}>
          {zonePcts(zoneSec).map((pct, i) => (
            <View key={i} style={s.zoneRow}>
              <Text style={s.zoneNum}>{i + 1}</Text>
              <View style={s.zoneTrack}>
                {pct > 0 && <View style={[s.zoneFill, { width: `${pct}%`, backgroundColor: zoneColor(i) }]} />}
              </View>
              <Text style={s.zonePct}>{pct}%</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={s.zonesEmpty}>No heart-rate data in the last 30 days</Text>
      )}
    </View>
  )
}

// ─── Recent Runs ──────────────────────────────────────────────────────────────

function RecentRuns({ router }: { router: ReturnType<typeof useRouter> }) {
  const recent = useRunStore(s => s.runs).slice(0, 4)  // store is newest first
  const { dist } = useUnits()
  return (
    <View style={{ gap: 11 }}>
      <View style={s.rowBetween}>
        <Text style={s.sectionTitle}>Recent runs</Text>
        {recent.length > 0 && (
          <TouchableOpacity style={s.pill} onPress={() => router.navigate({ pathname: '/runs', params: { mine: '1' } })}>
            <Text style={s.pillText}>All runs ›</Text>
          </TouchableOpacity>
        )}
      </View>
      {recent.length === 0
        ? <Text style={s.emptyRuns}>Your first run from Apple Health will show up here.</Text>
        : recent.map(run => <RunCard key={run.id} run={run} unit={dist} />)}
    </View>
  )
}

// ─── Targets (RA-23) ──────────────────────────────────────────────────────────
// The main target big, up to 2 more as rows. A reached target leaves at once.

function TargetCards({ router }: { router: ReturnType<typeof useRouter> }) {
  const [main, ...more] = useTargets().filter(onDashboard)
  const { dist } = useUnits()
  if (!main) return null
  const open = () => router.push('/targets')
  return (
    <View style={{ gap: 10 }}>
      <TargetHero s={main} unit={dist} onPress={open} />
      {more.length > 0 && (
        <TouchableOpacity style={s.targets} activeOpacity={0.8} onPress={open}>
          {more.slice(0, 2).map(t => <TargetRow key={t.target.id} s={t} unit={dist} />)}
          <Text style={s.targetsAll}>All {more.length + 1} targets ›</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

// ─── New run card (RA-39) ─────────────────────────────────────────────────────
// Runs that started after signup wait here until the user answers (a type or Unclassified).
// RA-15: the card suggests a type when suggestType() has a good guess; else it asks as before.

function NewRunCard({ router }: { router: ReturnType<typeof useRouter> }) {
  const runs = useRunStore(s => s.runs)
  const types = useRunTypeStore(s => s.types)
  const setType = useRunStore(s => s.setType)
  const setSubType = useRunStore(s => s.setSubType)
  const eff = useEffectiveSubTypes()
  const { dist: du } = useUnits()
  // RA-42 step 2: the run whose type was just chosen. Screen state only: leaving keeps the detected sub-type.
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const waiting = runs.filter(r => r.needsType)  // store is newest first
  const run: Run | undefined = waiting[waiting.length - 1]  // oldest first
  // Recomputed, never stored. Hook stays above the early returns.
  const suggestion = useMemo(() => (run ? suggestType(run, runs, types) : null), [run, runs, types])
  // One tap: the blocks the run would get once it has the suggested type, so Confirm saves both.
  const blocks = useMemo(() => {
    if (!run || !suggestion) return null
    const fartlek = isFartlek(types.find(t => t.id === suggestion.typeId)?.name)
    const sub = detect({ ...run, typeId: suggestion.typeId }, defaultFor(runs, suggestion.typeId), fartlek)
    return sub && label(sub, du) && !subProblem(sub) ? sub : null
  }, [run, runs, suggestion, types, du])
  // A run with no sub-type step goes straight to the next waiting run, whose Confirm sits in the same place:
  // a quick double tap must not type that run unseen.
  const lastChoice = useRef(0)

  const confirmRun = confirmId ? runs.find(r => r.id === confirmId) : undefined
  const sub = confirmRun ? eff[confirmRun.id] ?? null : null
  if (confirmRun && label(sub, du) && sub && !subProblem(sub)) {
    return (
      <View style={s.newRun}>
        <Text style={s.newRunKicker}>NEW RUN · SUB-TYPE</Text>
        <Text style={s.newRunName} numberOfLines={1}>{confirmRun.name}</Text>
        <Text style={s.newRunSub}>{label(sub, du)}</Text>
        <View style={s.newRunActions}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={s.newRunBtn} onPress={() => { setSubType(confirmRun.id, sub); setConfirmId(null) }}>
              <Text style={s.newRunBtnText}>Confirm</Text>
            </TouchableOpacity>
            <TouchableOpacity style={buttons.outline} onPress={() => { setConfirmId(null); router.push(`/run/${confirmRun.id}/sub-type`) }}>
              <Text style={buttons.outlineText}>Edit</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity hitSlop={8} onPress={() => setConfirmId(null)}>
            <Text style={s.newRunLink}>Skip</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }
  if (!run) return null
  const tooSoon = () => {
    if (Date.now() - lastChoice.current < 800) return true
    lastChoice.current = Date.now()
    return false
  }
  const choose = (typeId: string | null) => {
    if (tooSoon()) return
    setType([run.id], typeId)
    if (typeId) setConfirmId(run.id)  // Unclassified has no sub-type → no step 2
  }
  const suggested = suggestion ? types.find(t => t.id === suggestion.typeId) : undefined
  // Confirm with blocks = type + blocks in one tap (no step 2); without blocks = type only, as before.
  const confirm = (typeId: string) => {
    if (!blocks) return choose(typeId)
    if (tooSoon()) return
    setType([run.id], typeId)
    setSubType(run.id, blocks)
  }
  const editBlocks = (typeId: string) => {
    if (tooSoon()) return
    setType([run.id], typeId)
    router.push(`/run/${run.id}/sub-type`)
  }
  const lines = blockLabels(blocks, du)
  return (
    <TouchableOpacity style={s.newRun} activeOpacity={0.8} onPress={() => router.push(`/run/${run.id}`)}>
      <View style={s.newRunKickerRow}>
        <Text style={s.newRunKicker}>{suggested ? 'NEW RUN · SUGGESTED TYPE' : 'NEW RUN · NEEDS A TYPE'}</Text>
        {waiting.length > 1 && <Text style={s.newRunBadge}>1 of {waiting.length}</Text>}
      </View>
      <Text style={s.newRunName} numberOfLines={1}>{run.name}</Text>
      <Text style={s.newRunMeta}>{fmtDate(run.date)} · {fmtDistance(run.distanceKm, du)} · {fmtDuration(run.timeSec)}</Text>
      {suggested && suggestion && (
        <>
          <View style={s.newRunTypeRow}>
            <View style={[s.newRunDot, { backgroundColor: runTypeColor(suggested.hue) }]} />
            <Text style={s.newRunType} numberOfLines={1}>{suggested.name}</Text>
          </View>
          {lines.slice(0, 3).map((l, i) => <Text key={i} style={s.newRunBlock} numberOfLines={1}>{l}</Text>)}
          {lines.length > 3 && (
            <Text style={s.newRunMore}>+ {lines.length - 3} more block{lines.length - 3 > 1 ? 's' : ''}</Text>
          )}
          <Text style={s.newRunReason} numberOfLines={1}>{suggestion.reason}</Text>
        </>
      )}
      <View style={s.newRunActions}>
        {suggested ? (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TouchableOpacity style={s.newRunBtn} onPress={() => confirm(suggested.id)}>
              <Text style={s.newRunBtnText}>Confirm</Text>
            </TouchableOpacity>
            <TouchableOpacity style={buttons.outline} onPress={() => pickRunType(run.name, suggested.id, choose)}>
              <Text style={buttons.outlineText}>Change</Text>
            </TouchableOpacity>
            {blocks && (
              <TouchableOpacity hitSlop={8} onPress={() => editBlocks(suggested.id)}>
                <Text style={s.newRunLink}>Edit blocks</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <TouchableOpacity style={s.newRunBtn} onPress={() => pickRunType(run.name, undefined, choose)}>
            <Text style={s.newRunBtnText}>Choose type ▾</Text>
          </TouchableOpacity>
        )}
        {waiting.length > 1 && (
          <TouchableOpacity hitSlop={8} onPress={() => router.navigate({ pathname: '/runs', params: { bulk: '1' } })}>
            <Text style={s.newRunLink}>Set all {waiting.length} ›</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  )
}

// ─── Shoe alert (RA-8) ────────────────────────────────────────────────────────
// Orange card from 90% (and again at 100%) until dismissed; one card per shoe.

function ShoeAlertCards({ router }: { router: ReturnType<typeof useRouter> }) {
  const shoes = useShoeStore(s => s.shoes)
  const runs = useRunStore(s => s.runs)
  const { update, retire } = useShoeStore.getState()
  const { dist: du } = useUnits()
  return (
    <>
      {shoes.map(shoe => {
        const dist = shoeDistance(shoe, runs)
        const l = cardLevel(shoe, dist)
        if (!l) return null
        const pct = Math.floor((dist / shoe.limit_km) * 100)
        return (
          <TouchableOpacity key={shoe.id} style={s.shoeAlert} activeOpacity={0.8} onPress={() => router.push(`/shoes/${shoe.id}`)}>
            <View style={s.shoeAlertRow}>
              <Text style={s.shoeAlertTitle} numberOfLines={1}>
                {displayName(shoe)} {l === 100 ? 'has reached its limit' : `is at ${pct}%`}
              </Text>
              <TouchableOpacity hitSlop={10} onPress={() => update(shoe.id, { card_dismissed: l })}>
                <Text style={s.shoeAlertX}>✕</Text>
              </TouchableOpacity>
            </View>
            <Text style={s.shoeAlertText}>
              {shoeKmText(dist, shoe.limit_km, du)} · Time to get a new pair.{' '}
              <Text style={s.shoeAlertLink} onPress={() =>
                Alert.alert(`Retire ${displayName(shoe)}?`, 'It keeps its runs and moves to the Retired list.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Retire', style: 'destructive', onPress: () => retire(shoe.id) },
                ])}>Retire</Text>
            </Text>
          </TouchableOpacity>
        )
      })}
    </>
  )
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const router = useRouter()
  return (
    // the large title "Home" comes from the tab's stack (_layout.tsx); the bar sits over this scroll view
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={s.safe} contentContainerStyle={s.content}>
      <TargetCards router={router} />
      <NewRunCard router={router} />
      <ShoeAlertCards router={router} />
      <ThirtyDayCard />
      <WeekCard />
      <RecentRuns router={router} />
    </ScrollView>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  // Targets (RA-23)
  targets:        { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderDefault, borderRadius: 18, padding: 14, gap: 14 },
  targetsAll:     { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.textPrimary, textAlign: 'right' },
  // Shoe alert (RA-8)
  shoeAlert:      { backgroundColor: '#3a2414', borderWidth: 1, borderColor: colors.iconOrange, borderRadius: 18, padding: 14, gap: 4 },
  shoeAlertRow:    { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shoeAlertTitle:  { flex: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '700', color: '#ffd0ad' },
  shoeAlertX:      { fontSize: 14, color: '#ffb27a' },
  shoeAlertText:   { fontFamily: fonts.body, fontSize: 13, color: '#ffb27a' },
  shoeAlertLink:   { textDecorationLine: 'underline', fontWeight: '600' },
  // New run card (dark, lime border) — RA-39; lime stays for the summary
  newRun:          { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.lime, borderRadius: 18, padding: 14, gap: 3 },
  newRunKickerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newRunKicker:    { fontFamily: fonts.body, fontSize: 10, fontWeight: '700', letterSpacing: 0.4, color: colors.lime },
  newRunBadge:     { fontFamily: fonts.body, fontSize: 9, fontWeight: '700', color: colors.textPrimary, backgroundColor: colors.textPrimary + '22',
                     borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  newRunSub:       { fontFamily: fonts.mono, fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginTop: 4 },
  newRunName:      { fontFamily: fonts.body, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  newRunMeta:      { fontFamily: fonts.mono, fontSize: 10, color: colors.textSecondary },
  newRunTypeRow:   { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  newRunDot:       { width: 8, height: 8, borderRadius: 4 },
  newRunType:      { fontFamily: fonts.body, fontSize: 15, fontWeight: '700', color: colors.textPrimary, flexShrink: 1 },
  newRunBlock:     { fontFamily: fonts.mono, fontSize: 13, fontWeight: '700', color: colors.accent },
  newRunMore:      { fontFamily: fonts.body, fontSize: 11, color: colors.accent },
  newRunReason:   { fontFamily: fonts.body, fontSize: 11, color: colors.textSecondary },
  newRunActions:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 },
  newRunBtn:       { backgroundColor: colors.lime, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 },
  newRunBtnText:   { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.onAccent },
  newRunLink:      { fontFamily: fonts.body, fontSize: 11, fontWeight: '700', color: colors.lime, textDecorationLine: 'underline' },

  safe:    { flex: 1, backgroundColor: colors.bgApp },
  content: { paddingHorizontal: 24, paddingVertical: spacing.screenH, gap: 22 },

  // Week card (lavender)
  weekCard:   { backgroundColor: colors.highlight, borderRadius: 26, padding: 22 },
  weekTitle:  { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.ink },
  weekRange:  { fontFamily: fonts.body, fontSize: 11, fontWeight: '500', color: colors.ink, opacity: 0.7, marginTop: 6 },
  heroRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 8 },
  heroNum:    { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  heroValue:  { fontFamily: fonts.mono, fontSize: 56, fontWeight: '600', color: colors.ink },
  heroUnit:   { fontFamily: fonts.body, fontSize: 17, fontWeight: '500', color: colors.ink },
  growth:     { alignItems: 'center', marginTop: 15, gap: 8 },
  growthPill: { backgroundColor: colors.highlight, borderRadius: 14, paddingHorizontal: 17, paddingVertical: 7, minWidth: 98 },
  growthText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: '600', color: colors.ink },
  growthLabel:{ fontFamily: fonts.body, fontSize: 10, color: colors.ink, opacity: 0.75 },

  bars:      { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, paddingHorizontal: 4 },
  barCol:    { alignItems: 'center', gap: 8 },
  track:     { width: 28, height: TRACK_H, borderRadius: 7, backgroundColor: 'rgba(28,28,30,0.06)', justifyContent: 'flex-end', overflow: 'hidden' },
  bar:       { width: 28, borderRadius: 7, backgroundColor: 'rgba(28,28,30,0.6)' },
  barLabel:  { fontFamily: fonts.body, fontSize: 10, fontWeight: '500', color: 'rgba(28,28,30,0.65)' },

  weekDivider: { height: 1, backgroundColor: 'rgba(28,28,30,0.14)', marginTop: 13 },
  weekFooter:  { flexDirection: 'row', justifyContent: 'space-between', marginTop: 13 },
  footerStrong:{ fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.ink },
  footerText:  { fontFamily: fonts.mono, fontSize: 11, fontWeight: '500', color: colors.ink },

  // 30-day card (lime)
  limeCard:    { backgroundColor: colors.highlight, borderRadius: 22, padding: 18 },
  limeEyebrow: { fontFamily: fonts.body, fontSize: 10, fontWeight: '600', color: colors.ink },
  limeHero:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 8 },
  limeValue:   { fontFamily: fonts.mono, fontSize: 26, fontWeight: '600', color: colors.ink },
  limeSub:     { fontFamily: fonts.body, fontSize: 11, fontWeight: '500', color: colors.ink, marginTop: 4 },
  limeRight:   { alignItems: 'flex-start' },
  limePct:     { fontFamily: fonts.mono, fontSize: 25, fontWeight: '600', color: colors.ink },
  limeDivider: { height: 1, backgroundColor: 'rgba(28,28,30,0.14)', marginVertical: 14 },
  grid:        { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  cell:        { width: '33.33%' },
  cellLabel:   { fontFamily: fonts.body, fontSize: 10, fontWeight: '500', color: colors.ink, opacity: 0.7 },
  cellValue:   { fontFamily: fonts.mono, fontSize: 16, fontWeight: '600', color: colors.ink, marginTop: 3 },
  deltaRow:    { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 },
  deltaText:   { fontFamily: fonts.body, fontSize: 10, color: colors.ink },
  zonesHead:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  inkPill:     { borderWidth: 1, borderColor: colors.ink, borderRadius: 13, paddingHorizontal: 10, paddingVertical: 4 },
  inkPillText: { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.ink },
  zoneRows:    { gap: 6 },
  zoneRow:     { flexDirection: 'row', alignItems: 'center', gap: 8 },
  zoneNum:     { width: 12, fontFamily: fonts.mono, fontSize: 13, fontWeight: '700', color: colors.ink },
  zoneTrack:   { flex: 1, height: 14, borderRadius: 5, backgroundColor: 'rgba(28,28,30,0.10)', overflow: 'hidden' },
  zoneFill:    { height: 14, borderRadius: 5 },
  zonePct:     { width: 36, textAlign: 'right', fontFamily: fonts.mono, fontSize: 11, fontWeight: '600', color: colors.ink },
  zonesEmpty:  { fontFamily: fonts.body, fontSize: 12, color: colors.ink, opacity: 0.7 },

  // Recent runs
  rowBetween:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontFamily: fonts.body, fontSize: 19, fontWeight: '600', color: colors.textPrimary },
  pill:         buttons.outline,
  pillText:     buttons.outlineText,
  emptyRuns:    { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary, textAlign: 'center', paddingVertical: 14 },

})
