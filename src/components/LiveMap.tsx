// Apple Maps with a route on it (modules/route-map, LiveMapView.swift). Renders nothing in Expo Go.
import { useMemo, type Ref } from 'react'
import { StyleSheet, type ViewProps } from 'react-native'
import { requireNativeView } from 'expo'
import { hasLiveMap } from '../routes/picture'
import { WORLD, type Pt } from '../routes/route'

export interface LiveMapRef { fit(): Promise<void> }
type Props = ViewProps & { ref?: Ref<LiveMapRef>; points: number[]; color: string }
const Native = hasLiveMap ? requireNativeView<Props>('RouteMap') : null

export function LiveMap({ ref, route, color }: { ref?: Ref<LiveMapRef>; route: Pt[]; color: string }) {
  const points = useMemo(() => route.flatMap(([x, y]) => [x / WORLD, y / WORLD]), [route])
  return Native && <Native ref={ref} style={StyleSheet.absoluteFill} points={points} color={color} />
}
