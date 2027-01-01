// RA-68: a race friends added me to, with the answer. On Home, on its day and in its month in the calendar.
import { useEffect, useState } from 'react'
import { AccessibilityInfo, ActionSheetIOS, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { names } from '../friends/friends'
import { left, moment } from '../races/countdown'
import { distName, inWords, type Invited } from '../races/races'
import { useUnits } from '../store/useProfileStore'
import { useInvited, useRaceStore } from '../store/useRaceStore'
import { fmtDateFull } from '../utils/format'
import { tapFeel } from '../utils/haptics'
import { buttons, font, palette, shape } from '../utils/tokens'
import { distIn, parseDist, type DistUnit } from '../utils/units'
import { useUndo } from '../utils/useUndo'
import { Answers, Big, Undo } from './Answers'
import { DistancePick } from './RaceCard'
import { RacePicture } from './RacePicture'

/** Asks which distance, then goes on: one of the race's, or typed for a race by hand (empty = none). Cancel does nothing. */
export function askDistance({ race, km }: Invited, u: DistUnit, go: (km: number | null) => void) {
  if (race) {
    const list = race.distances
    if (list.length < 2) return go(list[0]?.km ?? null)
    return ActionSheetIOS.showActionSheetWithOptions({ options: [...list.map(d => distName(d.km, u)), 'Cancel'], cancelButtonIndex: list.length, title: 'Which distance do you run?' },
      i => { if (list[i]) go(list[i].km) })
  }
  const shown = km ? String(Number(distIn(km, u).toFixed(2))) : ''
  Alert.prompt('Which distance do you run?', `In ${u}. You can leave it empty.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: "I'm in", onPress: (text?: string) => {
      const typed = (text ?? '').trim(), dist = typed === shown ? km : parseDist(typed, u)
      if (typed && dist == null) return Alert.alert(`Type the distance in ${u}, like 10.`)
      go(dist)
    } },
  ], 'plain-text', shown, 'decimal-pad')
}

/** Sends the answer and says so when it didn't work. null = no connection. */
export async function answerInvite(item: Invited, yes: boolean, km: number | null): Promise<'in' | 'out' | 'gone' | null> {
  const res = await useRaceStore.getState().answer(item.entry, yes, km)
  if (!res) Alert.alert("Couldn't save", 'Check your connection and try again.')
  if (res === 'gone') Alert.alert('Not there any more', `${item.people[0].name.split(' ')[0]} removed this race.`)
  if (res === 'in') tapFeel()
  return res
}

/** No thanks | I'm in, one answer at a time. "I'm in" asks for the distance right here when the race has several. */
export function Answer({ item, onJoin }: { item: Invited; onJoin?: Join }) {
  const { dist } = useUnits()
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const { stages, later, undo } = useUndo(ONE)
  const join = async (km: number | null) => {
    setBusy(true)
    onJoin?.('sent', km)
    const res = await answerInvite(item, true, km)
    setBusy(false)
    onJoin?.(res === 'in' ? 'in' : 'failed', km)
  }
  const first = item.people[0].name.split(' ')[0], several = item.race ? item.race.distances.length > 1 : false
  if (stages.no) return <Undo text={`${first} will see you're not running`} onUndo={stages.no === 'undo' ? () => undo('no') : undefined} />
  if (asking) return (
    <Animated.View style={[s.ask, busy && s.busy]} pointerEvents={busy ? 'none' : 'auto'} entering={FadeIn.duration(200)}>
      <View style={s.head}>
        <Text style={[font.support, { flex: 1 }]}>Which distance do you run?</Text>
        <TouchableOpacity style={buttons.link} hitSlop={12} onPress={() => setAsking(false)} accessibilityRole="button"><Text style={buttons.linkText}>Back</Text></TouchableOpacity>
      </View>
      <DistancePick list={item.race!.distances} value={null} onPick={join} />
    </Animated.View>
  )
  return (
    <View style={busy && s.busy} pointerEvents={busy ? 'none' : 'auto'}>
      <Answers>
        <Big look="quiet" label="No thanks" onPress={() => later('no', async () => !!(await answerInvite(item, false, null)))} />
        <Big look="main" label="I'm in" onPress={() => (several ? setAsking(true) : askDistance(item, dist, join))} />
      </Answers>
    </View>
  )
}
const ONE = ['no']
/** sent = on its way, then in or failed. */
type Join = (step: 'sent' | 'in' | 'failed', km: number | null) => void

/** `joined`: I just said yes to it; the days to go take the place of the answer. */
export function InviteCard({ item, joined, onJoin }: { item: Invited; joined?: { km: number | null }; onJoin?: Join }) {
  const router = useRouter(), { race } = item, { dist } = useUnits()
  const place = [item.city, race?.country_name].filter(Boolean).join(', ')
  const mine = joined && race?.distances.find(d => d.km === joined.km), date = mine?.date ?? item.date, start = mine ? mine.start : item.start   // some distances run on another day
  const l = joined && left(moment(date, start, race?.tz ?? null), Date.now())
  const say = joined && [l && inWords(l), `You and ${names(item.people)} are in`].filter(Boolean).join('. ')
  useEffect(() => { if (say) AccessibilityInfo.announceForAccessibility(say) }, [!!joined])
  return (
    <View style={s.card}>
      {/* a race by hand has no page until it is mine */}
      <TouchableOpacity disabled={!race} activeOpacity={0.85} onPress={() => router.push(`/race/${race!.id}`)} accessibilityRole={race ? 'button' : undefined} accessibilityHint={race ? 'Opens the race' : undefined}>
        <RacePicture race={race} code={item.code} height={110} />
        <View style={s.text}>
          {!joined && <Text style={font.support}>{names(item.people)} added you to a race</Text>}
          <Text style={font.section}>{item.name}</Text>
          <Text style={font.support}>{[fmtDateFull(date), place, start].filter(Boolean).join(' · ')}</Text>
          {race && !race.confirmed && <Text style={font.caption}>Date not confirmed yet</Text>}
        </View>
      </TouchableOpacity>
      <View style={s.foot}>
        {joined ? (
          <Animated.View style={s.joined} entering={FadeIn.duration(250)}>
            {l && <Text style={s.days}>{inWords(l)}</Text>}
            <Text style={font.support}>{[`You and ${names(item.people)} are in`, joined.km && distName(joined.km, dist)].filter(Boolean).join(' · ')}</Text>
          </Animated.View>
        ) : <Answer item={item} onJoin={onJoin} />}
      </View>
    </View>
  )
}

const JOINED_MS = 3000
/** On Home, over the countdown. A race I say yes to keeps its card until the answer is there (the list drops it earlier) and then shows
 *  the days to go for a moment; the countdown has it from then on. */
export function RaceInvites() {
  const list = useInvited()
  const [held, setHeld] = useState<{ item: Invited; km: number | null; in: boolean } | null>(null)
  useEffect(() => {
    if (!held?.in) return
    const t = setTimeout(() => setHeld(null), JOINED_MS)
    return () => clearTimeout(t)
  }, [held])
  const all = held && !list.some(i => i.entry === held.item.entry) ? [held.item, ...list] : list
  return (
    <>
      {all.map(i => (
        <Animated.View key={i.entry} exiting={FadeOut.duration(250)}>
          <InviteCard item={i} joined={held?.in && held.item.entry === i.entry ? held : undefined}
            onJoin={(step, km) => setHeld(step === 'failed' ? null : { item: i, km, in: step === 'in' })} />
        </Animated.View>
      ))}
    </>
  )
}

const s = StyleSheet.create({
  card:    { ...shape.card, padding: 0, overflow: 'hidden' },
  text:    { gap: 2, padding: 16, paddingBottom: 0 },
  foot:    { padding: 16, paddingTop: 12 },
  busy:    { opacity: 0.4 },
  ask:     { gap: 10 },
  head:    { flexDirection: 'row', alignItems: 'center', gap: 12 },
  joined:  { alignItems: 'center', gap: 2 },
  days:    { ...font.hero, color: palette.runningStrong },
})
