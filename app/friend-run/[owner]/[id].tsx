// RA-48: a friend's run, read-only. Shows only what the server sent: a field that isn't shared isn't there.
import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { friendRun } from '../../../src/api/friends'
import { HrRangeBarsChart } from '../../../src/components/Chart'
import { KudosButton } from '../../../src/components/FriendsFeed'
import { MapPlaceholder } from '../../../src/components/MapPlaceholder'
import { PersonRow } from '../../../src/components/Person'
import { SegmentsTable } from '../../../src/components/SegmentsTable'
import { SplitsTable } from '../../../src/components/SplitsTable'
import { asRun, withKudos, type FriendRun } from '../../../src/friends/friends'
import { useFriendsStore } from '../../../src/store/useFriendsStore'
import { useUnits } from '../../../src/store/useProfileStore'
import { label } from '../../../src/subtypes/subtypes'
import { fmtDateFull, fmtDistance, fmtMMSS, fmtPace } from '../../../src/utils/format'
import { colors, fonts, runTypeColor, zoneColor } from '../../../src/utils/tokens'
import { ZONE_NAMES, zonePcts } from '../../../src/utils/zones'

export default function FriendRunScreen() {
  const { owner, id } = useLocalSearchParams<{ owner: string; id: string }>()
  const router = useRouter()
  const { dist } = useUnits()
  const giveKudos = useFriendsStore(s => s.giveKudos)
  const [run, setRun] = useState<FriendRun | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading')

  const load = async () => {
    setState('loading')
    const res = await friendRun(owner, id)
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
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      {/* like the own run screen: scrubbing the HR chart must not swipe back */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ScrollView contentContainerStyle={s.content}>
        <TouchableOpacity onPress={() => router.back()} style={s.back} activeOpacity={0.7} accessibilityLabel="Back">
          <Text style={s.backIcon}>‹</Text>
        </TouchableOpacity>

        {state === 'loading' && <ActivityIndicator style={{ marginTop: 40 }} color={colors.textSecondary} />}
        {state === 'gone' && <Text style={s.message}>This run isn't available any more.</Text>}
        {state === 'failed' && (
          <TouchableOpacity onPress={load} activeOpacity={0.7}>
            <Text style={s.message}>Couldn't load this run. Check your connection, then tap to try again.</Text>
          </TouchableOpacity>
        )}
        {run && <Details run={run} dist={dist} onKudos={kudos} />}
      </ScrollView>
    </SafeAreaView>
  )
}

function Details({ run, dist, onKudos }: { run: FriendRun; dist: 'km' | 'mi'; onKudos: () => void }) {
  const r = asRun(run)
  const typeColor = run.typeHue != null ? runTypeColor(run.typeHue) : colors.textGhost
  const sub = label(run.subType ?? null, dist)
  const hasHr = run.avgHr !== undefined  // shared, with or without data
  const stats: [string, string][] = [
    ['Distance', fmtDistance(run.distanceKm, dist)],
    ['Time', fmtMMSS(run.timeSec)],
    ['Avg pace', fmtPace(run.timeSec / run.distanceKm, dist)],
  ]
  if (run.avgHr != null) stats.push(['Avg HR', `${Math.round(run.avgHr)} bpm`])
  if (run.minHr != null && run.maxHr != null) stats.push(['HR range', `${Math.round(run.minHr)}–${Math.round(run.maxHr)}`])
  if (run.elevGain != null) stats.push(['Elevation', `${Math.round(run.elevGain)} m`])
  if (run.cadence != null) stats.push(['Cadence', `${Math.round(run.cadence)} spm`])
  if (run.strideM != null) stats.push(['Stride length', `${run.strideM.toFixed(2)} m`])

  return (
    <>
      <PersonRow name={run.person.name} sub={fmtDateFull(run.date)} />
      {run.name !== undefined && (
        <View style={{ gap: 6 }}>
          <Text style={s.title}>{run.name}</Text>
          <Text style={[s.type, { color: typeColor }]}>{run.typeName ?? 'Unclassified'}{sub ? ` · ${sub}` : ''}</Text>
        </View>
      )}
      {run.map && <MapPlaceholder />}
      <View style={s.grid}>
        {stats.map(([k, v]) => (
          <View key={k} style={s.stat}><Text style={s.statLabel}>{k}</Text><Text style={s.statValue}>{v}</Text></View>
        ))}
      </View>
      <KudosButton item={run} onPress={onKudos} />
      {run.shoe && <Text style={s.text}>Shoe: {run.shoe.brand} {run.shoe.model}{run.shoe.name ? ` (${run.shoe.name})` : ''}</Text>}
      {run.notes ? <Section title="Notes"><Text style={s.text}>{run.notes}</Text></Section> : null}
      {(run.splits?.length || run.splitsMi?.length) ? <Section title="Splits"><SplitsTable run={r} unit={dist} hideHr={!hasHr} /></Section> : null}
      {run.segments?.length ? <Section title="Structure"><SegmentsTable run={r} typeColor={typeColor} unit={dist} showHr={hasHr} /></Section> : null}
      {run.hrCurve?.length ? (
        <Section title="Heart rate"><View style={s.chart}><HrRangeBarsChart bars={run.hrCurve} timeSec={run.timeSec} /></View></Section>
      ) : null}
      {run.zones?.some(z => z > 0) ? (
        <Section title="Zones">
          {zonePcts(run.zones).map((pct, i) => (
            <View key={i} style={s.zone}>
              <Text style={[s.zoneName, { color: zoneColor(i) }]}>{i + 1} {ZONE_NAMES[i]}</Text>
              <View style={s.track}><View style={{ width: `${pct}%`, height: 14, backgroundColor: zoneColor(i) }} /></View>
              <Text style={s.zoneTime}>{fmtMMSS(run.zones![i])}</Text>
            </View>
          ))}
        </Section>
      ) : null}
    </>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 10 }}><Text style={s.section}>{title}</Text>{children}</View>
)

const s = StyleSheet.create({
  safe:     { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32, gap: 18 },
  back:     { width: 46, height: 44, borderRadius: 15, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontFamily: fonts.body, fontSize: 28, lineHeight: 30, color: colors.textPrimary, marginTop: -3 },
  message:  { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  title:    { fontFamily: fonts.body, fontSize: 22, fontWeight: '600', color: colors.textPrimary },
  type:     { fontFamily: fonts.body, fontSize: 13, fontWeight: '600' },
  grid:     { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat:      { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.bgSurface, borderRadius: 18, padding: 14, gap: 6 },
  statLabel: { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.textSecondary },
  statValue: { fontFamily: fonts.mono, fontSize: 18, fontWeight: '600', color: colors.textPrimary },
  text:      { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  section:   { fontFamily: fonts.body, fontSize: 19, fontWeight: '600', color: colors.textPrimary },
  chart:     { backgroundColor: colors.bgSurface, borderRadius: 18, overflow: 'hidden' },
  zone:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zoneName:  { width: 96, fontFamily: fonts.body, fontSize: 12 },
  track:     { flex: 1, height: 14, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.bgElevated },
  zoneTime:  { width: 66, textAlign: 'right', fontFamily: fonts.mono, fontSize: 12, color: colors.textPrimary },
})
