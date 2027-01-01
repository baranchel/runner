import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react'
import { ActionSheetIOS, ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { runComments } from '../../src/api/comments'
import { runKudos } from '../../src/api/friends'
import { Icon, type IconName } from '../../src/components/Icon'
import { MapCard } from '../../src/components/MapCard'
import { FeelCard } from '../../src/components/FeelCard'
import { Treadmill } from '../../src/components/Treadmill'
import { usePlace } from '../../src/routes/usePlace'
import { TraineeKudos } from '../../src/components/TraineeKudos'
import { RunCard } from '../../src/components/RunCard'
import { names, type Person } from '../../src/friends/friends'
import { pick, pickRunType } from '../../src/components/RunPickerList'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { useMine } from '../../src/store/useRaceStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useUnits } from '../../src/store/useProfileStore'
import { useTypeMap } from '../../src/store/useRunTypeStore'
import { useRunSource, useSourceRoute, useSourceStarts } from '../../src/run/RunSource'
import { canShare } from '../../src/share/share'
import { displayName } from '../../src/shoes/shoes'
import { activeShoes, useShoeStore } from '../../src/store/useShoeStore'
import type { EditFields, Run, RunEdits, Segment, Split } from '../../src/types'
import { fmtDateFull, fmtDistance, fmtMMSS, fmtPace, fmtTemp, parseMMSS } from '../../src/utils/format'
import { buttons, font, palette, runTypeColor, shape } from '../../src/utils/tokens'
import { computePrimaryZone } from '../../src/utils/zones'
import { HrRangeBarsChart, PaceBarsChart } from '../../src/components/Chart'
import type { PaceBar, PaceKind } from '../../src/components/Chart'
import { RunTiles } from '../../src/components/RunTiles'
import { Segmented } from '../../src/components/Segmented'
import { SplitBars } from '../../src/components/SplitBars'
import { SplitsTable } from '../../src/components/SplitsTable'
import { askLabel, SegmentsTable } from '../../src/components/SegmentsTable'
import { useEffectiveSubTypes } from '../../src/subtypes/useSubTypes'
import { key, targetVsActual, workoutKey, workoutRows } from '../../src/subtypes/subtypes'
import { shownPace, shownStep } from '../../src/utils/step'
import { distIn, parseDist, splitsIn, type DistUnit } from '../../src/utils/units'
import { useRemembered } from '../../src/utils/useRemembered'
import { setLabel, undoMerge } from '../../src/merge/actions'
import { runInsights } from '../../src/runinsights/index'
import { useAchievements } from '../../src/achievements/useAchievements'
import { runBadgeText } from '../../src/achievements/words'
import { Badge, placeColor } from '../../src/components/Badge'
import { Chevron, Facts, Group, Row, Section, type Fact } from '../../src/components/ui'
import { RunHeader } from '../../src/components/RunHeader'
import { pickPhoto } from '../../src/components/pickPhoto'
import { saveRunPhoto } from '../../src/api/photos'
import { useAuthStore } from '../../src/store/useAuthStore'
import { setLocalRunPhoto } from '../../src/db/queries'
import { syncNow } from '../../src/db/sync'
import { hasLiveMap } from '../../src/routes/picture'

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

// white card: big distance + the three headline stats
function Hero({ run, unit }: { run: Run; unit: DistUnit }) {
  const [num, unitLabel] = fmtDistance(run.distanceKm, unit).split(' ')
  const stats: { icon: IconName; label: string; value: string }[] = [
    { icon: 'stopwatch',   label: 'Time',     value: fmtMMSS(run.timeSec) },
    { icon: 'speedometer', label: 'Avg pace', value: fmtPace(run.timeSec / run.distanceKm, unit) },
    { icon: 'heart',       label: 'Avg HR',   value: run.avgHr != null ? `${run.avgHr} bpm` : '—' },
  ]
  return (
    <View style={s.card}>
      <View style={s.labelRow}>
        <Icon name="ruler" size={14} color={palette.inkSecondary} />
        <Text style={font.caption}>Distance</Text>
      </View>
      <View style={hero.bigRow}>
        <Text style={font.hero}>{num}</Text>
        <Text style={font.support}>{unitLabel}</Text>
      </View>
      {/* three columns of 98 pt on a 375 pt phone: "12:34/mi" and "01:02:45" are about 80 pt at 20 pt */}
      <View style={hero.stats}>
        {stats.map(st => (
          <View key={st.label} style={hero.stat}>
            <View style={s.labelRow}>
              <Icon name={st.icon} size={14} color={palette.inkSecondary} />
              <Text style={font.caption} numberOfLines={1}>{st.label}</Text>
            </View>
            <Text style={font.stat} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{st.value}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

// ─── Map ─────────────────────────────────────────────────────────────────────
// Own run or a trainee's. No GPS, or nothing shared → no card.

function RunMapCard({ run, color }: { run: Run; color: string }) {
  const router = useRouter()
  const { readOnly, base, maps } = useRunSource()
  const { route, picture } = useSourceRoute(run.id)
  const place = usePlace(run.id, readOnly ? null : route)  // looking a place up sends points to Apple: own runs only
  if (!route) return maps && run.indoor ? <Treadmill height={100} radius={14} card /> : null
  return <MapCard picture={picture} route={route} color={color} place={place} onPress={() => router.push(`${base}/${run.id}/map`)} />
}

// ─── Details ─────────────────────────────────────────────────────────────────

// RA-43: why a run has no cadence / stride (shown when the card is tapped)
const HEALTH_ACCESS = 'iPhone Settings → Health → Data Access & Devices → Soleprint'
const NO_CADENCE: [string, string] = ['No cadence data',
  'Cadence comes from the steps recorded during the run. It is missing when the app that recorded the run did not save steps ' +
  `to Apple Health, or when Soleprint is not allowed to read Steps (${HEALTH_ACCESS}).`]
const NO_STRIDE: [string, string] = ['No stride data',
  'Stride length is measured by Apple Watch Series 6 or newer (or SE 2nd generation) with watchOS 9 or later, only on runs ' +
  `recorded with the Watch. It is also missing when Soleprint is not allowed to read Running Stride Length (${HEALTH_ACCESS}).`]

/** One card in three groups (Bar, 2027-01-01). What a run doesn't have is left out; cadence and stride say why on a tap. */
function Details({ run, unit }: { run: Run; unit: DistUnit }) {
  const { temp } = useUnits()
  const range = getPaceRange(splitsIn(run, unit), unit)
  const zone = computePrimaryZone(run.hrHist, useSourceStarts())
  const some = (x: Fact | false): x is NonNullable<Fact> => !!x
  const groups = [
    ['Pace and heart', [
      range && ['Pace range', `${fmtMMSS(range.fastest)}–${fmtMMSS(range.slowest)}`],
      run.minHr != null && run.maxHr != null && ['HR range', `${run.minHr}–${run.maxHr}`],
      !!zone && ['Main zone', `Zone ${zone.zone}`, <Text key="z" style={font.caption} numberOfLines={1}>{fmtMMSS(zone.timeSec)}</Text>],
    ]],
    ['Conditions', [
      run.elevGain != null && ['Elevation', `${run.elevGain} m`],
      run.weather != null && ['Weather', fmtTemp(run.weather.tempC, temp)],
      run.weather != null && ['Humidity', `${run.weather.humidity}%`],
    ]],
    ['Body', [
      run.calories != null && ['Calories', `${run.calories} kcal`],
      run.cadence != null && ['Cadence', `${Math.round(run.cadence)} spm`],
      run.strideM != null && ['Stride', `${run.strideM.toFixed(2)} m`],
    ]],
  ] as [string, (Fact | false)[]][]
  const shown = groups.map(([title, list]) => [title, list.filter(some)] as const).filter(([, list]) => list.length > 0)
  const none = [run.cadence == null && NO_CADENCE, run.strideM == null && NO_STRIDE].filter(x => x !== false)
  const why = () => Alert.alert(none.length === 2 ? 'No cadence or stride data' : none[0][0], none.map(x => x[1]).join('\n\n'))
  return (
    <View style={s.details}>
      {shown.map(([title, list], i) => (
        <View key={title} style={[s.group, i > 0 && s.groupLine]}>
          <Text style={font.bodyStrong} accessibilityRole="header">{title}</Text>
          <Facts list={[...list, null, null].slice(0, 3)} />
        </View>
      ))}
      {none.length > 0 && (
        <TouchableOpacity style={[s.none, shown.length > 0 && s.groupLine]} activeOpacity={0.6} onPress={why} accessibilityRole="button">
          <Text style={[font.caption, { flex: 1 }]}>{none.length === 2 ? 'No cadence or stride data' : none[0][0]}</Text>
          <Text style={font.link}>Why?</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

// ─── Charts Section ──────────────────────────────────────────────────────────

const CHARTS = [{ key: 'structure', label: 'Structure' }, { key: 'splits', label: 'Splits' }] as const

function ChartsSection({ run, typeColor, unit, onHrY }: { run: Run; typeColor: string; unit: DistUnit; onHrY: (y: number) => void }) {
  const router = useRouter()
  const { base } = useRunSource()
  const avgPace = run.timeSec / run.distanceKm
  const [chart, setChart] = useRemembered('pace', 'structure', ['structure', 'splits'] as const)

  // the steps of a workout as upright bars; a run without steps has only the splits
  const steps: PaceBar[] = (run.segments ?? []).filter(seg => seg.distanceKm > 0).map(seg => ({ pace: shownPace(seg), kind: segKind(seg.type), dist: shownStep(seg).km }))
  const hasSteps = steps.length > 1, hasSplits = splitsIn(run, unit).length > 0
  const splits = hasSplits && (!hasSteps || chart === 'splits')

  return (
    <>
      {(hasSteps || hasSplits) && (
        <View style={s.block}>
          <Section title="Pace" />
          <View style={s.chartCard}>
            {hasSteps && hasSplits && <View style={s.chartPick}><Segmented options={CHARTS} value={chart} onChange={setChart} /></View>}
            {splits ? <View style={s.splitBars}><SplitBars key={run.id} run={run} unit={unit} /></View> : <PaceBarsChart bars={steps} avgPace={avgPace} unit={unit} />}
          </View>
        </View>
      )}
      {run.hrCurve && (  // no HR recorded → no HR section (never a fake line)
        <TouchableOpacity style={s.block} activeOpacity={0.7} onLayout={e => onHrY(e.nativeEvent.layout.y)} onPress={() => router.push(`${base}/${run.id}/zones`)}>
          <Section title="Heart rate" link="Zones" onLink={() => router.push(`${base}/${run.id}/zones`)} />
          <View style={s.chartCard}>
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
// Only when the run's Apple Watch plan has target paces.

function TargetSection({ run }: { run: Run }) {
  const { dist } = useUnits()
  const rows = targetVsActual(run.segments, dist)
  if (rows.length === 0) return null
  return (
    <View style={s.block}>
      <Section title="Target pace" />
      <View style={s.targetCard}>
        <View style={s.targetRow}>
          <Text style={[s.targetHead, s.targetStep]}>Rep</Text><Text style={s.targetHead}>Target</Text><Text style={s.targetHead}>Ran</Text>
        </View>
        {/* 311 pt inside the card: the step takes 1.4 of 3.4 (128 pt), a pace 91 pt for "12:34/mi" (61 pt) */}
        {rows.map(r => (
          <View key={r.n} style={s.targetRow}>
            <Text style={[s.targetCell, s.targetStep]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{r.name ? `${r.n} · ${r.name}` : r.n}</Text>
            <Text style={s.targetCell} numberOfLines={1}>{fmtPace(r.target, dist)}</Text>
            <Text style={s.targetCell} numberOfLines={1}>{fmtPace(r.actual, dist)}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

// ─── Segments Section ────────────────────────────────────────────────────────

function SegmentsSection({ run, typeColor, unit }: { run: Run; typeColor: string; unit: DistUnit }) {
  const router = useRouter()
  const { base, readOnly } = useRunSource()
  if (!run.segments) return null
  return (
    <TouchableOpacity style={s.block} activeOpacity={0.7} accessible={readOnly || !run.segments.some(x => x.part)}   // else VoiceOver can't reach the labels
      onPress={() => router.push(`${base}/${run.id}/segments`)}>
      <Section title="Structure" link="See all" onLink={() => router.push(`${base}/${run.id}/segments`)} />
      <SegmentsTable run={run} typeColor={typeColor} unit={unit} limit={5} onLabel={readOnly ? undefined : seg => askLabel(seg, t => setLabel(run.id, seg.part!, t))} />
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

// RA-52: asked again each time the run shows, so it is right after answering. Offline or none → no row.
function CommentsRow({ id }: { id: string }) {
  const router = useRouter()
  const [n, setN] = useState(0)
  useFocusEffect(useCallback(() => {
    let alive = true
    runComments(null, id).then(res => { if (alive && res) setN(res.data?.comments.length ?? 0) })
    return () => { alive = false }
  }, [id]))
  return n ? <Group><Row label="Comments" value={String(n)} chevron onPress={() => router.push(`/comments/me/${id}`)} /></Group> : null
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
    : !timeSec ? 'Time must be min:sec or h:min:sec'
    : Object.values(ints).some(Number.isNaN) ? 'HR and elevation must be whole numbers'
    : null

  // one row of the sheet's groups: label left, value right
  const field = (label: string, k: keyof typeof f, props: Partial<ComponentProps<typeof TextInput>> = {}) => (
    <View style={ed.row} key={k}>
      <Text style={font.body}>{label}</Text>
      <TextInput
        style={ed.input}
        value={f[k]}
        onChangeText={set(k)}
        placeholderTextColor={palette.inkTertiary}
        {...props}
      />
    </View>
  )

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={ed.sheet} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={ed.bar}>
          <TouchableOpacity style={buttons.link} onPress={onClose} hitSlop={10}><Text style={buttons.linkText}>Cancel</Text></TouchableOpacity>
          <Text style={font.bodyStrong}>Edit run</Text>
          <TouchableOpacity
            style={[buttons.link, !!error && { opacity: 0.4 }]}
            disabled={!!error}
            hitSlop={10}
            onPress={() => {
              // send only fields the user touched: the text round-trip (rounded time, trimmed name)
              // must not turn untouched HealthKit values into edits
              const all: RunEdits = { name: f.name.trim(), distanceKm, timeSec: timeSec!, ...ints }
              onSave(Object.fromEntries(Object.entries(all)
                .filter(([k]) => f[FORM_KEY[k as EditFields]] !== start[FORM_KEY[k as EditFields]])) as RunEdits)
            }}
          >
            <Text style={buttons.linkText}>Save</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={ed.body} keyboardShouldPersistTaps="handled">
          <Group>
            {field('Name', 'name')}
            {field(`Distance (${dist})`, 'distance', { keyboardType: 'decimal-pad' })}
            {field('Time', 'time', { keyboardType: 'numbers-and-punctuation', placeholder: 'h:mm:ss' })}
          </Group>
          <Text style={font.support}>
            Avg pace: {distanceKm > 0 && timeSec ? fmtPace(timeSec! / distanceKm, dist) : '—'}
          </Text>
          <Group>
            {field('Avg HR', 'avgHr', { keyboardType: 'number-pad', placeholder: '—' })}
            {field('Min HR', 'minHr', { keyboardType: 'number-pad', placeholder: '—' })}
            {field('Max HR', 'maxHr', { keyboardType: 'number-pad', placeholder: '—' })}
            {field('Elevation gain (m)', 'elevGain', { keyboardType: 'number-pad', placeholder: '—' })}
          </Group>
          {error && <Text style={ed.error}>{error}</Text>}
          <Text style={font.caption}>Splits and charts keep the original recorded data.</Text>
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
  const k = key(eff[run.id] ?? null), w = workoutKey(eff[run.id] ?? null)
  const sameType = runs
    .filter(r => r.id !== run.id && r.typeId === run.typeId)
    .sort((x, y) => y.date.localeCompare(x.date))
  // RA-42: same sub-type first, then the same workout with its blocks at other paces, then the rest of the type
  const rank = (r: Run) => (k === null ? 2 : key(eff[r.id] ?? null) === k ? 0 : workoutKey(eff[r.id] ?? null) === w ? 1 : 2)
  const others = sameType.map(r => ({ r, n: rank(r) })).sort((a, b) => a.n - b.n).map(x => x.r)  // a stable sort keeps the newest first

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={cs.sheet}>
        <View style={cs.header}>
          <Text style={font.bodyStrong}>Compare with…</Text>
          <TouchableOpacity onPress={onClose} hitSlop={14} accessibilityLabel="Close">
            <Icon name="xmark" size={17} color={palette.inkSecondary} weight="semibold" />
          </TouchableOpacity>
        </View>
        <FlatList
          data={others}
          keyExtractor={r => r.id}
          contentContainerStyle={cs.list}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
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
        <View style={cs.all}>
          <Group>
            <Row label="Choose from all runs" chevron onPress={() => {
              onClose()
              router.dismissTo({ pathname: '/runs', params: { select: run.id } })
            }} />
          </Group>
        </View>
      </View>
    </Modal>
  )
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function RunDetail() {
  const { id, to } = useLocalSearchParams<{ id: string; to?: string }>()  // to: 'achievements' = scroll there (RA-37)
  const router = useRouter()
  const headerH = useHeaderHeight()  // the transparent bar: scroll targets must land below it
  const [editing, setEditing] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const { runs, typeMap, shoes, eff, readOnly, base, maps } = useRunSource()  // RA-49: a trainee's run is read-only
  const run = runs.find(r => r.id === id) ?? runs.find(r => r.merge?.parts.some(p => p.id === id))   // RA-66: an old link to a run that was merged
  const editRun = useRunStore(s => s.editRun)
  const setType = useRunStore(s => s.setType)
  const setShoe = useRunStore(s => s.setShoe)
  const units = useUnits()
  const facts = useMemo(() => (run ? runInsights(run, runs, typeMap, units.dist, units.temp) : []), [run, runs, typeMap, units.dist, units.temp])
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const hrY = useRef(0)
  const achievements = useAchievements()
  const won = readOnly ? [] : achievements.byRun[run?.id ?? ''] ?? []  // RA-37: the user's own badges only
  const jumped = useRef(false)
  const race = useMine().find(m => m.row.run_id === run?.id)?.name   // RA-66: undoing a merge changes its result
  const { route, picture } = useSourceRoute(run?.id ?? '')
  const userId = useAuthStore(s => s.session?.user.id)
  const [savingPhoto, setSavingPhoto] = useState(false)

  if (!run) {
    return (
      <ScrollView style={s.safe} contentInsetAdjustmentBehavior="automatic">
        <Text style={s.notFound}>Run not found</Text>
      </ScrollView>
    )
  }

  const type = run.typeId ? typeMap[run.typeId] : null
  const typeColor = type ? runTypeColor(type.hue) : palette.inkQuaternary
  const shoe = shoes.find(x => x.id === run.shoeId)
  const workout = workoutRows(eff[run.id] ?? null, units.dist)

  // RA-8: pick a shoe; then offer it as this type's default (not if it already is, or the run has no type)
  const chooseShoe = () => {
    const list = activeShoes(useShoeStore.getState().shoes)
    pick('Shoe', ['No shoe', ...list.map(x => (x.id === run.shoeId ? `✓ ${displayName(x, shoes)}` : displayName(x, shoes)))], i => {
      const picked = i === 0 ? null : list[i - 1]
      if ((picked?.id ?? null) === (run.shoeId ?? null)) return
      setShoe([run.id], picked?.id ?? null)
      // new shoe on this run → ask again which run types should default to it (this run's type pre-ticked)
      if (picked) router.push({ pathname: '/shoes/defaults', params: { id: picked.id, ...(run.typeId ? { type: run.typeId } : {}) } })
    })
  }

  // RA-70: one photo per run. The server first (so it needs a connection), then the phone.
  const setPhoto = async (from: 'camera' | 'library' | null) => {
    if (!userId || savingPhoto) return
    setSavingPhoto(true)
    try {
      const uri = from ? await pickPhoto(from, false) : null
      if (from && !uri) return
      await syncNow()   // a new run may not be on the server yet
      const saved = await saveRunPhoto(userId, run.id, uri)
      if (useAuthStore.getState().session?.user.id !== userId) return  // logged out meanwhile: write nothing
      if (!saved) return Alert.alert("Couldn't save the photo", 'Check your connection and try again.')
      setLocalRunPhoto(run.id, saved.path)
      useRunStore.getState().load()
    } catch (e) {
      console.warn('[run photo]', e)
      Alert.alert("Couldn't save the photo", 'Try again.')
    } finally {
      setSavingPhoto(false)
    }
  }
  const photoMenu = () => {
    const has = !!run.photo
    const options = ['Take photo', 'Choose from library', ...(has ? ['Remove photo'] : []), 'Cancel']
    ActionSheetIOS.showActionSheetWithOptions(
      { options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: has ? 2 : undefined },
      i => { if (i === 0) setPhoto('camera'); else if (i === 1) setPhoto('library'); else if (i === 2 && has) setPhoto(null) },
    )
  }
  const header = !!(run.photo || (maps && route))  // neither (a treadmill run): the screen as before

  return (
    <>
      {/* disable swipe-back so scrubbing the HR chart doesn't pop the screen;
          the native back button remains the way out */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      {/* compare with another run, edit bad HealthKit readings (own runs only); a read-only run shows just back */}
      {!readOnly && (
        <Stack.Toolbar placement="right">
          {canShare && <Stack.Toolbar.Button icon="square.and.arrow.up" accessibilityLabel="Share" onPress={() => router.push(`/run/${run.id}/share`)} />}
          <Stack.Toolbar.Button icon="arrow.left.arrow.right" accessibilityLabel="Compare" onPress={() => setSheetOpen(true)} />
          <Stack.Toolbar.Button icon="pencil" accessibilityLabel="Edit" onPress={() => setEditing(true)} />
          <Stack.Toolbar.Button icon="camera" accessibilityLabel="Photo" disabled={savingPhoto} onPress={photoMenu} />
        </Stack.Toolbar>
      )}
      <ScrollView ref={scroll} style={s.safe} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
        {header && (
          <RunHeader photo={run.photo} route={route} picture={picture} color={typeColor}
            title={run.name} sub={fmtDateFull(run.date)} distance={fmtDistance(run.distanceKm, units.dist)}
            stats={[['Time', fmtMMSS(run.timeSec)], ['Avg pace', fmtPace(run.timeSec / run.distanceKm, units.dist)],
              ['Avg HR', run.avgHr != null ? `${run.avgHr} bpm` : '—']]}
            onMap={hasLiveMap ? () => router.push(`${base}/${run.id}/map`) : undefined} />
        )}
        {savingPhoto && <ActivityIndicator color={palette.inkSecondary} />}

        {/* header */}
        <View style={s.header}>
          {!header && <Text style={font.caption}>{fmtDateFull(run.date)}</Text>}
          {!header && <Text style={font.number}>{run.name}</Text>}
          {/* RA-39 type (never renames the run), RA-42 saved or detected workout, RA-8 shoe */}
          <RunTiles type={type?.name ?? null} color={typeColor} workout={run.typeId && (!readOnly || workout.length) ? workout : null} shoe={shoe ? displayName(shoe, shoes) : null}
            onType={readOnly ? undefined : () => pickRunType('Run type', run.needsType ? undefined : run.typeId, typeId => setType([run.id], typeId))}
            onWorkout={readOnly ? undefined : () => router.push(`/run/${run.id}/sub-type`)} onShoe={readOnly ? undefined : chooseShoe} />
          <Text style={font.caption}>Synced from {SOURCE_LABEL[run.source] ?? run.source}</Text>
          {readOnly ? <TraineeKudos run={run.id} /> : <><KudosLine id={run.id} /><CommentsRow id={run.id} /></>}
        </View>

        {!header && <RunMapCard run={run} color={typeColor} />}

        {/* summary */}
        <View style={s.summary}>
          {!header && <Hero run={run} unit={units.dist} />}
          <Details run={run} unit={units.dist} />
          {facts.map((f, i) => (
            <TouchableOpacity
              key={f.key}
              style={s.fact}
              activeOpacity={0.7}
              onPress={() =>
                f.link.to === 'run' ? router.push(`${base}/${f.link.id}`)
                : f.link.to === 'hrChart' ? scroll.current?.scrollTo({ y: hrY.current - headerH - 12, animated: true })
                : router.push(`${base}/${run.id}/${f.link.to}`)}
            >
              {i === 0 && <Icon name="bolt.fill" size={17} color={palette.running} />}
              <Text style={[i === 0 ? font.bodyStrong : font.body, { flex: 1 }]}>{f.text}</Text>
              <Chevron />
            </TouchableOpacity>
          ))}
        </View>

        {/* RA-37: the podium places this run holds now + the badges it earned */}
        {won.length > 0 && (
          <View
            onLayout={e => {
              if (to !== 'achievements' || jumped.current) return
              jumped.current = true
              scroll.current?.scrollTo({ y: e.nativeEvent.layout.y - headerH - 8, animated: true })  // clear of the bar
            }}
          >
            <View style={s.block}>
              <Section title="Achievements" />
              <Group inset={72}>
                {won.map(w => (
                  <TouchableOpacity key={w.badge.key} style={s.wonRow} activeOpacity={0.7}
                    onPress={() => router.push(`/achievements/${w.badge.key}`)}>
                    <Badge badge={w.badge} size={44} color={w.place ? placeColor(w.place) : undefined} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={font.bodyStrong}>{w.badge.name}</Text>
                      <Text style={font.caption}>{runBadgeText(w, units.dist)}</Text>
                    </View>
                    <Chevron />
                  </TouchableOpacity>
                ))}
              </Group>
            </View>
          </View>
        )}

        {/* splits — tap to open the full splits screen */}
        <TouchableOpacity style={s.block} activeOpacity={0.7} onPress={() => router.push(`${base}/${run.id}/splits`)}>
          <Section title="Splits" link="See all" onLink={() => router.push(`${base}/${run.id}/splits`)} />
          <SplitsTable run={run} unit={units.dist} limit={5} />
        </TouchableOpacity>

        {/* segments */}
        <TargetSection run={run} />
        {run.segments && <SegmentsSection run={run} typeColor={typeColor} unit={units.dist} />}

        {/* charts */}
        <ChartsSection run={run} typeColor={typeColor} unit={units.dist} onHrY={y => { hrY.current = y }} />

        {/* RA-70: under a header the map card comes after the charts */}
        {header && maps && route && <RunMapCard run={run} color={typeColor} />}

        {/* last (Bar, 2027-01-01) */}
        <FeelCard run={run} onEdit={readOnly ? undefined : () => router.push(`/run/${run.id}/feel`)} />

        {run.merge && !readOnly && (
          <Group>
            <Row label="Merged from" value={run.merge.parts.map(p => fmtDistance(p.km, units.dist)).join(' + ')} />
            <Row label="Undo merge" onPress={() => Alert.alert('Undo merge?', `The ${run.merge!.parts.length} runs come back as they were. Type, shoe, effort and notes you changed on the merged run are lost.${race ? ` It's your result for ${race}, so your race time changes too.` : ''}`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Undo merge', style: 'destructive', onPress: () => { router.dismissTo('/runs'); undoMerge(run.id) } },
            ])} />
          </Group>
        )}
      </ScrollView>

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
    </>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  safe:    shape.screen,
  content: { ...shape.content, paddingTop: 12 },
  block:   { gap: 8 },   // a section title and what is under it

  header:   { gap: 8 },
  kudos:     { ...font.caption, fontWeight: '600', color: palette.ink },

  summary: { gap: 12 },
  card:    shape.card,
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  details: { ...shape.card, gap: 12 },
  group:   { gap: 8 },
  groupLine: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.separatorStrong, paddingTop: 12 },
  none:    { flexDirection: 'row', alignItems: 'center', gap: 12 },

  fact:      { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12 },
  wonRow:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16 },

  chartPick:    { paddingHorizontal: 12, paddingTop: 12 },
  splitBars:    { paddingHorizontal: 10, paddingVertical: 12 },
  chartCard:    { ...shape.card, padding: 0, overflow: 'hidden' },
  targetCard:   { ...shape.card, gap: 8 },
  targetRow:    { flexDirection: 'row', justifyContent: 'space-between' },
  targetHead:   { ...font.caption, flex: 1, textAlign: 'center' },
  targetCell:   { ...font.support, flex: 1, color: palette.ink, textAlign: 'center' },
  targetStep:   { flex: 1.4, textAlign: 'left' },  // "12 · 3:20 minutes" needs more room than a pace

  notFound: { ...font.support, textAlign: 'center', marginTop: 40 },
})

const hero = StyleSheet.create({
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 },
  stats:  { flexDirection: 'row', marginTop: 16, gap: 8 },
  stat:   { flex: 1, gap: 4 },
})

const ed = StyleSheet.create({
  sheet:  shape.screen,
  bar:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.separatorStrong },
  body:   { padding: 16, gap: 12 },
  row:    { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 16 },
  input:  { ...font.body, flex: 1, minHeight: 44, textAlign: 'right' },
  error:  { ...font.caption, color: palette.danger },
})

const cs = StyleSheet.create({
  sheet:  shape.screen,
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 16 },
  list:   { paddingHorizontal: 16, paddingBottom: 16 },
  empty:  { ...font.support, textAlign: 'center', marginTop: 40 },
  all:    { marginHorizontal: 16, marginBottom: 32 },
})
