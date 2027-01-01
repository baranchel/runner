// RA-70: the top of a run: its photo (else its map) across the whole screen, fading into the page, with the numbers on it.
import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg'
import type { Pt } from '../routes/route'
import { font, palette } from '../utils/tokens'
import { RouteMap } from './RouteMap'
import { RunPhoto } from './RunPhoto'

const Fade = ({ id, height, from, to, style }: { id: string; height: number; from: number; to: number; style: object }) => (
  <Svg width="100%" height={height} style={style} pointerEvents="none">
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={palette.page} stopOpacity={from} />
        <Stop offset="0.45" stopColor={palette.page} stopOpacity={to === 1 ? 0.9 : from * 0.55} />
        <Stop offset="1" stopColor={palette.page} stopOpacity={to} />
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
  return (
    <View style={{ width, height, marginHorizontal: -16, marginTop: -(bar + 12) }}>
      <Pressable style={StyleSheet.absoluteFill} onPress={photo ? () => setWhole(true) : onMap}
        accessibilityRole="button" accessibilityLabel={photo ? 'Run photo' : 'Route map'}>
        {photo ? <RunPhoto path={photo} style={StyleSheet.absoluteFill} />
          : <RouteMap runId={picture} route={route} color={color} width={width} height={height} radius={0} top={bar} bottom={height * 0.45} detail />}
      </Pressable>
      <Fade id="runTop" height={bar} from={0.7} to={0} style={s.top} />
      <Fade id="runBottom" height={Math.round(height * 0.55)} from={0} to={1} style={s.bottom} />
      <View style={s.words} pointerEvents="none">
        <Text style={[font.support, s.ink]} numberOfLines={1}>{title ? `${title} · ${sub}` : sub}</Text>
        <Text style={font.hero}>{num} <Text style={font.support}>{unit}</Text></Text>
        <View style={s.stats}>
          {stats.map(([k, v]) => (
            <View key={k} style={s.stat}>
              <Text style={font.caption} numberOfLines={1}>{k}</Text>
              <Text style={font.stat} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{v}</Text>
            </View>
          ))}
        </View>
      </View>
      {photo && (
        <Modal visible={whole} animationType="fade" onRequestClose={() => setWhole(false)}>
          <Pressable style={s.whole} onPress={() => setWhole(false)} accessibilityRole="button" accessibilityLabel="Close photo">
            <RunPhoto path={photo} style={s.full} contentFit="contain" />
          </Pressable>
        </Modal>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  top:    { position: 'absolute', top: 0, left: 0 },
  bottom: { position: 'absolute', bottom: 0, left: 0 },
  words:  { position: 'absolute', left: 16, right: 16, bottom: 4, alignItems: 'center', gap: 4 },
  ink:    { color: palette.ink },
  stats:  { flexDirection: 'row', alignSelf: 'stretch', gap: 8 },
  stat:   { flex: 1, alignItems: 'center', gap: 2 },
  whole:  { flex: 1, backgroundColor: palette.ink },
  full:   { flex: 1, backgroundColor: palette.ink },
})
