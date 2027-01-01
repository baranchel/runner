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
import { Facts } from './ui'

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
      <TouchableOpacity activeOpacity={0.7} onPress={open} accessibilityRole="button" accessibilityHint="Opens the run">
        <Facts list={[['Distance', fmtDistance(item.distanceKm, dist)], ['Time', fmtMMSS(item.timeSec)], ...(item.distanceKm > 0 ? [['Pace', fmtPace(item.timeSec / item.distanceKm, dist)] as const] : [])]} />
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
      <View style={s.facts}>{[0, 1, 2].map(i => <View key={i} style={s.fact}><Bone text={font.caption} w={50} /><Bone text={font.bodyStrong} w={72} /></View>)}</View>
      <View style={s.who}><Bone w={64} h={20} /></View>
    </View>
  )
}

const s = StyleSheet.create({
  card:    { ...shape.card, gap: 10, paddingBottom: 4 },   // the buttons bring their own space below
  who:     { minHeight: 44, justifyContent: 'center' },
  facts:   { flexDirection: 'row', gap: 12 },   // as Facts
  fact:    { flex: 1, gap: 2 },
})
