// RA-67: one race. Its city large behind the name, a live countdown (also when it isn't one of mine), then everything about it.
// Four tabs under it: distances with their start, general facts, signing up, friends.
// The light on the page is that of the start: choose another distance and it moves on to that hour. id = a race of the list, or my own row's.
import { useCallback, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Part, useNow } from '../../src/components/Countdown'
import { PersonRow } from '../../src/components/Person'
import { Credit, DistancePick, itemOf, Link, note, placeOf, Result, Shade, StatusPair } from '../../src/components/RaceCard'
import { Answer } from '../../src/components/RaceInvite'
import { RacePicture } from '../../src/components/RacePicture'
import { DistanceRow, InfoTab, RaceTabs, Rise, SignUpTab, type Tab } from '../../src/components/RaceTabs'
import { names } from '../../src/friends/friends'
import { dayOver, left, moment } from '../../src/races/countdown'
import { detailsOf } from '../../src/races/details'
import { distName, runnersOf, runnerText, skyOf, type Dist, type Sky, type Status } from '../../src/races/races'
import { useUnits } from '../../src/store/useProfileStore'
import { useInvited, useMine, useRaceStore, useRunners } from '../../src/store/useRaceStore'
import { fmtDateFull, fmtMMSS } from '../../src/utils/format'
import { tapFeel } from '../../src/utils/haptics'
import { isoDate } from '../../src/utils/profile'
import { font, palette, shape, skies } from '../../src/utils/tokens'

const PHOTO = 380

export default function RacePage() {
  const { id, km } = useLocalSearchParams<{ id: string; km?: string }>()   // km = the distance to open on
  useFocusEffect(useCallback(() => { useRaceStore.getState().loadHome() }, []))
  const own = useMine(), races = useRaceStore(s => s.races)
  const mine = own.find(m => m.race?.id === id || m.row.id === id) ?? null, race = mine?.race ?? races.find(r => r.id === id) ?? null
  if (!mine && !race) return <View style={[shape.screen, s.gone]}><Text style={font.support}>This race isn't here any more.</Text></View>
  return <Page key={race?.id ?? id} item={itemOf(race, mine)} first={Number(km) || null} />
}

function Page({ item, first }: { item: ReturnType<typeof itemOf>; first: number | null }) {
  const { race, mine } = item, row = mine?.row
  const router = useRouter(), insets = useSafeAreaInsets()
  const { dist: unit } = useUnits()
  const { choose, update, remove } = useRaceStore.getState()
  const now = useNow(true)
  const distances: Dist[] = race?.distances ?? (row?.distance_km ? [{ km: row.distance_km, start: row.start_time }] : [])
  const [km, setKm] = useState(first ?? row?.distance_km ?? distances[0]?.km ?? null)   // the distance looked at
  const [looked, setLooked] = useState(first != null)   // they chose this distance themselves; else it is only the first of the list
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

  const askRemove = () => row && Alert.alert(`Remove ${item.name}?`, [
    race ? 'You can add it again at any time.' : 'You added this race yourself. This deletes it.',
    row.target_sec != null && 'Its target time is deleted.', runners.length > 0 && 'Friends you added are taken off it.',
  ].filter(Boolean).join(' '), [
    { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { remove(row.id); if (!race) router.back() } }])
  const asked = useInvited().find(i => race && i.race?.id === race.id), people = useRunners(), loaded = useRaceStore(x => x.home != null), runners = mine ? runnersOf(mine, people) : []
  // The chosen one again = off. It only asks when something would be lost.
  const tapStatus = (to: Status) => {
    const mineOr = row?.distance_km ?? (looked || distances.length === 1 ? km : null)
    if (row?.status === to) { if (!race || row.target_sec != null || runners.length || !loaded) return askRemove(); remove(row.id) }
    else if (row) update(row.id, { status: to, distance_km: to === 'signed' ? mineOr : row.distance_km })
    else if (race) choose(race.id, to, to === 'signed' ? mineOr : null)
    tapFeel()
  }
  const canAdd = !!row && !over && !race?.cancelled
  const site = race?.website ?? row?.website ?? null, facts = detailsOf(race?.id), today = isoDate(new Date())
  const [tab, setTab] = useState<Tab>('distances')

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
          {asked ? (
            <View style={s.asked}>
              <Text style={font.bodyStrong}>{names(asked.people)} added you to this race</Text>
              <Answer item={asked} />
            </View>
          ) : !over && !race?.cancelled && <StatusPair status={row?.status} onTap={tapStatus} />}
          {signed && race && distances.length > 1 && !over && !race.cancelled && (
            <Animated.View style={s.which} entering={FadeIn.duration(250)}>
              <Text style={font.support}>{row!.distance_km == null ? 'Which distance?' : 'Your distance'}</Text>
              <DistancePick list={distances} value={row!.distance_km} onPick={x => { update(row!.id, { distance_km: x }); setKm(x); tapFeel() }} />
            </Animated.View>
          )}
          <RaceTabs value={tab} onChange={setTab} />

          <View key={tab} style={s.tab}>
            {tab === 'distances' && (
              <>
                {distances.map((d, n) => (
                  <Rise key={d.km} n={n}>
                    <DistanceRow name={distName(d.km, unit)} start={d.start} date={d.date} limit={facts?.limits?.[d.km]} mine={row?.distance_km === d.km} on={d.km === km && distances.length > 1} onPress={() => { setKm(d.km); setLooked(true) }} />
                  </Rise>
                ))}
                {!distances.length && <Text style={font.support}>The distances are not known yet.</Text>}
                {!start && !over && !race?.cancelled && <Text style={s.small}>Counting to midnight on race day.</Text>}

                {mine && (over || race?.cancelled) && <Text style={s.state}>{signed ? `✓ Signed up${row!.distance_km ? ` · ${distName(row!.distance_km, unit)}` : ''}` : '✓ Interested'}</Text>}
                {row?.target_sec != null && <Text style={font.support}>Target time {fmtMMSS(row.target_sec)}</Text>}
                {over && mine && <Result item={item} mine={mine} />}
                {row && (over || race?.cancelled) && <View style={s.links}><Link label="Remove" onPress={askRemove} /></View>}
              </>
            )}
            {tab === 'info' && <InfoTab place={placeOf(item)} surface={race?.surface ? (race.surface === 'trail' ? 'Trail' : 'Road') : null} site={site} d={facts} />}
            {tab === 'signup' && <SignUpTab d={facts} site={site} today={today} over={over || !!race?.cancelled} />}
            {tab === 'friends' && (
              <>
                {runners.map((r, n) => <Rise key={r.person.id} n={n}><PersonRow name={r.person.name} photo={r.person.photo} sub={runnerText(r, unit)} style={[s.friend, r.state !== 'in' && s.away]} /></Rise>)}
                {runners.length === 0 && <Text style={font.support}>{canAdd ? 'Nobody runs this race with you yet.' : row ? 'No friends were in this race.' : 'Choose "Interested" or "Signed up" first, then you can add friends.'}</Text>}
                {canAdd && <View style={s.links}><Link label="Add friends" onPress={() => router.push({ pathname: '/calendar/friends', params: { id: row.id } })} /></View>}
              </>
            )}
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

const s = StyleSheet.create({
  gone:    { alignItems: 'center', justifyContent: 'center' },
  page:    { flex: 1 },
  fill:    { flex: 1, gap: 6 },
  white:   { color: palette.onRunning },
  strong:  { fontWeight: '600' },
  photo:   { position: 'absolute', left: 0, right: 0, top: 0, height: PHOTO },
  fadeOut: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 190 },
  top:     { minHeight: PHOTO - 110, flexDirection: 'row', gap: 12, paddingHorizontal: 20, alignItems: 'flex-start' },
  clock:   { flexDirection: 'row', justifyContent: 'center', gap: 24, minHeight: 68 },
  card:    { flexGrow: 1, backgroundColor: palette.page, borderTopLeftRadius: 26, borderTopRightRadius: 26, marginTop: 14, padding: 16, gap: 10 },   // always down to the bottom edge
  below:   { position: 'absolute', left: 0, right: 0, top: '100%', height: 600, backgroundColor: palette.page },   // pulled past the end: still the card
  tab:     { gap: 10 },
  small:   { ...font.caption, marginLeft: 4 },
  state:   { ...font.bodyStrong, color: palette.runningStrong, marginTop: 4 },
  which:   { ...shape.card, gap: 10 },
  asked:   { ...shape.card, gap: 10 },
  friend:  { ...shape.card, paddingVertical: 11 },
  away:    { opacity: 0.6 },
  links:   { flexDirection: 'row', gap: 20 },
})
