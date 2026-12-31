// RA-67: one race. Its city large behind the name, a live countdown (also when it isn't one of mine), then everything about it.
// The light on the page is that of the start: choose another distance and it moves on to that hour. id = a race of the list, or my own row's.
import { useCallback, useState } from 'react'
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Part, useNow } from '../../src/components/Countdown'
import { PersonRow } from '../../src/components/Person'
import { Credit, itemOf, Link, note, placeOf, Primary, Result, Shade } from '../../src/components/RaceCard'
import { Answer } from '../../src/components/RaceInvite'
import { RacePicture } from '../../src/components/RacePicture'
import { names } from '../../src/friends/friends'
import { dayOver, left, moment } from '../../src/races/countdown'
import { distName, runnersOf, runnerText, skyOf, type Dist, type Sky } from '../../src/races/races'
import { useUnits } from '../../src/store/useProfileStore'
import { useInvited, useMine, useRaceStore, useRunners } from '../../src/store/useRaceStore'
import { fmtDateFull, fmtMMSS } from '../../src/utils/format'
import { tapFeel } from '../../src/utils/haptics'
import { font, listDigits, palette, shape, skies } from '../../src/utils/tokens'

const PHOTO = 420

export default function RacePage() {
  const { id } = useLocalSearchParams<{ id: string }>()
  useFocusEffect(useCallback(() => { useRaceStore.getState().loadHome() }, []))
  const own = useMine(), races = useRaceStore(s => s.races)
  const mine = own.find(m => m.race?.id === id || m.row.id === id) ?? null, race = mine?.race ?? races.find(r => r.id === id) ?? null
  if (!mine && !race) return <View style={[shape.screen, s.gone]}><Text style={font.support}>This race isn't here any more.</Text></View>
  return <Page key={race?.id ?? id} item={itemOf(race, mine)} />
}

function Page({ item }: { item: ReturnType<typeof itemOf> }) {
  const { race, mine } = item, row = mine?.row
  const router = useRouter(), insets = useSafeAreaInsets()
  const { dist: unit } = useUnits()
  const { choose, update, remove } = useRaceStore.getState()
  const now = useNow(true)
  const distances: Dist[] = race?.distances ?? (row?.distance_km ? [{ km: row.distance_km, start: row.start_time }] : [])
  const [km, setKm] = useState(row?.distance_km ?? distances[0]?.km ?? null)   // the distance looked at
  const [mineKm, setMineKm] = useState(row?.distance_km)
  if (mineKm !== row?.distance_km) { setMineKm(row?.distance_km); if (row?.distance_km) setKm(row.distance_km) }   // chosen in "I'm in" or the sheet
  const at = distances.find(d => d.km === km) ?? null
  const start = at ? at.start : row?.start_time ?? null, date = at?.date ?? race?.date ?? item.date, tz = race?.tz ?? null
  const l = left(moment(date, start, tz), now), over = dayOver(date, tz, now)
  const signed = row?.status === 'signed', extra = note(item)

  // The new light fades in over the old one.
  const sky = skyOf(start)
  const [light, setLight] = useState<{ now: Sky; before: Sky | null; n: number }>({ now: sky, before: null, n: 0 })   // n: the same light can come back
  if (light.now !== sky) setLight({ now: sky, before: light.now, n: light.n + 1 })

  const signUp = () => { if (race) choose(race.id, 'signed', km); else if (row) update(row.id, { status: 'signed' }); tapFeel() }
  const askRemove = () => row && Alert.alert(`Remove ${item.name}?`, race ? 'You can add it again at any time.' : 'You added this race yourself. This deletes it.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { remove(row.id); if (!race) router.back() } }])
  const asked = useInvited().find(i => race && i.race?.id === race.id), people = useRunners(), runners = mine ? runnersOf(mine, people) : []
  const canAdd = !!row && !over && !race?.cancelled
  const site = race?.website ?? row?.website

  return (
    <View style={[s.page, { backgroundColor: skies[sky].ground }]}>
      <StatusBar style="light" />
      {row && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button onPress={() => router.push({ pathname: '/calendar/race', params: { id: row.id } })}>Change</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View style={s.photo}><RacePicture race={race} code="" height={PHOTO} /></View>
        {light.before && <Light key={light.n - 1} sky={light.before} fade={false} />}
        <Light key={light.n} sky={light.now} fade={light.before != null} />
        <View style={s.photo} pointerEvents="none"><Shade id="race-top" color={palette.ink} from={0.6} to={0} height={PHOTO * 0.6} /></View>

        <View style={[s.top, { paddingTop: insets.top + 52 }]}>
          <View style={s.fill}>
            <Text style={[font.hero, s.white]} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{item.name}</Text>
            <Text style={[font.support, s.white]}>{[fmtDateFull(date), placeOf(item)].filter(Boolean).join(' · ')}</Text>
            {extra && <Text style={[font.support, s.white, s.strong]}>{extra}</Text>}
          </View>
          {l && !race?.cancelled && <View accessible accessibilityLabel={`${l.days} days, ${l.h} hours to go`}><Part n={l.days} label={l.days === 1 ? 'day' : 'days'} size={54} ink={palette.onRunning} /></View>}
        </View>
        <View style={s.clock} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {race?.cancelled ? null : l
            ? <><Part n={l.h} label="hours" size={40} pad ink={palette.onRunning} /><Part n={l.m} label="min" size={40} pad ink={palette.onRunning} /><Part n={l.s} label="sec" size={40} pad ink={palette.onRunning} /></>
            : <Text style={[font.hero, s.white]}>{over ? 'Finished' : 'Race day!'}</Text>}
        </View>

        <View style={[s.card, { paddingBottom: insets.bottom + 24 }]}>
          <View style={s.below} />
          <Text style={font.section}>{start ? `Starts at ${start}` : 'Start time not known yet'}</Text>
          {!start && !over && <Text style={font.support}>Counting to midnight on race day.</Text>}

          {distances.length > 1 && (
            <View style={s.pills}>
              {distances.map(d => (
                <TouchableOpacity key={d.km} style={[s.pill, d.km === km && s.pillOn]} hitSlop={4} onPress={() => setKm(d.km)} accessibilityRole="button" accessibilityState={{ selected: d.km === km }}>
                  <Text style={[s.pillText, d.km === km && s.white]}>{distName(d.km, unit)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {mine && <Text style={s.state}>{signed ? `✓ Signed up${row!.distance_km ? ` · ${distName(row!.distance_km, unit)}` : ''}` : '✓ Interested'}</Text>}
          {row?.target_sec != null && <Text style={font.support}>Target time {fmtMMSS(row.target_sec)}</Text>}
          {asked && (
            <View style={s.asked}>
              <Text style={font.bodyStrong}>{names(asked.people)} added you to this race</Text>
              <Answer item={asked} />
            </View>
          )}
          {over ? mine && <Result item={item} mine={mine} /> : !race?.cancelled && !asked && (
            <View style={s.actions}>
              {!signed ? <Primary label="I'm signed up" onPress={signUp} /> : race && km !== row!.distance_km && <Primary label={`Change to ${distName(km!, unit)}`} onPress={signUp} />}
              {!row && race && <Link label="Interested" onPress={() => { choose(race.id, 'interested', null); tapFeel() }} />}
            </View>
          )}

          {(runners.length > 0 || canAdd) && (
            <View style={s.people}>
              {runners.length > 0 && <Text style={font.bodyStrong} accessibilityRole="header">Friends in this race</Text>}
              {runners.map(r => <PersonRow key={r.person.id} name={r.person.name} photo={r.person.photo} sub={runnerText(r, unit)} style={r.state !== 'in' && s.away} />)}
              {canAdd && <View style={s.links}><Link label="Add friends" onPress={() => router.push({ pathname: '/calendar/friends', params: { id: row.id } })} /></View>}
            </View>
          )}

          <View style={s.rows}>
            {distances.map(d => <Fact key={d.km} label={distName(d.km, unit)} value={[d.date && fmtDateFull(d.date), d.start ?? 'Time to come'].filter(Boolean).join(' · ')} />)}
            {!!placeOf(item) && <Fact label="Place" value={placeOf(item)} />}
            {race?.surface && <Fact label="Surface" value={race.surface === 'trail' ? 'Trail' : 'Road'} />}
          </View>
          <View style={s.links}>
            {site && <Link label="Website" onPress={() => Linking.openURL(site).catch(() => {})} />}
            {row && <Link label="Remove" onPress={askRemove} />}
          </View>
          {race?.photo && race.photo_credit && <Credit credit={race.photo_credit} />}
        </View>
      </ScrollView>
    </View>
  )
}

/** The light of one hour: a tint over the picture, which fades into the ground below it. */
function Light({ sky, fade }: { sky: Sky; fade: boolean }) {
  const { ground, tint } = skies[sky]
  return (
    <Animated.View style={StyleSheet.absoluteFill} pointerEvents="none" entering={fade ? FadeIn.duration(600) : undefined}>
      <View style={{ height: PHOTO, backgroundColor: tint }}><View style={s.fadeOut}><Shade id={`ground-${sky}`} color={ground} from={0} to={1} /></View></View>
      <View style={{ flex: 1, backgroundColor: ground, marginTop: -1 }} />
    </Animated.View>
  )
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <View style={s.fact}><Text style={[font.body, listDigits]}>{label}</Text><Text style={[font.support, s.value]}>{value}</Text></View>
)

const s = StyleSheet.create({
  gone:    { alignItems: 'center', justifyContent: 'center' },
  page:    { flex: 1 },
  fill:    { flex: 1, gap: 6 },
  white:   { color: palette.onRunning },
  strong:  { fontWeight: '600' },
  photo:   { position: 'absolute', left: 0, right: 0, top: 0, height: PHOTO },
  fadeOut: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 190 },
  top:     { minHeight: PHOTO - 60, flexDirection: 'row', gap: 12, paddingHorizontal: 20, alignItems: 'flex-start' },
  clock:   { flexDirection: 'row', justifyContent: 'center', gap: 28, minHeight: 68 },
  card:    { flexGrow: 1, backgroundColor: palette.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, marginTop: 18, padding: 20, gap: 6 },   // always down to the bottom edge
  below:   { position: 'absolute', left: 0, right: 0, top: '100%', height: 600, backgroundColor: palette.card },   // pulled past the end: still white
  pills:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  pill:    { backgroundColor: palette.fillSoft, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn:  { backgroundColor: palette.runningStrong },
  pillText:{ ...font.support, fontWeight: '600', color: palette.ink },
  state:   { ...font.bodyStrong, color: palette.runningStrong, marginTop: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 6 },
  asked:   { gap: 10, marginTop: 10 },
  people:  { gap: 10, marginTop: 14 },
  away:    { opacity: 0.6 },
  rows:    { marginTop: 10 },
  fact:    { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderTopWidth: 0.5, borderTopColor: palette.separatorStrong },
  value:   { flexShrink: 1, textAlign: 'right' },
  links:   { flexDirection: 'row', gap: 20 },
})
