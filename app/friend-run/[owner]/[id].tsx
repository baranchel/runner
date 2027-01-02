// RA-48: a friend's run, read-only. Shows only what the server sent: a field that isn't shared isn't there.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { friendRun } from '../../../src/api/friends'
import { HrRangeBarsChart } from '../../../src/components/Chart'
import { FactGroups, type FactGroup } from '../../../src/components/FactGroups'
import { EffortLine } from '../../../src/components/FeelCard'
import { MapCard } from '../../../src/components/MapCard'
import { PersonRow } from '../../../src/components/Person'
import { PickMine } from '../../../src/components/PickSheet'
import { RunHeader, RunScreenBones } from '../../../src/components/RunHeader'
import { Reactions } from '../../../src/components/Reactions'
import { SegmentsTable } from '../../../src/components/SegmentsTable'
import { SplitsTable } from '../../../src/components/SplitsTable'
import { Treadmill } from '../../../src/components/Treadmill'
import { asRun, withKudos, type FriendRun } from '../../../src/friends/friends'
import { hasLiveMap, theirPicture } from '../../../src/routes/picture'
import { asLine } from '../../../src/routes/timed'
import { useFriendsStore } from '../../../src/store/useFriendsStore'
import { useUnits } from '../../../src/store/useProfileStore'
import { labelRows } from '../../../src/subtypes/subtypes'
import { fmtDateFull, fmtDistance, fmtMMSS, fmtPace } from '../../../src/utils/format'
import { font, listDigits, palette, runTypeColor, shape, zoneColor } from '../../../src/utils/tokens'
import { ZONE_NAMES, zonePcts } from '../../../src/utils/zones'

export default function FriendRunScreen() {
  const { owner, id } = useLocalSearchParams<{ owner: string; id: string }>()
  const { dist } = useUnits()
  const giveKudos = useFriendsStore(s => s.giveKudos)
  const [run, setRun] = useState<FriendRun | null>(null)
  const [picking, setPicking] = useState(false)
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading')

  const load = async () => {
    setState('loading')
    const known = useFriendsStore.getState().commented
    const res = await friendRun(owner, id)
    if (res?.data) useFriendsStore.getState().freshCounts(known, [res.data])
    setRun(res?.data ?? null)
    setState(!res ? 'failed' : res.data ? 'ready' : 'gone')
  }
  useEffect(() => { load() }, [owner, id])

  const kudos = async () => {
    if (!run) return
    const on = !run.mine
    setRun(withKudos(run, on))
    if (await giveKudos(run, on)) return
    const now = await friendRun(owner, id)  // refused, or no connection?
    if (now) { setRun(now.data); return setState(now.data ? 'ready' : 'gone') }
    setRun(r => r && withKudos(r, !on))
    Alert.alert("Couldn't save", 'Check your connection and try again.')
  }

  return (
    <>
      {/* like the own run screen: scrubbing the HR chart must not swipe back (the native back button stays) */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      {run && (
        <Stack.Toolbar placement="right"><Stack.Toolbar.Button onPress={() => setPicking(true)}>Compare</Stack.Toolbar.Button></Stack.Toolbar>
      )}
      {run && <PickMine visible={picking} theirs={{ owner, from: 'friend', id: run.id }} km={run.distanceKm} onClose={() => setPicking(false)} />}
      {state === 'loading' && !run ? <RunScreenBones named /> : <ScrollView style={s.safe} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
        {state === 'gone' && <Text style={s.message}>This run isn't available any more.</Text>}
        {state === 'failed' && (
          <TouchableOpacity onPress={load} activeOpacity={0.7}>
            <Text style={s.message}>Couldn't load this run. Check your connection, then tap to try again.</Text>
          </TouchableOpacity>
        )}
        {run && <Details run={run} dist={dist} onKudos={kudos} />}
      </ScrollView>}
    </>
  )
}

function Details({ run, dist, onKudos }: { run: FriendRun; dist: 'km' | 'mi'; onKudos: () => void }) {
  const router = useRouter()
  const route = useMemo(() => asLine(run.route), [run.route])
  const r = asRun(run)
  const typeColor = run.typeHue != null ? runTypeColor(run.typeHue) : palette.inkQuaternary
  const sub = labelRows(run.subType ?? null, dist)
  const hasHr = run.avgHr !== undefined  // shared, with or without data
  const stats: [string, string][] = [
    ['Distance', fmtDistance(run.distanceKm, dist)],
    ['Time', fmtMMSS(run.timeSec)],
    ['Avg pace', fmtPace(run.timeSec / run.distanceKm, dist)],
  ]
  if (run.avgHr != null) stats.push(['Avg HR', `${Math.round(run.avgHr)} bpm`])
  // RA-70: like the own run screen, with what they share
  const header = !!(run.photo || route)
  const toMap = () => router.push(`/friend-run/${run.owner}/${run.id}/map`)
  const color = run.typeHue != null ? runTypeColor(run.typeHue) : palette.running
  const map = route && <MapCard picture={theirPicture(run.owner, run.id)} route={route} color={color} onPress={toMap} />
  const top = stats.slice(1)   // time, pace, and HR when shared
  const groups: FactGroup[] = [   // the same card as on the own run screen; what isn't shared isn't there
    ...(header ? [] : [['Run', stats] as const]),
    ['Pace and heart', [run.minHr != null && run.maxHr != null && ['HR range', `${Math.round(run.minHr)}–${Math.round(run.maxHr)}`]]],
    ['Conditions', [run.elevGain != null && ['Elevation', `${Math.round(run.elevGain)} m`]]],
    ['Body', [run.cadence != null && ['Cadence', `${Math.round(run.cadence)} spm`], run.strideM != null && ['Stride', `${run.strideM.toFixed(2)} m`]]],
  ]

  return (
    <>
      {header && (
        <RunHeader photo={run.photo} route={route} picture={theirPicture(run.owner, run.id)} color={color}
          title={run.name} sub={fmtDateFull(run.date)} distance={fmtDistance(run.distanceKm, dist)} stats={top}
          onMap={hasLiveMap ? toMap : undefined} />
      )}
      <PersonRow name={run.person.name} photo={run.person.photo} sub={header ? undefined : fmtDateFull(run.date)} />
      {run.name !== undefined && (
        <View style={{ gap: 6 }}>
          {!header && <Text style={s.title}>{run.name}</Text>}
          <View style={s.typeRow}>
            <View style={[s.typeDot, { backgroundColor: typeColor }]} />
            <Text style={s.type}>{run.typeName ?? 'Unclassified'}</Text>
          </View>
          {sub && <Text style={[s.type, listDigits]}>{sub}</Text>}
        </View>
      )}
      {!header && run.indoor && <Treadmill height={100} radius={14} card />}
      <Reactions item={run} onKudos={onKudos} />
      <FactGroups groups={groups} />
      {run.shoe && <Text style={s.text}>Shoe: {run.shoe.brand} {run.shoe.model}{run.shoe.name ? ` (${run.shoe.name})` : ''}</Text>}
      {run.rpe != null && <Section title="How it felt"><View style={shape.card}><EffortLine rpe={run.rpe} /></View></Section>}
      {run.notes ? <Section title="Notes"><Text style={s.text}>{run.notes}</Text></Section> : null}
      {(run.splits?.length || run.splitsMi?.length) ? <Section title="Splits"><SplitsTable run={r} unit={dist} hideHr={!hasHr} /></Section> : null}
      {run.segments?.length ? <Section title="Structure"><SegmentsTable run={r} typeColor={typeColor} unit={dist} showHr={hasHr} /></Section> : null}
      {run.hrCurve?.length ? (
        <Section title="Heart rate"><View style={s.chart}><HrRangeBarsChart bars={run.hrCurve} timeSec={run.timeSec} /></View></Section>
      ) : null}
      {run.zones?.some(z => z > 0) ? (
        <Section title="Zones">
          <View style={s.zones}>
            {zonePcts(run.zones).map((pct, i) => (
              <View key={i} style={s.zone}>
                <Text style={s.zoneName}>{i + 1} {ZONE_NAMES[i]}</Text>
                <View style={s.track}><View style={{ width: `${pct}%`, height: 14, backgroundColor: zoneColor(i) }} /></View>
                <Text style={s.zoneTime}>{fmtMMSS(run.zones![i])}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      {header && map}
    </>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 8 }}><Text style={font.section} accessibilityRole="header">{title}</Text>{children}</View>
)

const s = StyleSheet.create({
  safe:     shape.screen,
  content:  { ...shape.content, paddingTop: 12 },
  message:  { ...font.support, textAlign: 'center', marginTop: 40 },
  title:    font.number,
  typeRow:  { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typeDot:  { width: 8, height: 8, borderRadius: 4 },
  type:     { ...font.support, color: palette.ink },
  text:      { ...font.support, lineHeight: 21 },
  chart:     { ...shape.card, padding: 0, overflow: 'hidden' },
  zones:     { ...shape.card, gap: 10 },
  zone:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zoneName:  { ...font.caption, width: 112, color: palette.ink },
  track:     { flex: 1, height: 14, borderRadius: 5, overflow: 'hidden', backgroundColor: palette.fillSoft },
  zoneTime:  { ...font.support, width: 72, textAlign: 'right', color: palette.ink },
})
