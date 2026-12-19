// The still map of a run in a card. A live map here would catch the finger that scrolls the page. Tap → live map.
import { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { hasLiveMap } from '../routes/picture'
import type { Pt } from '../routes/route'
import { font, palette, shape } from '../utils/tokens'
import { RouteMap } from './RouteMap'

/** `picture`: the name its street picture is kept under: the run's id, or theirPicture() for someone else's run. */
export function MapCard({ picture, route, color, place, onPress }: { picture: string; route: Pt[]; color: string; place?: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.8} disabled={!hasLiveMap} onPress={onPress}
      accessibilityRole="button" accessibilityLabel={place ? `Route map, ${place}` : 'Route map'}>
      <WideMap picture={picture} route={route} color={color} height={200} />
      {place ? <Text style={s.place} numberOfLines={1}>{place}</Text> : null}
    </TouchableOpacity>
  )
}

/** A map as wide as the place it is in. */
export function WideMap({ picture, route, color, height, radius = 0 }: { picture: string; route: Pt[]; color: string; height: number; radius?: number }) {
  const [width, setWidth] = useState(0)
  return (
    <View style={{ height }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <RouteMap runId={picture} route={route} color={color} width={width} height={height} radius={radius} detail />}
    </View>
  )
}

const s = StyleSheet.create({
  card:  { ...shape.card, padding: 0, overflow: 'hidden' },
  place: { ...font.support, color: palette.ink, paddingVertical: 12, paddingHorizontal: 16 },
})
