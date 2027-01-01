// One run of a friend, in the feed and on their page (there without the name). Only what they share: the basics, and the type, map and photo if shared.
import { useMemo } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { FeedItem } from '../friends/friends'
import { theirPicture } from '../routes/picture'
import { asLine } from '../routes/timed'
import { useUnits } from '../store/useProfileStore'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { font, palette, runTypeColor, shape } from '../utils/tokens'
import { WideMap } from './MapCard'
import { PersonBones, PersonRow } from './Person'
import { Reactions } from './Reactions'
import { RunPhoto } from './RunPhoto'
import { Bone } from './Skeleton'
import { Treadmill } from './Treadmill'

export function FriendRunCard({ item, onKudos, named }: { item: FeedItem; onKudos: () => void; named?: boolean }) {
  const router = useRouter()
  const { dist } = useUnits()
  const type = item.typeName
    ? <><Text style={{ color: item.typeHue != null ? runTypeColor(item.typeHue) : palette.inkQuaternary }}>● </Text>{item.typeName}</>
    : null
  const route = useMemo(() => asLine(item.route), [item.route])
  const open = () => router.push(`/friend-run/${item.owner}/${item.id}`)
  return (
    // accessible={false}: as one element it would hide the name and the buttons from VoiceOver; there the numbers open the run
    <TouchableOpacity style={s.card} activeOpacity={0.7} onPress={open} accessible={false}>
      {named ? (
        <TouchableOpacity style={s.who} activeOpacity={0.6} accessibilityRole="button" accessibilityHint="Opens their page"
          onPress={() => router.push({ pathname: '/person/[id]', params: { id: item.owner, name: item.person.name, photo: item.person.photo ?? '', username: item.person.username ?? '' } })}>
          <PersonRow name={item.person.name} photo={item.person.photo} sub={type} />
        </TouchableOpacity>
      ) : type && <Text style={font.caption}>{type}</Text>}
      {item.photo ? <RunPhoto path={item.photo} style={{ height: 140, borderRadius: 10 }} /> : <>
        {route && <WideMap picture={theirPicture(item.owner, item.id)} route={route} color={item.typeHue != null ? runTypeColor(item.typeHue) : palette.running} height={140} radius={10} />}
        {!route && item.indoor && <Treadmill height={100} />}
      </>}
      <TouchableOpacity style={s.numbers} activeOpacity={0.7} onPress={open} accessibilityRole="button" accessibilityHint="Opens the run">
        <Text style={font.number}>{fmtDistance(item.distanceKm, dist)}</Text>
        <Text style={font.support}>{[fmtMMSS(item.timeSec), item.distanceKm > 0 && fmtPace(item.timeSec / item.distanceKm, dist)].filter(Boolean).join('  ·  ')}</Text>
      </TouchableOpacity>
      <Reactions item={item} onKudos={onKudos} />
    </TouchableOpacity>
  )
}

/** The card while it loads (RA-87), as a run with a map. */
export function FriendRunBones({ named }: { named?: boolean }) {
  return (
    <View style={s.card}>
      {named ? <PersonBones style={s.who} /> : <Bone text={font.caption} w={90} />}
      <Bone h={140} r={10} />
      <View style={s.numbers}><Bone text={font.number} w={130} /><Bone text={font.support} w={170} /></View>
      <View style={s.who}><Bone w={64} h={20} /></View>
    </View>
  )
}

const s = StyleSheet.create({
  card:    { ...shape.card, gap: 10, paddingBottom: 4 },   // the buttons bring their own space below
  who:     { minHeight: 44, justifyContent: 'center' },
  numbers: { gap: 2 },
})
