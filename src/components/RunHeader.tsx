// RA-70: the top of a run: its photo (else its map) across the whole screen, fading into the page, with the numbers on it.
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg'
import type { Pt } from '../routes/route'
import { font, palette, shape } from '../utils/tokens'
import { PersonBones } from './Person'
import { PhotoView } from './PhotoView'
import { RouteMap } from './RouteMap'
import { RunPhoto } from './RunPhoto'
import { Bone, Skeleton } from './Skeleton'

const RAMP = 44   // pt above the numbers in which the picture fades
const Fade = ({ id, height, stops, style }: { id: string; height: number; stops: readonly (readonly [at: number, opacity: number])[]; style: object }) => (
  <Svg width="100%" height={height} style={style} pointerEvents="none">
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        {stops.map(([at, opacity]) => <Stop key={at} offset={at} stopColor={palette.page} stopOpacity={opacity} />)}
      </LinearGradient>
    </Defs>
    <Rect width="100%" height={height} fill={`url(#${id})`} />
  </Svg>
)

/** Goes first in a scroll view with contentContainerStyle { ...shape.content, paddingTop: 12 }: the margins undo that padding
 *  and the room iOS leaves for the see-through bar. */
export function RunHeader({ photo, route, picture, color, title, sub, distance, stats, onMap }: {
  photo: string | null | undefined; route: Pt[] | null; picture: string; color: string
  title?: string; sub: string; distance: string; stats: [string, string][]; onMap?: () => void
}) {
  const { width } = useWindowDimensions()
  const bar = useHeaderHeight()
  const [whole, setWhole] = useState(false)
  const height = Math.round(width * 1.35)
  const [num, unit] = distance.split(' ')
  const [words, setWords] = useState(116)   // the height of the numbers: only what is under them is covered (Bar, 2027-01-02)
  const fade = words + RAMP
  return (
    <View style={{ width, height, marginHorizontal: -16, marginTop: -(bar + 12) }}>
      <Pressable style={StyleSheet.absoluteFill} onPress={photo ? () => setWhole(true) : onMap}
        accessibilityRole="button" accessibilityLabel={photo ? 'Run photo' : 'Route map'}>
        {photo ? <RunPhoto path={photo} style={StyleSheet.absoluteFill} />
          : <RouteMap runId={picture} route={route} color={color} width={width} height={height} radius={0} top={bar} bottom={height * 0.3} detail draw />}
      </Pressable>
      <Fade id="runTop" height={bar} stops={[[0, 0.55], [1, 0]]} style={s.top} />
      <Fade id="runBottom" height={fade} stops={[[0, 0], [RAMP / fade, 0.68], [0.8, 0.9], [1, 1]]} style={s.bottom} />
      <View style={s.words} pointerEvents="none" onLayout={e => setWords(Math.round(e.nativeEvent.layout.height))}>
        <Text style={[font.support, s.ink]} numberOfLines={1}>{title ? `${title} · ${sub}` : sub}</Text>
        <Text style={font.hero}>{num} <Text style={[font.support, s.ink]}>{unit}</Text></Text>
        <View style={s.stats}>
          {stats.map(([k, v]) => (
            <View key={k} style={s.stat}>
              <Text style={[font.caption, s.ink]} numberOfLines={1}>{k}</Text>
              <Text style={font.stat} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{v}</Text>
            </View>
          ))}
        </View>
      </View>
      {photo && (
        <PhotoView visible={whole} onClose={() => setWhole(false)}><RunPhoto path={photo} style={s.full} contentFit="contain" /></PhotoView>
      )}
    </View>
  )
}

/** A run screen while the run loads (RA-87): the header, then the person (`named`, a friend's) or the tiles (a trainee's), and the details. */
export function RunScreenBones({ named }: { named?: boolean }) {
  const { width } = useWindowDimensions()
  const bar = useHeaderHeight()
  const height = Math.round(width * 1.35)
  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.page} contentInsetAdjustmentBehavior="automatic" scrollEnabled={false}>
      <Skeleton style={s.bones}>
        <View style={{ width, height, marginHorizontal: -16, marginTop: -(bar + 12) }}>
          <Bone h={Math.round(height * 0.62)} r={0} />
          <View style={s.words}>
            <Bone text={font.support} w={190} />
            <Bone text={font.hero} w={150} />
            <View style={s.stats}>
              {[0, 1, 2].map(i => <View key={i} style={s.stat}><Bone text={font.caption} w={50} /><Bone text={font.stat} w={76} /></View>)}
            </View>
          </View>
        </View>
        {named ? (
          <PersonBones sub={false} />
        ) : (
          <View style={s.tiles}>{[0, 1, 2].map(i => <View key={i} style={s.tile}><Bone w={16} h={16} r={8} /><Bone text={font.caption} w={40} /><Bone text={font.support} w={64} /></View>)}</View>
        )}
        <View style={s.details}>
          {[0, 1, 2].map(g => <View key={g} style={{ gap: 8 }}><Bone text={font.bodyStrong} w={110} /><View style={s.stats}>{[0, 1, 2].map(i => <View key={i} style={s.fact}><Bone text={font.caption} w={60} /><Bone text={font.bodyStrong} w={70} /></View>)}</View></View>)}
        </View>
      </Skeleton>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  top:    { position: 'absolute', top: 0, left: 0 },
  bottom: { position: 'absolute', bottom: 0, left: 0 },
  words:  { position: 'absolute', left: 16, right: 16, bottom: 4, alignItems: 'center', gap: 4 },
  ink:    { color: palette.ink },
  stats:  { flexDirection: 'row', alignSelf: 'stretch', gap: 8 },
  stat:   { flex: 1, alignItems: 'center', gap: 2 },
  page:   { ...shape.content, paddingTop: 12 },   // as the run screens
  bones:  { gap: 12 },
  tiles:  { flexDirection: 'row', gap: 8 },
  tile:   { ...shape.card, flex: 1, padding: 12, gap: 2 },
  details: { ...shape.card, gap: 16 },
  fact:   { flex: 1, gap: 2 },
  full:   { flex: 1, backgroundColor: palette.ink },
})
