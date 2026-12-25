import { useCallback, useMemo, useRef, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { Icon, type IconName } from '../../../src/components/Icon'
import { Section } from '../../../src/components/ui'
import { RaceCountdown } from '../../../src/components/Countdown'
import { RaceInvites } from '../../../src/components/RaceInvite'
import { RollingNumber, useArrivals } from '../../../src/components/Rolling'
import { RunCard } from '../../../src/components/RunCard'
import { matchesType, pickRunType, pickType, typeLabel } from '../../../src/components/RunPickerList'
import { TargetHero, TargetRow } from '../../../src/components/TargetCard'
import { getMeta, setMeta } from '../../../src/db/queries'
import { askOnce, recapDone } from '../../../src/notify/native'
import { inShort } from '../../../src/recap/cards'
import { homeYear, recapYears } from '../../../src/recap/recap'
import { useUnits, useZoneStarts } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useRunTypeStore } from '../../../src/store/useRunTypeStore'
import { suggestType } from '../../../src/autotype/suggest'
import { cardLevel, displayName, shoeDistance, shoeKmText } from '../../../src/shoes/shoes'
import { useShoeStore } from '../../../src/store/useShoeStore'
import { useTargets } from '../../../src/store/useTargetStore'
import { isActive } from '../../../src/targets/targets'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import { blockLabels, defaultFor, detect, isFartlek, label, labelRows, subProblem } from '../../../src/subtypes/subtypes'
import type { Run } from '../../../src/types'
import { fmtDate, fmtDistance, fmtDuration, fmtPace } from '../../../src/utils/format'
import { tapFeel } from '../../../src/utils/haptics'
import { getPeriodStats, inLast30Days } from '../../../src/utils/stats'
import { daysIntoWeek, type DistUnit, type WeekStart } from '../../../src/utils/units'
import { buttons, font, listDigits, palette, runColors, runTypeColor, shape, zoneColor } from '../../../src/utils/tokens'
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
  const roll = useArrivals()
  const w = getWeek(runs, TODAY, weekStart)
  const max = Math.max(...w.dayKm)
  const [num, unit] = splitDist(w.dist, units.dist)

  return (
    <View style={shape.card}>
      <Text style={s.cardTitle}>This week</Text>
      <Text style={font.caption}>{fmtDate(w.days[0])} – {fmtDate(w.days[6])}</Text>

      <View style={s.heroRow}>
        <View style={s.heroNum}>
          <RollingNumber text={num} roll={roll} style={font.number} />
          <Text style={font.support}>{unit}</Text>
        </View>
        {w.pct != null && (
          <View style={s.growth} accessible accessibilityLabel={`${w.pct >= 0 ? 'Up' : 'Down'} ${Math.abs(w.pct)}% vs. last week`}>
            <View style={s.growthRow}>
              <Icon name={w.pct >= 0 ? 'arrow.up' : 'arrow.down'} size={13} color={palette.ink} weight="semibold" />
              <Text style={font.bodyStrong}>{Math.abs(w.pct)}%</Text>
            </View>
            <Text style={font.caption}>vs. last week</Text>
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
                  <View style={[s.bar, { height: TRACK_H * km / max }, isMax && { backgroundColor: palette.running }]} />
                )}
              </View>
              <Text style={[font.chart, isMax && { color: palette.ink }]}>{DAY_LETTERS(weekStart)[i]}</Text>
            </View>
          )
        })}
      </View>

      <View style={[shape.divider, s.weekDivider]} />
      <View style={s.weekFooter}>
        <Text style={[font.caption, s.strong]}>{w.runCount} runs</Text>
        <Text style={font.caption}>{fmtDuration(w.time)}</Text>
        <Text style={font.caption}>{w.pace > 0 ? fmtPace(w.pace, units.dist) : '—'} avg. pace</Text>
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
      <Text style={font.caption}>{label}</Text>
      <Text style={[font.bodyStrong, { marginTop: 2 }]}>{value}</Text>
      <View style={s.deltaRow}>
        <Icon name={ARROW[dir]} size={11} color={palette.ink} weight="semibold" />
        {dir !== 'flat' && <Text style={font.caption}>{delta}</Text>}
      </View>
    </View>
  )
}

function ThirtyDayCard() {
  const runs = useRunStore(s => s.runs)
  const [zoneType, setZoneType] = useState<string | null>(null)  // null = All types; resets on app restart
  const starts = useZoneStarts()
  const roll = useArrivals()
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
    <View style={shape.card}>
      <Text style={s.cardTitle}>Last 30 days</Text>
      <View style={s.hero}>
        <View style={s.heroLeft}>
          <RollingNumber text={fmtDistance(c.totalDistanceKm, du)} roll={roll} style={font.number} />
          {hasPrev && <Text style={font.caption}>vs. {fmtDistance(p.totalDistanceKm, du)} prev 30 days</Text>}
        </View>
        {distPct != null && (
          <View style={s.heroRight}>
            <Text style={font.stat}>{distPct >= 0 ? '+' : '−'}{Math.abs(distPct)}%</Text>
            <Text style={font.caption}>{distPct >= 0 ? 'more' : 'less'} distance</Text>
          </View>
        )}
      </View>
      <View style={[shape.divider, s.divider]} />
      <View style={s.grid}>
        {stats.map(st => <StatCell key={st.label} {...st} />)}
      </View>
      <View style={[shape.divider, s.divider]} />
      <View style={s.zonesHead}>
        <Text style={s.cardTitle}>Time in zones</Text>
        <TouchableOpacity style={s.typePick} hitSlop={13} onPress={() => pickType(setZoneType)}>
          <Text style={font.link}>{typeLabel(zoneType)}</Text>
          <Icon name="chevron.up.chevron.down" size={12} color={palette.runningStrong} weight="semibold" />
        </TouchableOpacity>
      </View>
      {zoneSec ? (
        <View style={s.zoneRows}>
          {zonePcts(zoneSec).map((pct, i) => (
            <View key={i} style={s.zoneRow}>
              <Text style={[font.caption, s.zoneNum]}>{i + 1}</Text>
              <View style={s.zoneTrack}>
                {pct > 0 && <View style={[s.zoneFill, { width: `${pct}%`, backgroundColor: zoneColor(i) }]} />}
              </View>
              <Text style={[font.caption, s.zonePct]}>{pct}%</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={font.caption}>No heart-rate data in the last 30 days</Text>
      )}
    </View>
  )
}

// ─── Recent Runs ──────────────────────────────────────────────────────────────

function RecentRuns({ router }: { router: ReturnType<typeof useRouter> }) {
  const recent = useRunStore(s => s.runs).slice(0, 4)  // store is newest first
  const { dist } = useUnits()
  return (
    <View style={{ gap: 12 }}>
      <Section title="Recent runs" link={recent.length > 0 ? 'All runs' : undefined} onLink={() => router.navigate({ pathname: '/runs', params: { mine: '1' } })} />
      {recent.length === 0
        ? <Text style={[font.support, s.emptyRuns]}>Your first run from Apple Health will show up here.</Text>
        : recent.map(run => <RunCard key={run.id} run={run} unit={dist} />)}
    </View>
  )
}

// ─── Targets (RA-23) ──────────────────────────────────────────────────────────
// The main target big, up to 2 more as rows. A reached target leaves at once.

function TargetCards({ router }: { router: ReturnType<typeof useRouter> }) {
  const [main, ...more] = useTargets().filter(isActive)
  const { dist } = useUnits()
  const roll = useArrivals()
  if (!main) return null
  const open = () => router.push('/targets')
  return (
    <View style={{ gap: 12 }}>
      {/* key: when a target is reached the next one starts fresh, not from the old numbers */}
      <TargetHero key={main.target.id} s={main} unit={dist} roll={roll} onPress={open} />
      {more.length > 0 && (
        <TouchableOpacity style={s.targets} activeOpacity={0.8} onPress={open}>
          {more.slice(0, 2).map(t => <TargetRow key={t.target.id} s={t} unit={dist} />)}
          <Text style={[font.link, s.targetsAll]}>All {more.length + 1} targets ›</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

// ─── New run card (RA-39) ─────────────────────────────────────────────────────
// Runs that started after signup wait here until the user answers (a type or Unclassified).
// RA-15: the card suggests a type when suggestType() has a good guess; else it asks as before.

function NewRunHead({ count }: { count?: number }) {
  return (
    <View style={s.newRunHead}>
      <Icon name="figure.run" size={17} color={palette.running} weight="semibold" />
      <Text style={s.newRunTitle}>New run</Text>
      {count != null && count > 1 && <Text style={font.caption}>1 of {count}</Text>}
    </View>
  )
}

function NewRunCard({ router }: { router: ReturnType<typeof useRouter> }) {
  const runs = useRunStore(s => s.runs)
  const types = useRunTypeStore(s => s.types)
  const setType = useRunStore(s => s.setType)
  const setSubType = useRunStore(s => s.setSubType)
  const eff = useEffectiveSubTypes()
  const { dist: du } = useUnits()
  // RA-42 step 2: the run whose type was just chosen. Screen state only: leaving keeps the detected sub-type.
  const [confirmId, setConfirmId] = useState<string | null>(null)
  // RA-79 last step: the run to rate. Screen state only: gone after an answer or a restart; the run screen still offers it.
  const [feelId, setFeelId] = useState<string | null>(null)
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
  // RA-59: a run got its type and its questions are over → a good moment to ask about notifications (at most once per phone)
  const answered = lastChoice.current > 0 && !confirmId && !feelId
  useFocusEffect(useCallback(() => {
    if (!answered) return
    const t = setTimeout(askOnce, 1000)
    return () => clearTimeout(t)
  }, [answered]))
  const tooSoon = () => {
    if (Date.now() - lastChoice.current < 800) return true
    lastChoice.current = Date.now()
    return false
  }

  const confirmRun = confirmId ? runs.find(r => r.id === confirmId) : undefined
  const sub = confirmRun ? eff[confirmRun.id] ?? null : null
  if (confirmRun && label(sub, du) && sub && !subProblem(sub)) {
    return (
      <View style={s.newRun}>
        <NewRunHead />
        <Text style={font.bodyStrong} numberOfLines={1}>{confirmRun.name}</Text>
        <Text style={font.caption}>Sub-type</Text>
        <Text style={[font.bodyStrong, listDigits, s.blocks]}>{labelRows(sub, du)}</Text>
        <View style={s.newRunActions}>
          <View style={s.newRunGroup}>
            <TouchableOpacity style={buttons.primary} hitSlop={4} onPress={() => { lastChoice.current = Date.now(); setSubType(confirmRun.id, sub); setConfirmId(null) }}>
              <Text style={buttons.primaryText}>Confirm</Text>
            </TouchableOpacity>
            <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => { setConfirmId(null); router.push(`/run/${confirmRun.id}/sub-type`) }}>
              <Text style={buttons.linkText}>Edit</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => { lastChoice.current = Date.now(); setConfirmId(null) }}>
            <Text style={buttons.linkText}>Skip</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }
  // already rated meanwhile (on the run screen) → nothing to ask
  const feelRun = feelId ? runs.find(r => r.id === feelId && r.rpe == null) : undefined
  if (feelRun) {
    return (
      <View style={s.newRun}>
        <NewRunHead />
        <Text style={font.bodyStrong} numberOfLines={1}>{feelRun.name}</Text>
        <Text style={font.support}>How hard was it?</Text>
        <View style={s.newRunActions}>
          <TouchableOpacity style={buttons.primary} hitSlop={4} onPress={() => { if (tooSoon()) return; setFeelId(null); router.push(`/run/${feelRun.id}/feel`) }}>
            <Text style={buttons.primaryText}>Rate</Text>
          </TouchableOpacity>
          <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => { if (!tooSoon()) setFeelId(null) }}>
            <Text style={buttons.linkText}>Skip</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }
  if (!run) return null
  const choose = (typeId: string | null) => {
    if (tooSoon()) return
    setType([run.id], typeId)
    tapFeel()
    setFeelId(run.id)
    if (typeId) setConfirmId(run.id)  // Unclassified has no sub-type → no step 2
  }
  const suggested = suggestion ? types.find(t => t.id === suggestion.typeId) : undefined
  // Confirm with blocks = type + blocks in one tap (no step 2); without blocks = type only, as before.
  const confirm = (typeId: string) => {
    if (!blocks) return choose(typeId)
    if (tooSoon()) return
    setType([run.id], typeId)
    tapFeel()
    setFeelId(run.id)
    setSubType(run.id, blocks)
  }
  const editBlocks = (typeId: string) => {
    if (tooSoon()) return
    setType([run.id], typeId)
    tapFeel()
    setFeelId(run.id)
    router.push(`/run/${run.id}/sub-type`)
  }
  const lines = blockLabels(blocks, du)
  return (
    <TouchableOpacity style={s.newRun} activeOpacity={0.8} onPress={() => router.push(`/run/${run.id}`)}>
      <NewRunHead count={waiting.length} />
      <Text style={font.bodyStrong} numberOfLines={1}>{run.name}</Text>
      <Text style={font.support}>{fmtDate(run.date)} · {fmtDistance(run.distanceKm, du)} · {fmtDuration(run.timeSec)}</Text>
      <Text style={font.caption}>{suggested ? 'Suggested type' : 'Needs a type'}</Text>
      {suggested && suggestion && (
        <>
          <View style={s.newRunTypeRow}>
            <View style={[s.newRunDot, { backgroundColor: runTypeColor(suggested.hue) }]} />
            <Text style={[font.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>{suggested.name}</Text>
          </View>
          {lines.map((l, i) => <Text key={i} style={[s.block, listDigits]}>{l}</Text>)}
          <Text style={font.caption} numberOfLines={1}>{suggestion.reason}</Text>
        </>
      )}
      <View style={s.newRunActions}>
        {suggested ? (
          <View style={s.newRunGroup}>
            <TouchableOpacity style={buttons.primary} hitSlop={4} onPress={() => confirm(suggested.id)}>
              <Text style={buttons.primaryText}>Confirm</Text>
            </TouchableOpacity>
            <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => pickRunType(run.name, suggested.id, choose)}>
              <Text style={buttons.linkText}>Change</Text>
            </TouchableOpacity>
            {blocks && (
              <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => editBlocks(suggested.id)}>
                <Text style={buttons.linkText}>Edit blocks</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <TouchableOpacity style={buttons.primary} hitSlop={4} onPress={() => pickRunType(run.name, undefined, choose)}>
            <Text style={buttons.primaryText}>Choose type ▾</Text>
          </TouchableOpacity>
        )}
        {waiting.length > 1 && (
          <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => { if (!tooSoon()) router.navigate({ pathname: '/runs', params: { bulk: '1' } }) }}>
            <Text style={buttons.linkText}>Set all {waiting.length} ›</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  )
}

// ─── Shoe alert (RA-8) ────────────────────────────────────────────────────────
// Warning card from 90% (and again at 100%) until dismissed; one card per shoe.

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
              <Icon name="exclamationmark.triangle.fill" size={17} color={runColors.warn} />
              <Text style={[font.bodyStrong, s.flex]} numberOfLines={1}>
                {displayName(shoe)} {l === 100 ? 'has reached its limit' : `is at ${pct}%`}
              </Text>
              <TouchableOpacity hitSlop={16} accessibilityLabel="Dismiss" accessibilityRole="button" onPress={() => update(shoe.id, { card_dismissed: l })}>
                <Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" />
              </TouchableOpacity>
            </View>
            <Text style={font.support}>
              {shoeKmText(dist, shoe.limit_km, du)} · Time to get a new pair.{' '}
              <Text style={font.link} onPress={() =>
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

// ─── Year recap (RA-69) ───────────────────────────────────────────────────────
// From Dec 26 to Jan 14, until closed (this phone, this login). Later it is under Runs → Progress.

function RecapInvite({ router }: { router: ReturnType<typeof useRouter> }) {
  const runs = useRunStore(s => s.runs)
  const { dist } = useUnits()
  const [, redraw] = useState(0)
  const today = iso(new Date()), year = homeYear(today)
  const y = year != null && !getMeta(`recap_closed:${year}`) && recapYears(runs, today).find(x => x.year === year)
  if (!y) return null
  return (
    <View style={s.shoeAlert}>
      <View style={s.shoeAlertRow}>
        <Text style={[font.section, s.flex]} accessibilityRole="header">Your {y.year}</Text>
        <TouchableOpacity hitSlop={16} accessibilityLabel="Dismiss" accessibilityRole="button" onPress={() => { setMeta(`recap_closed:${y.year}`, '1'); recapDone(y.year); redraw(n => n + 1) }}>
          <Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" />
        </TouchableOpacity>
      </View>
      <Text style={font.support}>{inShort(y, dist)}. Look back on your year.</Text>
      <View style={s.newRunActions}>
        <TouchableOpacity style={buttons.primary} hitSlop={4} onPress={() => router.push(`/recap/${y.year}`)}>
          <Text style={buttons.primaryText}>See your year</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const router = useRouter()
  return (
    // the large title "Home" comes from the tab's stack (_layout.tsx); the bar sits over this scroll view
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={shape.screen} contentContainerStyle={s.content}>
      <NewRunCard router={router} />
      <RaceInvites />
      <RaceCountdown />
      <ShoeAlertCards router={router} />
      <RecapInvite router={router} />
      <TargetCards router={router} />
      <ThirtyDayCard />
      <WeekCard />
      <RecentRuns router={router} />
    </ScrollView>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  content:  { ...shape.content, paddingTop: 8 },
  flex:     { flex: 1 },
  strong:   { fontWeight: '600', color: palette.ink },
  cardTitle:{ ...font.support, fontWeight: '600' },
  divider:  { marginVertical: 14 },

  // Targets (RA-23)
  targets:        { ...shape.card, gap: 14 },
  targetsAll:     { textAlign: 'right' },
  // Shoe alert (RA-8)
  shoeAlert:      { ...shape.card, gap: 4 },
  shoeAlertRow:   { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // New run card (RA-39)
  newRun:         { ...shape.card, gap: 4 },
  newRunHead:     { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newRunTitle:    { ...font.support, fontWeight: '600', color: palette.runningStrong, flex: 1 },
  newRunTypeRow:  { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  newRunDot:      { width: 10, height: 10, borderRadius: 5 },
  block:          { ...font.support, color: palette.ink },
  blocks:         { marginTop: 2 },
  newRunActions:  { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 8 },
  newRunGroup:    { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },

  // Week card
  heroRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, marginTop: 8 },
  heroNum:    { flexDirection: 'row', alignItems: 'baseline', gap: 6, flexShrink: 1 },
  growth:     { alignItems: 'flex-end' },
  growthRow:  { flexDirection: 'row', alignItems: 'center', gap: 4 },

  bars:      { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, paddingHorizontal: 4 },
  barCol:    { alignItems: 'center', gap: 6 },
  track:     { width: 28, height: TRACK_H, borderRadius: 7, backgroundColor: palette.fillSoft, justifyContent: 'flex-end', overflow: 'hidden' },
  bar:       { width: 28, borderRadius: 7, backgroundColor: palette.runningPale },

  weekDivider: { marginTop: 14 },
  weekFooter:  { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 4, marginTop: 12 },

  // 30-day card
  hero:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginTop: 8 },
  heroLeft:    { flexShrink: 1 },
  heroRight:   { alignItems: 'flex-end' },
  grid:        { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  cell:        { width: '50%', paddingRight: 8 },
  deltaRow:    { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  zonesHead:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10 },
  typePick:    { flexDirection: 'row', alignItems: 'center', gap: 6 },
  zoneRows:    { gap: 8 },
  zoneRow:     { flexDirection: 'row', alignItems: 'center', gap: 8 },
  zoneNum:     { width: 14, color: palette.ink },
  zoneTrack:   { flex: 1, height: 14, borderRadius: 5, backgroundColor: palette.fillSoft, overflow: 'hidden' },
  zoneFill:    { height: 14, borderRadius: 5 },
  zonePct:     { width: 40, textAlign: 'right', color: palette.ink },

  emptyRuns:    { textAlign: 'center', paddingVertical: 14 },
})
