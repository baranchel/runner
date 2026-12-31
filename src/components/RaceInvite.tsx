// RA-68: a race friends added me to, with the answer. On Home, on its day and in its month in the calendar.
import { useState } from 'react'
import { ActionSheetIOS, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { names } from '../friends/friends'
import { distName, type Invited } from '../races/races'
import { useUnits } from '../store/useProfileStore'
import { useInvited, useRaceStore } from '../store/useRaceStore'
import { fmtDateFull } from '../utils/format'
import { tapFeel } from '../utils/haptics'
import { font, shape } from '../utils/tokens'
import { distIn, parseDist, type DistUnit } from '../utils/units'
import { Link, Primary } from './RaceCard'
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

/** Sends the answer and says so when it didn't work. */
export async function answerInvite(item: Invited, yes: boolean, km: number | null): Promise<void> {
  const res = await useRaceStore.getState().answer(item.entry, yes, km)
  if (!res) return Alert.alert("Couldn't save", 'Check your connection and try again.')
  if (res === 'gone') return Alert.alert('Not there any more', `${item.people[0].name.split(' ')[0]} removed this race.`)
  if (res === 'in') tapFeel()
}

/** I'm in / No thanks, one answer at a time. */
export function Answer({ item }: { item: Invited }) {
  const { dist } = useUnits()
  const [busy, setBusy] = useState(false)
  const send = async (yes: boolean, km: number | null) => {
    setBusy(true)
    await answerInvite(item, yes, km)
    setBusy(false)
  }
  return (
    <View style={[s.actions, busy && { opacity: 0.4 }]} pointerEvents={busy ? 'none' : 'auto'}>
      <Primary label="I'm in" onPress={() => askDistance(item, dist, km => send(true, km))} />
      <Link label="No thanks" onPress={() => send(false, null)} />
    </View>
  )
}

export function InviteCard({ item }: { item: Invited }) {
  const router = useRouter(), { race } = item
  const place = [item.city, race?.country_name].filter(Boolean).join(', ')
  return (
    <View style={s.card}>
      {/* a race by hand has no page until it is mine */}
      <TouchableOpacity disabled={!race} activeOpacity={0.85} onPress={() => router.push(`/race/${race!.id}`)} accessibilityRole={race ? 'button' : undefined} accessibilityHint={race ? 'Opens the race' : undefined}>
        <RacePicture race={race} code={item.code} height={110} />
        <View style={s.text}>
          <Text style={font.support}>{names(item.people)} added you to a race</Text>
          <Text style={font.section}>{item.name}</Text>
          <Text style={font.support}>{[fmtDateFull(item.date), place, item.start].filter(Boolean).join(' · ')}</Text>
          {race && !race.confirmed && <Text style={font.caption}>Date not confirmed yet</Text>}
        </View>
      </TouchableOpacity>
      <View style={s.foot}><Answer item={item} /></View>
    </View>
  )
}

/** On Home, over the countdown. */
export const RaceInvites = () => <>{useInvited().map(i => <InviteCard key={i.entry} item={i} />)}</>

const s = StyleSheet.create({
  card:    { ...shape.card, padding: 0, overflow: 'hidden' },
  text:    { gap: 2, padding: 16, paddingBottom: 0 },
  foot:    { padding: 16, paddingTop: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
})
