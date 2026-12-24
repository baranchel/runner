// Apple Maps with a route on it (modules/route-map, LiveMapView.swift). Renders nothing in Expo Go.
import { memo, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { StyleSheet, type ViewProps } from 'react-native'
import { requireNativeView } from 'expo'
import { hasLiveMap } from '../routes/picture'
import { WORLD, type Pt } from '../routes/route'
import { palette } from '../utils/tokens'

export interface Piece { line: Pt[]; color: string }
export interface LiveMapRef { fit(): void; dot(at: { x: number; y: number } | null): void }
interface NativeRef { fit(): Promise<void>; moveDot(at: number[]): Promise<void> }
export type Phase = 'grab' | 'move' | 'release'
type Hold = { phase: Phase; x: number; y: number; tol: number }
const HOLD_SEC = 0.2, FINGER = 24   // how long to hold; pt beside the route that still count
type Props = ViewProps & {
  ref?: Ref<NativeRef>; points: number[]; pieces: number[][]; colors: string[]; marks: number[]
  startColor: string; endColor: string; satellite: boolean
  hold: boolean; holdSec: number; finger: number; onHold(e: { nativeEvent: Hold }): void
}
const Native = hasLiveMap ? requireNativeView<Props>('RouteMap') : null
const flat = (pts: readonly Pt[]) => pts.flatMap(([x, y]) => [x / WORLD, y / WORLD])
const quiet = () => {}   // a call that arrives while the screen closes

/** `onHold`: a finger held on the route and slid along it, in WORLD units; the map stands still meanwhile. `hold` = switched on. memo: the box above the map changes many times a second during a replay. */
export const LiveMap = memo(function LiveMap({ ref, route, pieces, marks, satellite, hold, onHold }: {
  ref?: Ref<LiveMapRef>; route: Pt[]; pieces: Piece[]; marks: Pt[]; satellite: boolean
  hold: boolean; onHold(phase: Phase, x: number, y: number, tol: number): void
}) {
  const native = useRef<NativeRef>(null)
  useImperativeHandle(ref, () => ({
    fit: () => { native.current?.fit().catch(quiet) },
    dot: at => { native.current?.moveDot(at ? [at.x / WORLD, at.y / WORLD] : []).catch(quiet) },
  }), [])
  const points = useMemo(() => flat(route), [route])
  const lines = useMemo(() => pieces.map(p => flat(p.line)), [pieces])
  const colors = useMemo(() => pieces.map(p => p.color), [pieces])
  const numbers = useMemo(() => flat(marks), [marks])
  return Native && (
    <Native
      ref={native} style={StyleSheet.absoluteFill} points={points} pieces={lines} colors={colors} marks={numbers} satellite={satellite}
      startColor={palette.routeStart} endColor={palette.routeEnd}
      hold={hold} holdSec={HOLD_SEC} finger={FINGER}
      onHold={({ nativeEvent: e }) => onHold(e.phase, e.x * WORLD, e.y * WORLD, e.tol * WORLD)}
    />
  )
})
