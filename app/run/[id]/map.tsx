// The live map of one of the user's own runs: Apple Maps, full screen, with the route on it.
// One tap = buttons (satellite, replay, whole route); set once = the menu in the bar (spec 2026-12-18-map-features).
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, type IconName } from '../../../src/components/Icon'
import { LiveMap, type LiveMapRef, type Piece } from '../../../src/components/LiveMap'
import { nextSpeed, readOptions, saveOptions, type MapOptions } from '../../../src/routes/mapOptions'
import { fineRoute } from '../../../src/routes/readRoutes'
import { FINE, simplify, type Pt } from '../../../src/routes/route'
import { atSec, endOf, hrAt, markers, paceAt, paceShades, slice, tapped, toTrack } from '../../../src/routes/track'
import { usePlace } from '../../../src/routes/usePlace'
import { useRoute } from '../../../src/routes/useRoute'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { fmtDistance, fmtMMSS, fmtPace } from '../../../src/utils/format'
import { font, paceColors, palette, runTypeColor, shape } from '../../../src/utils/tokens'
import { fastestSplit, miToKm, splitsIn } from '../../../src/utils/units'

const REPLAY_MS = 30_000   // at speed 1
const MAX_FRAME_MS = 100   // away from the app: the replay waits instead of jumping ahead
const NONE: Pt[] = []

export default function RunMap() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const bottom = useSafeAreaInsets().bottom
  const { dist } = useUnits()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const type = useTypeMap()[run?.typeId ?? '']
  const color = type ? runTypeColor(type.hue) : palette.inkQuaternary
  const saved = useRoute(id)
  const place = usePlace(id, saved)
  const map = useRef<LiveMapRef>(null)

  // The saved line is simplified for small pictures and has no times: read the whole route again.
  const [fine, setFine] = useState<Awaited<ReturnType<typeof fineRoute>>>(null)
  const uuid = run?.healthkitUuid
  useEffect(() => {
    if (!uuid) return
    let on = true
    fineRoute(uuid).then(r => { if (on && r) setFine(r) })
    return () => { on = false }
  }, [uuid])
  const splits = run && splitsIn(run, dist)
  const track = useMemo(() => (fine && splits ? toTrack(fine.fixes, splits, fine.sec) : null), [fine, splits])

  const [options, setOptions] = useState<MapOptions>(readOptions)
  const change = useCallback((o: Partial<MapOptions>) => setOptions(old => ({ ...old, ...o })), [])
  useEffect(() => { saveOptions(options) }, [options])

  const route = fine?.line ?? saved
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

  // The dot and the box: one moment of the run, from a tap or the replay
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

  const tap = useRef((_x: number, _y: number, _tol: number) => {})
  tap.current = (x, y, tol) => {
    if (!track || !options.tap || playing) return   // the replay uses the same dot and box
    const sec = tapped(track, x, y, tol, shown)
    show(sec)
    if (sec != null) AccessibilityInfo.announceForAccessibility(words(sec).join(', '))
  }
  const onPick = useCallback((x: number, y: number, tol: number) => tap.current(x, y, tol), [])   // stable: the map is a memo

  const keepDot = useRef(options.tap)
  keepDot.current = options.tap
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
      show(keepDot.current ? end : null)
    }
    map.current?.fit()
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, track, show])
  useEffect(() => { if (!options.tap && !playing) show(null) }, [options.tap])   // switched off: an open box goes; the replay ends by itself
  const replay = () => { show(null); setPlaying(!playing) }

  const unit = mile ? 'mile' : 'km'
  return (
    <View style={s.screen}>
      <Bar title={place || 'Route'} options={options} change={change} ready={!!track} fastest={!!best} mile={mile} />

      {route && <LiveMap ref={map} route={route} pieces={pieces} marks={marks} satellite={options.satellite} onPick={onPick} />}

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
        <Round text={`${options.speed}×`} label={`Replay speed, ${options.speed} times`} disabled={!track} onPress={() => change({ speed: nextSpeed(options.speed) })} />
        <Round icon="globe" label="Satellite" on={options.satellite} onPress={() => change({ satellite: !options.satellite })} />
        <Round icon={playing ? 'stop.fill' : 'play.fill'} label={playing ? 'Stop replay' : 'Replay'} on={playing} disabled={!track} onPress={replay} />
        <Round icon="arrow.down.right.and.arrow.up.left" label="Show whole route" onPress={() => map.current?.fit()} />
      </View>
    </View>
  )
}

/** memo: it must not go through the navigator again for every number of the replay. */
const Bar = memo(function Bar({ title, options, change, ready, fastest, mile }: {
  title: string; options: MapOptions; change(o: Partial<MapOptions>): void; ready: boolean; fastest: boolean; mile: boolean
}) {
  const router = useRouter()
  return (
    <>
      <Stack.Screen options={{ title }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="slider.horizontal.3" accessibilityLabel="Map settings">
          <Stack.Toolbar.Menu inline title="Route colour">
            <Stack.Toolbar.MenuAction isOn={options.line === 'type'} onPress={() => change({ line: 'type' })}>Run type</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.line === 'pace'} disabled={!ready} onPress={() => change({ line: 'pace' })}>Pace</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.line === 'fastest'} disabled={!ready || !fastest} onPress={() => change({ line: 'fastest' })}>{mile ? 'Fastest mile' : 'Fastest km'}</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.Menu inline title="Show">
            <Stack.Toolbar.MenuAction isOn={options.marks} disabled={!ready} onPress={() => change({ marks: !options.marks })}>{mile ? 'Mile markers' : 'Km markers'}</Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction isOn={options.tap} disabled={!ready} onPress={() => change({ tap: !options.tap })}>Tap for details</Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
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
