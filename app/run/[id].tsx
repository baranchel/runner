import { useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react'
import { Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { runKudos } from '../../src/api/friends'
import { MapPlaceholder } from '../../src/components/MapPlaceholder'
import { RunCard } from '../../src/components/RunCard'
import { names, type Person } from '../../src/friends/friends'
import { pick, pickRunType } from '../../src/components/RunPickerList'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRunStore } from '../../src/store/useRunStore'
import { useUnits } from '../../src/store/useProfileStore'
import { useTypeMap } from '../../src/store/useRunTypeStore'
import { useRunSource, useSourceStarts } from '../../src/run/RunSource'
import { displayName } from '../../src/shoes/shoes'
import { activeShoes, useShoeStore } from '../../src/store/useShoeStore'
import type { EditFields, Run, RunEdits, Segment, Split } from '../../src/types'
import { fmtDateFull, fmtDistance, fmtDuration, fmtMMSS, fmtPace, fmtTemp, parseMMSS } from '../../src/utils/format'
import { buttons, colors, fonts, runTypeColor, spacing } from '../../src/utils/tokens'
import { computePrimaryZone } from '../../src/utils/zones'
import { Chart, HrRangeBarsChart, PaceBarsChart } from '../../src/components/Chart'
import type { PaceBar, PaceKind } from '../../src/components/Chart'
import { SplitsTable, tableStyles as st } from '../../src/components/SplitsTable'
import { SegmentsTable } from '../../src/components/SegmentsTable'
import { useEffectiveSubTypes } from '../../src/subtypes/useSubTypes'
import { key, label, targetVsActual } from '../../src/subtypes/subtypes'
import { shownPace, shownStep } from '../../src/utils/step'
import { distIn, parseDist, splitsIn, type DistUnit } from '../../src/utils/units'
import { runInsights } from '../../src/runinsights/index'
import { useAchievements } from '../../src/achievements/useAchievements'
import { runBadgeText } from '../../src/achievements/words'
import { Badge, placeColor } from '../../src/components/Badge'

const SOURCE_LABEL: Record<string, string> = {
  apple_health: 'Apple Health',
  strava: 'Strava',
  garmin: 'Garmin',
}

// map segment type → pace-bar visual kind
function segKind(t: Segment['type']): PaceKind {
  if (t === 'rest') return 'rest'
  if (t === 'warmup' || t === 'cooldown') return 'ends'
  return 'work'
}

// pace range in sec per `u` (km or mi)
function getPaceRange(splits: Split[], u: DistUnit): { fastest: number; slowest: number } | null {
  if (splits.length === 0) return null
  let prevKm = 0
  const paces: number[] = []
  for (const s of splits) {
    const segKm = s.km - prevKm
    prevKm = s.km
    if (segKm > 0) paces.push(s.timeSec / segKm / distIn(1, u))
  }
  if (paces.length === 0) return null
  return { fastest: Math.min(...paces), slowest: Math.max(...paces) }
}

// ─── Hero ────────────────────────────────────────────────────────────────────

const ICONS = {
  distance:  require('../../assets/distance.png'),
  time:      require('../../assets/time.png'),
  pace:      require('../../assets/pace.png'),
  hr:        require('../../assets/heart-rate.png'),
  elevation: require('../../assets/elevation.png'),
  calories:  require('../../assets/calories.png'),
  weather:   require('../../assets/weather.png'),
}

// lavender card: big distance + the three headline stats (Dashboard week-card style)
function Hero({ run, unit }: { run: Run; unit: DistUnit }) {
  const [num, unitLabel] = fmtDistance(run.distanceKm, unit).split(' ')
  const stats = [
    { icon: ICONS.time, label: 'Time',     value: fmtMMSS(run.timeSec) },
    { icon: ICONS.pace, label: 'Avg pace', value: fmtPace(run.timeSec / run.distanceKm, unit) },
    { icon: ICONS.hr,   label: 'Avg HR',   value: run.avgHr != null ? `${run.avgHr} bpm` : '—' },
  ]
  return (
    <View style={hero.card}>
      <View style={hero.labelRow}>
        <Image source={ICONS.distance} style={hero.icon} />
        <Text style={hero.label}>DISTANCE</Text>
      </View>
      <View style={hero.bigRow}>
        <Text style={hero.big}>{num}</Text>
        <Text style={hero.unit}>{unitLabel}</Text>
      </View>
      <View style={hero.stats}>
        {stats.map(st => (
          <View key={st.label} style={hero.stat}>
            <View style={hero.labelRow}>
              <Image source={st.icon} style={hero.icon} />
              <Text style={hero.statLabel}>{st.label}</Text>
            </View>
            <Text style={hero.statValue}>{st.value}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

// ─── Stat Grid ───────────────────────────────────────────────────────────────

interface StatCardProps {
  icon: ReturnType<typeof require>
  label: string
  value: string
  sub?: string
  why?: [string, string]  // RA-43: no data → "No data" + tap hint; tap shows [title, reason]
}

function StatCard({ icon, label, value, sub, why }: StatCardProps) {
  const head = (
    <View style={s.statLabelRow}>
      <Image source={icon} style={s.statIcon} />
      <Text style={s.statLabel}>{label}</Text>
    </View>
  )
  if (why) return (
    <TouchableOpacity style={s.statCard} onPress={() => Alert.alert(...why)} accessibilityRole="button" accessibilityHint="Explains why there is no data">
      {head}
      <Text style={s.statNone}>No data</Text>
      <Text style={s.statHint}>Tap to see why ›</Text>
    </TouchableOpacity>
  )
  return (
    <View style={s.statCard}>
      {head}
      <Text style={s.statValue}>{value}</Text>
      {sub ? <Text style={s.statSub}>{sub}</Text> : null}
    </View>
  )
}

// RA-43: why a run has no cadence / stride (shown when the card is tapped)
const HEALTH_ACCESS = 'iPhone Settings → Health → Data Access & Devices → Soleprint'
const NO_CADENCE: [string, string] = ['No cadence data',
  'Cadence comes from the steps recorded during the run. It is missing when the app that recorded the run did not save steps ' +
  `to Apple Health, or when Soleprint is not allowed to read Steps (${HEALTH_ACCESS}).`]
const NO_STRIDE: [string, string] = ['No stride data',
  'Stride length is measured by Apple Watch Series 6 or newer (or SE 2nd generation) with watchOS 9 or later, only on runs ' +
  `recorded with the Watch. It is also missing when Soleprint is not allowed to read Running Stride Length (${HEALTH_ACCESS}).`]

function StatGrid({ run, unit }: { run: Run; unit: DistUnit }) {
  const { temp } = useUnits()
  const paceRange = getPaceRange(splitsIn(run, unit), unit)
  const zone = computePrimaryZone(run.hrHist, useSourceStarts())
  const cards: StatCardProps[] = [
    {
      icon: ICONS.pace, label: 'PACE RANGE',
      value: paceRange ? `${fmtMMSS(paceRange.fastest)}–${fmtMMSS(paceRange.slowest)}` : '—',
      sub: `min/${unit}`,
    },
    {
      icon: ICONS.hr, label: 'HR RANGE',
      value: run.minHr != null && run.maxHr != null ? `${run.minHr}–${run.maxHr}` : '—',
      sub: 'bpm',
    },
    { icon: ICONS.elevation, label: 'ELEVATION', value: run.elevGain != null ? `${run.elevGain} m` : '—' },
    { icon: ICONS.calories,  label: 'CALORIES',  value: run.calories != null ? `${run.calories} kcal` : '—' },
    {
      icon: ICONS.weather, label: 'WEATHER',
      value: run.weather != null ? fmtTemp(run.weather.tempC, temp) : '—',
      sub: run.weather != null ? `Humidity ${run.weather.humidity}%` : undefined,
    },
    {
      icon: ICONS.hr, label: 'PRIMARY ZONE',
      value: zone ? `Zone ${zone.zone}` : '—',
      sub: zone ? `${zone.name} · ${Math.round(zone.timeSec / 60)}m` : undefined,
    },
  ]
  // RA-43: no value → the card stays, says "No data" and explains why on tap
  cards.push(run.cadence != null
    ? { icon: ICONS.pace, label: 'CADENCE', value: `${Math.round(run.cadence)}`, sub: 'spm' }
    : { icon: ICONS.pace, label: 'CADENCE', value: '', why: NO_CADENCE })
  cards.push(run.strideM != null
    ? { icon: ICONS.distance, label: 'AVG STRIDE LENGTH', value: run.strideM.toFixed(2), sub: 'm' }
    : { icon: ICONS.distance, label: 'AVG STRIDE LENGTH', value: '', why: NO_STRIDE })
  return (
    <View style={s.grid}>
      {cards.map(c => <StatCard key={c.label} {...c} />)}
    </View>
  )
}

function SectionTitle({ title, link, onPress }: { title: string; link?: string; onPress?: () => void }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.sectionTitle}>{title}</Text>
      {link && (
        <TouchableOpacity style={s.linkPill} onPress={onPress} hitSlop={6}>
          <Text style={s.linkText}>{link} →</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

// ─── Charts Section ──────────────────────────────────────────────────────────

function ChartsSection({ run, typeColor, unit, onHrY }: { run: Run; typeColor: string; unit: DistUnit; onHrY: (y: number) => void }) {
  const router = useRouter()
  const { base } = useRunSource()
  const avgPace = run.timeSec / run.distanceKm

  // pace bars follow the intervals (segments) when available, else the km splits
  let pacePrevKm = 0
  const paceBars: PaceBar[] = run.segments
    ? run.segments
        .filter(seg => seg.distanceKm > 0)
        .map(seg => ({ pace: shownPace(seg), kind: segKind(seg.type), dist: shownStep(seg).km }))
    : splitsIn(run, unit).map(sp => {
        const segKm = sp.km - pacePrevKm
        pacePrevKm = sp.km
        return { pace: segKm > 0 ? sp.timeSec / segKm : avgPace, kind: 'work' as const, dist: segKm }
      })

  return (
    <>
      <View>
        <SectionTitle title="Pace" />
        <View style={ch.card}>
          <PaceBarsChart
            bars={paceBars}
            avgPace={avgPace}
            unit={unit}
          />
        </View>
      </View>
      {run.hrCurve && (  // no HR recorded → no HR section (never a fake line)
        <TouchableOpacity activeOpacity={0.7} onLayout={e => onHrY(e.nativeEvent.layout.y)} onPress={() => router.push(`${base}/${run.id}/zones`)}>
          <SectionTitle title="Heart rate" link="Zones" onPress={() => router.push(`${base}/${run.id}/zones`)} />
          <View style={ch.card}>
            <HrRangeBarsChart
              bars={run.hrCurve}
              timeSec={run.timeSec}
            />
          </View>
        </TouchableOpacity>
      )}
    </>
  )
}

// ─── Target pace (RA-42) ─────────────────────────────────────────────────────
// Only when the effective sub-type (saved ?? detected) has target paces and the run has Watch steps to compare against.

function TargetSection({ run }: { run: Run }) {
  const { eff } = useRunSource()
  const { dist } = useUnits()
  const rows = targetVsActual(eff[run.id] ?? null, run.segments, dist)
  if (rows.length === 0) return null
  return (
    <View>
      <SectionTitle title="Target pace" />
      <View style={s.targetCard}>
        <View style={s.targetRow}>
          <Text style={[s.targetCell, s.targetStep]}>Rep</Text><Text style={s.targetCell}>Target</Text><Text style={s.targetCell}>Ran</Text>
        </View>
        {rows.map(r => (
          <View key={r.n} style={s.targetRow}>
            <Text style={[s.targetCell, s.targetStep]} numberOfLines={1}>{r.name ? `${r.n} · ${r.name}` : r.n}</Text>
            <Text style={s.targetCell}>{fmtPace(r.target, dist)}</Text>
            <Text style={s.targetCell}>{fmtPace(r.actual, dist)}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

// ─── Segments Section ────────────────────────────────────────────────────────

function SegmentsSection({ run, typeColor, unit }: { run: Run; typeColor: string; unit: DistUnit }) {
  const router = useRouter()
  const { base } = useRunSource()
  if (!run.segments) return null
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={() => router.push(`${base}/${run.id}/segments`)}>
      <SectionTitle title="Structure" link="See all" onPress={() => router.push(`${base}/${run.id}/segments`)} />
      <SegmentsTable run={run} typeColor={typeColor} unit={unit} limit={5} />
    </TouchableOpacity>
  )
}

// ─── Kudos (RA-48) ───────────────────────────────────────────────────────────

// Asked each time the run opens; offline or none → no line.
function KudosLine({ id }: { id: string }) {
  const [people, setPeople] = useState<Person[]>([])
  useEffect(() => {
    let alive = true
    setPeople([])
    runKudos(id).then(res => { if (alive && res) setPeople(res.data) })
    return () => { alive = false }
  }, [id])
  return people.length ? <Text style={s.kudos}>Kudos from {names(people)}</Text> : null
}

// ─── Edit Modal ──────────────────────────────────────────────────────────────

// blank → null, otherwise a non-negative integer (NaN signals invalid)
function optInt(str: string): number | null {
  if (str.trim() === '') return null
  return /^\d+$/.test(str.trim()) ? Number(str) : NaN
}

// Run field → the modal's text field it comes from
const FORM_KEY = {
  name: 'name', distanceKm: 'distance', timeSec: 'time',
  avgHr: 'avgHr', minHr: 'minHr', maxHr: 'maxHr', elevGain: 'elevGain',
} as const satisfies Record<EditFields, string>

function EditRunModal({ run, onClose, onSave }: {
  run: Run
  onClose: () => void
  onSave: (patch: RunEdits) => void
}) {
  const { dist } = useUnits()   // the Distance field is typed in the user's unit, saved as km
  const prefill = {
    name:     run.name,
    distance: String(+distIn(run.distanceKm, dist).toFixed(2)),
    time:     fmtMMSS(run.timeSec),
    avgHr:    run.avgHr?.toString() ?? '',
    minHr:    run.minHr?.toString() ?? '',
    maxHr:    run.maxHr?.toString() ?? '',
    elevGain: run.elevGain?.toString() ?? '',
  }
  const [start] = useState(prefill)  // what the user saw when the modal opened
  const [f, setF] = useState(prefill)
  const set = (k: keyof typeof f) => (v: string) => setF(prev => ({ ...prev, [k]: v }))

  const distanceKm = parseDist(f.distance, dist) ?? NaN
  const timeSec = parseMMSS(f.time)
  const ints = { avgHr: optInt(f.avgHr), minHr: optInt(f.minHr), maxHr: optInt(f.maxHr), elevGain: optInt(f.elevGain) }

  const error =
    f.name.trim() === '' ? 'Name is required'
    : !(distanceKm > 0) ? 'Distance must be a positive number'
    : !timeSec ? 'Time must be m:ss or h:mm:ss'
    : Object.values(ints).some(Number.isNaN) ? 'HR and elevation must be whole numbers'
    : null

  const field = (label: string, k: keyof typeof f, props: Partial<ComponentProps<typeof TextInput>> = {}) => (
    <View style={ed.field}>
      <Text style={ed.label}>{label}</Text>
      <TextInput
        style={ed.input}
        value={f[k]}
        onChangeText={set(k)}
        placeholderTextColor={colors.textGhost}
        {...props}
      />
    </View>
  )

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={ed.sheet} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={ed.bar}>
          <TouchableOpacity onPress={onClose}><Text style={ed.cancel}>Cancel</Text></TouchableOpacity>
          <Text style={ed.title}>Edit Run</Text>
          <TouchableOpacity
            disabled={!!error}
            onPress={() => {
              // send only fields the user touched: the text round-trip (rounded time, trimmed name)
              // must not turn untouched HealthKit values into edits
              const all: RunEdits = { name: f.name.trim(), distanceKm, timeSec: timeSec!, ...ints }
              onSave(Object.fromEntries(Object.entries(all)
                .filter(([k]) => f[FORM_KEY[k as EditFields]] !== start[FORM_KEY[k as EditFields]])) as RunEdits)
            }}
          >
            <View style={[buttons.primary, !!error && { opacity: 0.4 }]}><Text style={buttons.primaryText}>Save</Text></View>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={ed.body} keyboardShouldPersistTaps="handled">
          {field('Name', 'name')}
          <View style={ed.row}>
            {field(`Distance (${dist})`, 'distance', { keyboardType: 'decimal-pad' })}
            {field('Time', 'time', { keyboardType: 'numbers-and-punctuation', placeholder: 'h:mm:ss' })}
          </View>
          <Text style={ed.pace}>
            Avg pace: {distanceKm > 0 && timeSec ? fmtPace(timeSec! / distanceKm, dist) : '—'}
          </Text>
          <View style={ed.row}>
            {field('Avg HR', 'avgHr', { keyboardType: 'number-pad', placeholder: '—' })}
            {field('Min HR', 'minHr', { keyboardType: 'number-pad', placeholder: '—' })}
            {field('Max HR', 'maxHr', { keyboardType: 'number-pad', placeholder: '—' })}
          </View>
          {field('Elevation gain (m)', 'elevGain', { keyboardType: 'number-pad', placeholder: '—' })}
          {error && <Text style={ed.error}>{error}</Text>}
          <Text style={ed.note}>Splits and charts keep the original recorded data.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

// ─── Compare Sheet ───────────────────────────────────────────────────────────

function CompareSheet({ run, visible, onClose }: { run: Run; visible: boolean; onClose: () => void }) {
  const router = useRouter()
  const typeMap = useTypeMap()
  const runs = useRunStore(s => s.runs)
  const eff = useEffectiveSubTypes()
  const { dist } = useUnits()
  const typeName = run.typeId ? (typeMap[run.typeId]?.name ?? 'Unclassified') : 'unclassified'
  const k = key(eff[run.id] ?? null)
  const sameType = runs
    .filter(r => r.id !== run.id && r.typeId === run.typeId)
    .sort((x, y) => y.date.localeCompare(x.date))
  // RA-42: same sub-type first, then the rest of the type
  const same = (r: Run) => k !== null && key(eff[r.id] ?? null) === k
  const others = [...sameType.filter(same), ...sameType.filter(r => !same(r))]

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={cs.sheet}>
        <View style={cs.header}>
          <Text style={cs.title}>Compare with…</Text>
          <TouchableOpacity onPress={onClose} hitSlop={8}>
            <Text style={cs.close}>✕</Text>
          </TouchableOpacity>
        </View>
        <FlatList
          data={others}
          keyExtractor={r => r.id}
          contentContainerStyle={cs.list}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          renderItem={({ item }) => (
            <RunCard
              run={item}
              unit={dist}
              onPress={() => {
                onClose()
                router.push({ pathname: '/compare/result', params: { a: run.id, b: item.id } })
              }}
            />
          )}
          ListEmptyComponent={<Text style={cs.empty}>No other {typeName} runs</Text>}
        />
        <TouchableOpacity
          style={cs.allRow}
          activeOpacity={0.7}
          onPress={() => {
            onClose()
            router.navigate({ pathname: '/runs', params: { select: run.id } })
          }}
        >
          <Text style={cs.allText}>Choose from all runs</Text>
          <Text style={cs.allChevron}>›</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  )
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function RunDetail() {
  const { id, to } = useLocalSearchParams<{ id: string; to?: string }>()  // to: 'achievements' = scroll there (RA-37)
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [editing, setEditing] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const { runs, typeMap, shoes, eff, readOnly, base } = useRunSource()  // RA-49: a trainee's run is read-only
  const run = runs.find(r => r.id === id)
  const editRun = useRunStore(s => s.editRun)
  const setType = useRunStore(s => s.setType)
  const setShoe = useRunStore(s => s.setShoe)
  const units = useUnits()
  const facts = useMemo(() => (run ? runInsights(run, runs, typeMap, units.dist, units.temp) : []), [run, runs, typeMap, units.dist, units.temp])
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const hrY = useRef(0)
  const achievements = useAchievements()
  const won = readOnly ? [] : achievements.byRun[id] ?? []  // RA-37: the user's own badges only
  const jumped = useRef(false)

  if (!run) {
    return (
      <SafeAreaView style={s.safe} edges={['top']}>
        <Text style={s.notFound}>Run not found</Text>
      </SafeAreaView>
    )
  }

  const type = run.typeId ? typeMap[run.typeId] : null
  const typeColor = type ? runTypeColor(type.hue) : colors.textGhost
  const shoe = shoes.find(x => x.id === run.shoeId)

  // RA-8: pick a shoe; then offer it as this type's default (not if it already is, or the run has no type)
  const chooseShoe = () => {
    const list = activeShoes(useShoeStore.getState().shoes)
    pick('Shoe', ['No shoe', ...list.map(x => (x.id === run.shoeId ? `✓ ${displayName(x)}` : displayName(x)))], i => {
      const picked = i === 0 ? null : list[i - 1]
      if ((picked?.id ?? null) === (run.shoeId ?? null)) return
      setShoe([run.id], picked?.id ?? null)
      // new shoe on this run → ask again which run types should default to it (this run's type pre-ticked)
      if (picked) router.push({ pathname: '/shoes/defaults', params: { id: picked.id, ...(run.typeId ? { type: run.typeId } : {}) } })
    })
  }

  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      {/* disable swipe-back so scrubbing the HR chart doesn't pop the screen;
          the ‹ Back button remains the way out */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ScrollView ref={scroll} contentContainerStyle={s.content}>
        {/* header */}
        <View style={s.header}>
          <View style={s.kickerRow}>
            {/* RA-39: tap to set/change the type (never renames the run) */}
            <TouchableOpacity
              style={[s.typePill, { backgroundColor: typeColor + '40' }]}
              activeOpacity={0.7}
              disabled={readOnly}
              onPress={() => pickRunType('Run type', run.needsType ? undefined : run.typeId, typeId => setType([run.id], typeId))}
            >
              <View style={[s.typeDot, { backgroundColor: typeColor }]} />
              <Text style={[s.typePillText, { color: typeColor }]}>{type?.name ?? 'Unclassified'}{readOnly ? '' : ' ▾'}</Text>
            </TouchableOpacity>
            {/* RA-42: saved or detected sub-type; tap to confirm / edit */}
            {run.typeId && (!readOnly || label(eff[run.id] ?? null, units.dist)) && (
              <TouchableOpacity style={s.subPill} activeOpacity={0.7} disabled={readOnly} onPress={() => router.push(`/run/${run.id}/sub-type`)}>
                <Text style={s.subPillText} numberOfLines={1}>{label(eff[run.id] ?? null, units.dist) ?? 'Add sub-type'}{readOnly ? '' : ' ▾'}</Text>
              </TouchableOpacity>
            )}
            <Text style={s.kicker}>{fmtDateFull(run.date).toUpperCase()}</Text>
          </View>
          {(!readOnly || shoe) && (
            <TouchableOpacity style={s.shoePill} activeOpacity={0.7} disabled={readOnly} onPress={chooseShoe}>
              <Text style={s.shoePillText}>Shoe: {shoe ? displayName(shoe) : 'none'}{readOnly ? '' : ' ▾'}</Text>
            </TouchableOpacity>
          )}
          <Text style={s.title}>{run.name}</Text>
          <Text style={s.source}>Synced from {SOURCE_LABEL[run.source] ?? run.source}</Text>
          {!readOnly && <KudosLine id={run.id} />}
        </View>

        {/* summary */}
        <View style={s.summary}>
          <Hero run={run} unit={units.dist} />
          <StatGrid run={run} unit={units.dist} />
          {facts.map((f, i) => (
            <TouchableOpacity
              key={f.key}
              style={i === 0 ? [s.lime, s.factRow] : [s.factPlain, s.factRow]}
              activeOpacity={0.7}
              onPress={() =>
                f.link.to === 'run' ? router.push(`${base}/${f.link.id}`)
                : f.link.to === 'hrChart' ? scroll.current?.scrollTo({ y: hrY.current - 12, animated: true })
                : router.push(`${base}/${run.id}/${f.link.to}`)}
            >
              <Text style={i === 0 ? s.limeText : s.factText}>{f.text}</Text>
              <Text style={[i === 0 ? s.limeText : s.factText, { flexShrink: 0 }]}>›</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* RA-37: the podium places this run holds now + the badges it earned */}
        {won.length > 0 && (
          <View
            onLayout={e => {
              if (to !== 'achievements' || jumped.current) return
              jumped.current = true
              scroll.current?.scrollTo({ y: e.nativeEvent.layout.y - 64, animated: true })  // 64: clear of the floating buttons
            }}
          >
            <SectionTitle title="Achievements" />
            <View style={s.wonCard}>
              {won.map((w, i) => (
                <TouchableOpacity key={w.badge.key} style={[s.wonRow, i > 0 && s.wonLine]} activeOpacity={0.7}
                  onPress={() => router.push(`/achievements/${w.badge.key}`)}>
                  <Badge badge={w.badge} size={44} color={w.place ? placeColor(w.place) : undefined} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={s.wonName}>{w.badge.name}</Text>
                    <Text style={s.wonText}>{runBadgeText(w, units.dist)}</Text>
                  </View>
                  <Text style={s.wonName}>›</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* splits — tap to open the full splits screen */}
        <TouchableOpacity activeOpacity={0.7} onPress={() => router.push(`${base}/${run.id}/splits`)}>
          <SectionTitle title="Splits" link="See all" onPress={() => router.push(`${base}/${run.id}/splits`)} />
          <SplitsTable run={run} unit={units.dist} limit={5} />
        </TouchableOpacity>

        {/* segments */}
        <TargetSection run={run} />
        {run.segments && <SegmentsSection run={run} typeColor={typeColor} unit={units.dist} />}

        {/* charts */}
        <ChartsSection run={run} typeColor={typeColor} unit={units.dist} onHrY={y => { hrY.current = y }} />
        <View>
          <SectionTitle title="Map" />
          <MapPlaceholder />
        </View>
      </ScrollView>

      {/* floating back button — pinned top-left, always visible */}
      <TouchableOpacity onPress={() => router.back()} style={[s.backFab, { top: insets.top + 12 }]} activeOpacity={0.7}>
        <Text style={s.backFabIcon}>‹</Text>
      </TouchableOpacity>

      {/* top-right floating actions: compare with another run, edit bad HealthKit readings (own runs only) */}
      {!readOnly && <View style={[s.fabRow, { top: insets.top + 12 }]}>
        <TouchableOpacity onPress={() => setSheetOpen(true)} style={[s.backFab, s.fabInRow]} activeOpacity={0.7}>
          <Image source={require('../../assets/compare.png')} style={s.compareFabIcon} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setEditing(true)} style={[s.backFab, s.fabInRow, s.editFab]} activeOpacity={0.7}>
          <Text style={s.editFabText}>Edit</Text>
        </TouchableOpacity>
      </View>}

      {!readOnly && <CompareSheet run={run} visible={sheetOpen} onClose={() => setSheetOpen(false)} />}

      {editing && (
        <EditRunModal
          run={run}
          onClose={() => setEditing(false)}
          onSave={patch => {
            editRun(run.id, patch)
            setEditing(false)
          }}
        />
      )}
    </SafeAreaView>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: colors.bgApp },
  content: { paddingHorizontal: 24, paddingTop: 72, paddingBottom: 32, gap: 26 },

  // floating buttons: rounded squares like the All runs compare button
  backFab: {
    position: 'absolute',
    left: 24,
    width: 46,
    height: 44,
    borderRadius: 15,
    backgroundColor: colors.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  backFabIcon: {
    fontFamily: fonts.body,
    fontSize: 28,
    lineHeight: 30,
    color: colors.textPrimary,
    marginTop: -3,
    marginLeft: -2,
  },
  fabRow:         { position: 'absolute', right: 24, flexDirection: 'row', gap: 10, zIndex: 10 },
  fabInRow:       { position: 'relative', left: undefined },
  compareFabIcon: { width: 20, height: 20, tintColor: colors.textPrimary },

  editFab:     { width: undefined, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.lime },
  editFabText: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.lime },

  header:    { gap: 6 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  subPill:      { maxWidth: '70%', flexShrink: 1, height: 28, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 14, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.bgSurface },
  subPillText:  { fontFamily: fonts.mono, fontSize: 11, color: colors.textPrimary },
  targetCard:   { backgroundColor: colors.bgSurface, borderRadius: 18, padding: 14, gap: 6 },
  targetRow:    { flexDirection: 'row', justifyContent: 'space-between' },
  targetCell:   { flex: 1, fontFamily: fonts.mono, fontSize: 12, color: colors.textSecondary },
  targetStep:   { flex: 1.4 },  // "12 · 3′20″" needs more room than a pace
  typePill:     { flexDirection: 'row', alignItems: 'center', gap: 7, height: 28, paddingHorizontal: 11, borderRadius: 14 },
  typePillText: { fontFamily: fonts.body, fontSize: 11, fontWeight: '600' },
  shoePill:     { alignSelf: 'flex-start', marginTop: 8, backgroundColor: colors.bgElevated, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  shoePillText: { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },
  typeDot:   { width: 8, height: 8, borderRadius: 4 },
  kicker:    { fontFamily: fonts.body, fontSize: 10, fontWeight: '600', color: colors.textSecondary, letterSpacing: 0.3 },
  title:     { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },
  kudos:     { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  source:    { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },

  summary: { gap: 10 },
  grid:    { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.bgSurface, borderRadius: 18, padding: 14, gap: 6 },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statIcon:  { width: 13, height: 13, tintColor: colors.textPrimary },
  statLabel: { fontFamily: fonts.body, fontSize: 10, fontWeight: '600', color: colors.textSecondary, letterSpacing: 0.3 },
  statValue: { fontFamily: fonts.mono, fontSize: 18, fontWeight: '600', color: colors.textPrimary },
  statSub:   { fontFamily: fonts.body, fontSize: 10, color: colors.textMuted, marginTop: -2 },
  statNone:  { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.textMuted },
  statHint:  { fontFamily: fonts.body, fontSize: 10, color: colors.textGhost, marginTop: -2 },

  lime:     { backgroundColor: colors.highlight, borderRadius: 17, paddingVertical: 15, paddingHorizontal: 17 },
  limeText: { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.ink },
  factRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  wonCard:   { backgroundColor: colors.bgSurface, borderRadius: 18, paddingHorizontal: 14 },
  wonRow:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  wonLine:   { borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  wonName:   { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  wonText:   { fontFamily: fonts.body, fontSize: 12, color: colors.textDim },
  factPlain: { backgroundColor: colors.bgSurface, borderRadius: 17, paddingVertical: 15, paddingHorizontal: 17 },
  factText:  { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },

  sectionRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontFamily: fonts.body, fontSize: 19, fontWeight: '600', color: colors.textPrimary },
  linkPill:     buttons.outline,
  linkText:     buttons.outlineText,

  notFound: { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
})

// lavender hero, ink on lavender (Dashboard week-card language)
const hero = StyleSheet.create({
  card:      { backgroundColor: colors.highlight, borderRadius: 26, padding: 22 },
  labelRow:  { flexDirection: 'row', alignItems: 'center', gap: 6 },
  icon:      { width: 13, height: 13, tintColor: colors.ink },
  label:     { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.ink, letterSpacing: 0.3 },
  bigRow:    { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 },
  big:       { fontFamily: fonts.mono, fontSize: 56, fontWeight: '600', color: colors.ink },
  unit:      { fontFamily: fonts.body, fontSize: 16, fontWeight: '600', color: colors.ink },
  stats:     { flexDirection: 'row', marginTop: 14, gap: 8 },
  stat:      { flex: 1, gap: 4 },
  statLabel: { fontFamily: fonts.body, fontSize: 10, fontWeight: '500', color: colors.ink, opacity: 0.8 },
  statValue: { fontFamily: fonts.mono, fontSize: 16, fontWeight: '600', color: colors.ink },
})

const ch = StyleSheet.create({
  card: { backgroundColor: colors.bgSurface, borderRadius: 18, overflow: 'hidden' },
})

const ed = StyleSheet.create({
  sheet:  { flex: 1, backgroundColor: colors.bgApp },
  bar:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.screenH, borderBottomWidth: 1, borderColor: colors.borderDefault },
  title:  { fontFamily: fonts.body, fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  cancel: { fontFamily: fonts.body, fontSize: 15, color: colors.textMuted },
  body:   { padding: spacing.screenH, gap: 14 },
  row:    { flexDirection: 'row', gap: 10 },
  field:  { flex: 1, gap: 6 },
  label:  { fontFamily: fonts.body, fontSize: 12, color: colors.textDim },
  input:  {
    backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderFocus, borderRadius: 10,
    paddingVertical: 12, paddingHorizontal: 14, color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 15,
  },
  pace:   { fontFamily: fonts.mono, fontSize: 13, color: colors.textSecondary },
  error:  { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
  note:   { fontFamily: fonts.body, fontSize: 12, color: colors.textFaint },
})

const cs = StyleSheet.create({
  sheet:  { flex: 1, backgroundColor: colors.bgApp },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH,
    paddingVertical: 16,
  },
  title: { fontFamily: fonts.body, fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  close: { fontFamily: fonts.body, fontSize: 18, color: colors.textSecondary },
  list:  { paddingHorizontal: spacing.screenH, paddingBottom: 16 },
  empty: { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  allRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: spacing.screenH,
    marginBottom: 32,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.lime,
    borderRadius: 18,
  },
  allText:    { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.lime },
  allChevron: { fontFamily: fonts.body, fontSize: 18, color: colors.lime },
})
