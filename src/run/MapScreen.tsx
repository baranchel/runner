// The live map of a run: Apple Maps, full screen, with the route on it. Own runs, a trainee's and (simple) a friend's.
// One tap = buttons (satellite, replay, whole route); set once = the menu in the bar (spec 2026-12-18-map-features).
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, type IconName } from '../components/Icon'
import { LiveMap, type LiveMapRef, type Phase, type Piece } from '../components/LiveMap'
import { nextSpeed, readOptions, saveOptions, type MapOptions } from '../routes/mapOptions'
import { FINE, simplify, type Pt } from '../routes/route'
import type { Timed } from '../routes/timed'
import { atSec, endOf, follow, grabbed, hrAt, markers, paceAt, paceShades, slice, toTrack, type Held } from '../routes/track'
import { useUnits } from '../store/useProfileStore'
import type { Run } from '../types'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { font, paceColors, palette, shape } from '../utils/tokens'
import { fastestSplit, miToKm, splitsIn } from '../utils/units'

const REPLAY_MS = 30_000   // at speed 1
const MAX_FRAME_MS = 100   // after a hiccup the replay goes on instead of jumping ahead
const NONE: Pt[] = []

/** `line`: the saved route; `timed`: the sharper one with times, for everything beyond the plain line.
 *  simple = a friend's run: move, zoom and satellite only. Without a track everything else is off. */
export function MapScreen({ run, color, title, line, timed, simple = false }: {
  run?: Run; color: string; title: string; line: Pt[] | null; timed: Timed | null; simple?: boolean
}) {
  const bottom = useSafeAreaInsets().bottom
  const { dist } = useUnits()
  const map = useRef<LiveMapRef>(null)
  const splits = run && splitsIn(run, dist)
  const track = useMemo(() => (!simple && timed && splits ? toTrack(timed.fixes, splits, timed.sec) : null), [simple, timed, splits])

  const [options, setOptions] = useState<MapOptions>(readOptions)
  const change = useCallback((o: Partial<MapOptions>) => setOptions(old => ({ ...old, ...o })), [])
  useEffect(() => { saveOptions(options) }, [options])

  const route = timed?.line ?? line
  const best = useMemo(() => (run ? fastestSplit(run, dist) : null), [run, dist])
  const shades = useMemo(() => (track && options.line === 'pace' ? paceShades(track) : null), [track, options.line])
  const fastest = track && options.line === 'fastest' ? best : null
  const pieces = useMemo((): Piece[] => {
    if (!route) return []
    const part = (from: number, to: number) => simplify(slice(track!, from, to), FINE)
    if (shades) return shades.pieces.map(p => ({ line: part(p.from, p.to), color: paceColors[p.shade] }))
    if (fastest) return [{ line: route, color: palette.inkTertiary }, { line: part(fastest.from, fastest.to), color: palette.running }]
    return [{ line: route, color }]
  }, [route, track, shades, fastest, color])
  const mile = dist === 'mi' && !!run?.splitsMi?.length
  const marks = useMemo(() => (track && options.marks ? markers(track, mile ? miToKm(1) : 1).map((m): Pt => [m.x, m.y]) : NONE), [track, options.marks, mile])

  // The dot and the box: one moment of the run, from a held finger or the replay
  const [shown, setShown] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const show = useCallback((sec: number | null) => {
    setShown(sec)
    map.current?.dot(sec == null || !track ? null : atSec(track, sec))
  }, [track])
  const words = (sec: number) => {
    const p = atSec(track!, sec), hr = hrAt(run?.hrCurve ?? null, track!, sec)
    return [fmtDistance(p.km, dist), fmtMMSS(sec), fmtPace(paceAt(track!, p.km), dist), ...(hr ? [`${hr} bpm`] : [])]
  }

  const held = useRef<Held | null>(null)
  const lastSec = useRef<number | null>(null)   // holding the same spot again shows the next pass
  const hold = useRef((_phase: Phase, _x: number, _y: number, _tol: number) => {})
  hold.current = (phase, x, y, tol) => {
    if (phase === 'release') held.current = null
    if (!track || playing) return   // the replay uses the same dot and box
    if (phase === 'grab') {
      const sec = grabbed(track, x, y, tol, lastSec.current)
      held.current = sec == null ? null : { sec, dir: 1, x, y }
      if (sec != null) AccessibilityInfo.announceForAccessibility(words(sec).join(', '))
    } else if (held.current) held.current = follow(track, held.current, x, y, tol)
    if (held.current) lastSec.current = held.current.sec
    show(held.current?.sec ?? null)
  }
  const onHold = useCallback((phase: Phase, x: number, y: number, tol: number) => hold.current(phase, x, y, tol), [])   // stable: the map is a memo

  const speed = useRef(options.speed)   // read on every frame: a new speed goes on from where the dot is
  speed.current = options.speed
  useEffect(() => {
    if (!playing || !track) return
    const end = endOf(track).sec
    let frame = 0, text = 0, last = performance.now(), done = 0   // done = share of the run
    const step = (now: number) => {
      done = Math.min(1, done + Math.min(MAX_FRAME_MS, Math.max(0, now - last)) * speed.current / REPLAY_MS)
      last = now
      const sec = done * end
      map.current?.dot(atSec(track, sec))
      if (now - text > 100) { text = now; setShown(sec) }   // the numbers are readable at 10 a second
      if (done < 1) { frame = requestAnimationFrame(step); return }
      setPlaying(false)
      show(null)   // nothing would hide it any more
    }
    map.current?.fit()
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, track, show])
  const replay = () => { show(null); setPlaying(!playing) }

  const unit = mile ? 'mile' : 'km'
  return (
    <View style={s.screen}>
      <Bar title={title} simple={simple} options={options} change={change} ready={!!track} fastest={!!best} mile={mile} />

      {route && <LiveMap ref={map} route={route} pieces={pieces} marks={marks} satellite={options.satellite}
        hold={options.hold && !!track && !playing} onHold={onHold} />}

      <View style={[s.left, { bottom: bottom + 16 }]} pointerEvents="none">
        {track && shown != null && (
          <View style={s.box}>
            <Text style={font.bodyStrong}>{words(shown)[0]}</Text>
            <Text style={s.small}>{words(shown).slice(1).join(' · ')}</Text>
          </View>
        )}
        {shades && (
          <View style={[s.box, s.legend]} accessible accessibilityLabel={`Pace colours, light is slower: ${fmtPace(shades.slow, dist)}, dark is faster: ${fmtPace(shades.fast, dist)}`}>
            <Text style={s.small}>{fmtPace(shades.slow, dist)}</Text>
            {paceColors.map(c => <View key={c} style={[s.shade, { backgroundColor: c }]} />)}
            <Text style={s.small}>{fmtPace(shades.fast, dist)}</Text>
          </View>
        )}
        {fastest && <View style={s.box}><Text style={s.small}>{`Fastest ${unit}: ${unit} ${fastest.n}, ${fmtPace(fastest.pace, dist)}`}</Text></View>}
      </View>

      <View style={[s.right, { bottom: bottom + 16 }]}>
        {!simple && <Round text={`${options.speed}×`} label={`Replay speed, ${options.speed} times`} disabled={!track} onPress={() => change({ speed: nextSpeed(options.speed) })} />}
        <Round icon="globe" label="Satellite" on={options.satellite} onPress={() => change({ satellite: !options.satellite })} />
        {!simple && <Round icon={playing ? 'stop.fill' : 'play.fill'} label={playing ? 'Stop replay' : 'Replay'} on={playing} disabled={!track} onPress={replay} />}
        <Round icon="arrow.down.right.and.arrow.up.left" label="Show whole route" onPress={() => map.current?.fit()} />
      </View>
    </View>
  )
}

/** memo: it must not go through the navigator again for every number of the replay. */
const Bar = memo(function Bar({ title, simple, options, change, ready, fastest, mile }: {
  title: string; simple: boolean; options: MapOptions; change(o: Partial<MapOptions>): void; ready: boolean; fastest: boolean; mile: boolean
}) {
  const router = useRouter()
  return (
    <>
      <Stack.Screen options={{ title }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
      </Stack.Toolbar>
      {!simple && <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="slider.horizontal.3" accessibilityLabel="Map settings">
          <Stack.Toolbar.Menu inline title="Route colour">
            <Stack.Toolbar.MenuAction isOn={options.line === 'type'} onPress={() => change({ line: 'type' })}>Run type</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.line === 'pace'} disabled={!ready} onPress={() => change({ line: 'pace' })}>Pace</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.line === 'fastest'} disabled={!ready || !fastest} onPress={() => change({ line: 'fastest' })}>{mile ? 'Fastest mile' : 'Fastest km'}</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.Menu inline title="Show">
            <Stack.Toolbar.MenuAction isOn={options.marks} disabled={!ready} onPress={() => change({ marks: !options.marks })}>{mile ? 'Mile markers' : 'Km markers'}</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.hold} disabled={!ready} onPress={() => change({ hold: !options.hold })}>Hold for details</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>}
    </>
  )
})

function Round({ icon, text, label, on, disabled = false, onPress }: { icon?: IconName; text?: string; label: string; on?: boolean; disabled?: boolean; onPress(): void }) {
  const color = disabled ? palette.inkQuaternary : on ? palette.card : palette.ink
  return (
    <GlassView style={[s.round, !isLiquidGlassAvailable() && s.flat]} glassEffectStyle="regular" colorScheme="light">
      <TouchableOpacity style={[s.button, on && s.on]} disabled={disabled} onPress={onPress}
        accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: !!on }}>
        {icon && <Icon name={icon} size={18} weight="semibold" color={color} />}
        {text && <Text style={[s.roundText, { color }]}>{text}</Text>}
      </TouchableOpacity>
    </GlassView>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.fillSoft },
  right:  { position: 'absolute', right: 16, gap: 12 },
  left:   { position: 'absolute', left: 16, right: 80, gap: 8, alignItems: 'flex-start' },   // clear of the buttons
  box:    { ...shape.card, paddingVertical: 8, paddingHorizontal: 12, gap: 2 },
  small:  { ...font.caption, color: palette.ink },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  shade:  { width: 14, height: 8, borderRadius: 2 },
  round:  { borderRadius: 24 },
  flat:   { backgroundColor: palette.card },   // before iOS 26
  button: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  on:     { backgroundColor: palette.ink },
  roundText: font.bodyStrong,
})
