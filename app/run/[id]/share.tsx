// Share one of the user's own runs (RA-62): Map, Sticker, Numbers or Video, then Copy, Save or the iPhone's share menu.
// Spec 2026-12-19-share-run. What they look like is src/share/scene.ts; the preview is the very file that is sent.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, Image, Linking, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import Animated, { runOnJS, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Circle, Svg } from 'react-native-svg'
import { Icon, type IconName } from '../../../src/components/Icon'
import { Segmented } from '../../../src/components/Segmented'
import { fineRoute } from '../../../src/routes/readRoutes'
import type { Timed } from '../../../src/routes/timed'
import { toTrack } from '../../../src/routes/track'
import { useRoute } from '../../../src/routes/useRoute'
import { mapScene, NO_TYPE, numbersOf, stickerScene, videoOf, type Scene } from '../../../src/share/scene'
import { cancelVideo, clearShare, copyPicture, saveToPhotos, sharePicture, shareVideo } from '../../../src/share/share'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { nextToMake, tilt } from '../../../src/utils/motion'
import { buttons, font, palette, runTypeColor, shape } from '../../../src/utils/tokens'
import { splitsIn } from '../../../src/utils/units'

type Kind = 'map' | 'sticker' | 'numbers' | 'video'
type Act = 'copy' | 'save' | 'more'
type Made = { file?: string; problem?: string }
const KINDS: { key: Kind; label: string }[] = [
  { key: 'map', label: 'Map' }, { key: 'sticker', label: 'Sticker' }, { key: 'numbers', label: 'Numbers' }, { key: 'video', label: 'Video' },
]
const NO_MAP = "The map couldn't be loaded. Check your connection and try again."
const DONE_MS = 2000

export default function ShareRun() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const bottom = useSafeAreaInsets().bottom
  const { dist } = useUnits()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const type = useTypeMap()[run?.typeId ?? '']
  const color = type ? runTypeColor(type.hue) : NO_TYPE
  const saved = useRoute(id)
  const [kind, setKind] = useState<Kind>(saved ? 'map' : 'numbers')
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null)   // what is left for the cards

  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    clearShare()
    return () => { gone.current = true; cancelVideo() }
  }, [])

  const [timed, setTimed] = useState<Timed | null | undefined>(undefined)   // undefined = still reading, null = no times
  const uuid = run?.healthkitUuid
  useEffect(() => {
    if (!uuid) { setTimed(null); return }
    let on = true
    fineRoute(uuid).then(t => { if (on) setTimed(t ?? null) })
    return () => { on = false }
  }, [uuid])
  const reading = timed === undefined
  const line = timed?.line ?? saved
  const track = useMemo(() => (run && timed ? toTrack(timed.fixes, splitsIn(run, dist), timed.sec) : null), [run, timed, dist])

  const scenes = useMemo(() => {
    if (!run) return null
    const route = reading ? null : line
    return { map: route && mapScene(run, route, color, dist), sticker: route && stickerScene(run, route, dist), numbers: stickerScene(run, null, dist) }
  }, [run, reading, line, color, dist])

  const [progress, setProgress] = useState<number | null>(null)     // null = no video is being made
  const making = progress != null

  // Video shows the Map picture. Kept per scene, so a changed run is drawn again.
  const sceneOf = (k: Kind) => scenes?.[k === 'video' ? 'map' : k] ?? null
  const scene = sceneOf(kind)
  const [made, setMade] = useState<ReadonlyMap<object, Made>>(new Map())
  const picture = scene ? made.get(scene) : undefined
  // The chosen card, then its neighbours, so that a swipe finds them ready. One map and one other picture at a time:
  // Apple's map can take long, and Sticker and Numbers don't need it.
  const next = (maps: boolean) => nextToMake<Scene>(KINDS.findIndex(k => k.key === kind), KINDS.map(k => { const c = sceneOf(k.key); return c && !!c.map === maps ? c : null }), made)
  const keep = (of: Scene, m: Made) => { if (!gone.current) setMade(old => new Map(old).set(of, m)) }
  useMaker(next(true), making, keep)
  useMaker(next(false), making, keep)
  const again = () => setMade(old => { const next = new Map(old); if (scene) next.delete(scene); return next })

  const video = useRef<{ of: object; file: string } | null>(null)   // made once while the page is open
  const cancelled = useRef(false)
  async function makeVideo(): Promise<string | null> {
    if (!run || !line || !track || !scene) return null
    if (video.current?.of === scene) return video.current.file
    cancelled.current = false
    setProgress(0)
    try {
      const file = await shareVideo(videoOf(run, line, track, color, dist), p => {
        if (cancelled.current || gone.current) cancelVideo()   // the first Cancel came before the video had started
        else setProgress(p)
      })
      if (cancelled.current || gone.current) return null
      if (file) video.current = { of: scene, file }
      else Alert.alert(NO_MAP)
      return file
    } catch {
      if (!cancelled.current && !gone.current) Alert.alert("The video couldn't be made. Try again.")
      return null
    } finally { setProgress(null) }
  }

  const [done, setDone] = useState<Act | null>(null)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(null), DONE_MS)
    return () => clearTimeout(t)
  }, [done])
  const [moving, setMoving] = useState(false)   // the buttons act on the middle card, so not while it changes
  const busy = useRef(false)
  async function act(what: Act) {
    if (busy.current || moving) return
    busy.current = true
    try {
      const file = kind === 'video' ? await makeVideo() : picture?.file
      if (!file) return
      if (what === 'more') { Share.share({ url: file }).catch(() => {}); return }   // not awaited: it doesn't report every way of closing the menu
      if (what === 'copy') await copyPicture(file)
      else if (!(await saveToPhotos(file, kind === 'video'))) {
        Alert.alert("Soleprint can't save to Photos", 'You can allow it in Settings.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => { Linking.openSettings() } },
        ])
        return
      }
      setDone(what)
    } catch {
      Alert.alert("That didn't work. Try again.")
    } finally { busy.current = false }
  }

  if (!run) return <View style={s.screen}><Bar onClose={() => router.back()} /><Text style={s.reason}>Run not found</Text></View>

  const reasonOf = (k: Kind) => (k === 'numbers' || reading ? null
    : !line ? 'This run has no route.'
    : k === 'video' && !track ? 'This route has no times, so there is no replay.' : null)
  const ready = !reasonOf(kind) && !!picture?.file && !moving

  const card = (k: Kind) => {
    const reason = reasonOf(k), own = sceneOf(k), its = own ? made.get(own) : undefined
    const seeThrough = k === 'sticker' || k === 'numbers'
    return (
      <View style={[s.card, seeThrough && !reason && s.dark]}>
        {reason ? <Text style={s.reason}>{reason}</Text>
          : its?.problem ? (
            <>
              <Text style={[s.reason, seeThrough && s.onDark]}>{its.problem}</Text>
              <TouchableOpacity style={buttons.link} onPress={again}><Text style={[buttons.linkText, seeThrough && s.onDark]}>Try again</Text></TouchableOpacity>
            </>
          ) : its?.file ? (
            <Image source={{ uri: its.file }} style={s.image} resizeMode="contain" accessible
              accessibilityLabel={`${KINDS.find(x => x.key === k)!.label}: ${numbersOf(run, dist).join(', ')}`} />
          ) : <ActivityIndicator color={seeThrough ? palette.card : undefined} />}
        {k === 'video' && !reason && !!its?.file && !making && <View style={s.over} pointerEvents="none"><View style={s.play}><Icon name="play.fill" size={26} color={palette.card} /></View></View>}
        {k === 'video' && making && (
          <View style={s.over}>
            <View style={s.making}>
              <Ring done={progress} />
              <Text style={font.support}>Making the video</Text>
              <TouchableOpacity style={buttons.link} onPress={() => { cancelled.current = true; cancelVideo() }}><Text style={buttons.linkText}>Cancel</Text></TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    )
  }
  return (
    <View style={[s.screen, { paddingBottom: bottom + 16 }]}>
      <Bar onClose={() => router.back()} />
      <Segmented options={KINDS} value={kind} onChange={setKind} enabled={!making} />

      <View style={s.deck} onLayout={e => { const { width, height } = e.nativeEvent.layout; setRoom({ width, height }) }}>
        {room && <Cards key={`${room.width}×${room.height}`} room={room} kind={kind} onKind={setKind} onMoving={setMoving} locked={making}>{KINDS.map(k => card(k.key))}</Cards>}
      </View>

      <View style={s.actions}>
        <Action icon={done === 'copy' ? 'checkmark' : 'doc.on.doc'} label={done === 'copy' ? 'Copied' : 'Copy'} disabled={!ready || making || kind === 'video'} onPress={() => act('copy')} />
        <Action icon={done === 'save' ? 'checkmark' : 'square.and.arrow.down'} label={done === 'save' ? 'Saved' : 'Save'} disabled={!ready || making} onPress={() => act('save')} />
        <Action icon="square.and.arrow.up" label="More" disabled={!ready || making} onPress={() => act('more')} />
      </View>
    </View>
  )
}

/** Makes the picture of `todo`, one at a time. `wait` = not now. */
function useMaker(todo: Scene | null, wait: boolean, keep: (of: Scene, m: Made) => void) {
  const [drawing, setDrawing] = useState(false)
  useEffect(() => {
    if (!todo || drawing || wait) return
    const end = (m: Made) => { keep(todo, m); setDrawing(false) }
    setDrawing(true)
    sharePicture(todo).then(file => end(file ? { file } : { problem: NO_MAP }), () => end({ problem: "The picture couldn't be made. Try again." }))
  }, [todo, drawing, wait])
}

const GAP = 14
/** The four cards side by side. The middle one is the chosen kind: swiping changes it, and the switch scrolls here. */
function Cards({ room, kind, onKind, onMoving, locked, children }: {
  room: { width: number; height: number }; kind: Kind; onKind(k: Kind): void; onMoving(on: boolean): void; locked: boolean; children: ReactNode[]
}) {
  const flat = useReducedMotion()
  const width = Math.round(Math.min(room.width * 0.78, room.height * 9 / 16)), step = width + GAP   // the pictures are 9 : 16
  const at = KINDS.findIndex(k => k.key === kind)
  const list = useAnimatedRef<Animated.ScrollView>()
  const [start] = useState({ x: at * step, y: 0 })
  const x = useSharedValue(start.x)
  const shown = useRef(at)                     // the card this list last reported or was sent to
  const goal = useRef<number | null>(null)     // sent there by the switch: the cards it passes are not chosen

  const go = (i: number) => { list.current?.scrollTo({ x: i * step, animated: !flat }) }
  useLayoutEffect(() => {   // before the next scroll report
    if (at === shown.current) return
    shown.current = goal.current = at
    go(at)
  }, [at, step])

  const report = (near: number, still: boolean) => {
    onMoving(!still)
    if (goal.current != null) { if (still && near === goal.current) goal.current = null; return }
    if (near === shown.current || !KINDS[near]) return
    shown.current = near
    onKind(KINDS[near].key)
  }
  useAnimatedReaction(() => {
    const near = Math.round(x.value / step)
    return { near, still: Math.abs(x.value / step - near) < 0.02 }
  }, (now, was) => { if (was && (now.near !== was.near || now.still !== was.still)) runOnJS(report)(now.near, now.still) }, [step])
  const held = useRef(false)                   // a finger is on the cards
  const grab = () => { goal.current = null; held.current = true }
  const letGo = () => { held.current = false }
  // The list has stopped. Between two cards (a finger stopped it, VoiceOver pages by its own width) it goes on to the right one.
  const stopped = (where: number) => {
    if (held.current) return   // the end of a scroll that the finger took over
    const near = goal.current ?? Math.max(0, Math.min(KINDS.length - 1, Math.round(where)))
    if (Math.abs(where - near) >= 0.02) { go(near); return }
    report(near, true)
  }
  const onScroll = useAnimatedScrollHandler({
    onScroll: e => { x.value = e.contentOffset.x },
    onBeginDrag: () => { runOnJS(grab)() },
    onEndDrag: () => { runOnJS(letGo)() },
    onMomentumEnd: e => { runOnJS(stopped)(e.contentOffset.x / step) },
  }, [step])

  return (
    <Animated.ScrollView ref={list} style={{ overflow: 'visible' }} horizontal onScroll={onScroll} contentOffset={start} scrollEnabled={!locked}
      snapToInterval={step} decelerationRate="fast" disableIntervalMomentum showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: GAP, paddingHorizontal: (room.width - width) / 2, alignItems: 'center' }}>
      {children.map((c, i) => <Card key={KINDS[i].key} i={i} x={x} step={step} width={width} flat={flat} hidden={i !== at}>{c}</Card>)}
    </Animated.ScrollView>
  )
}

function Card({ i, x, step, width, flat, hidden, children }: { i: number; x: SharedValue<number>; step: number; width: number; flat: boolean; hidden: boolean; children: ReactNode }) {
  const lean = useAnimatedStyle(() => {
    if (flat) return {}
    const t = tilt(i - x.value / step)
    return { transform: [{ translateY: t.down }, { rotate: `${t.turn}deg` }, { scale: t.scale }] }
  }, [i, step, flat])
  return <Animated.View style={[{ width, aspectRatio: 9 / 16 }, lean]} accessibilityElementsHidden={hidden}>{children}</Animated.View>
}

const Bar = ({ onClose }: { onClose(): void }) => (
  <Stack.Toolbar placement="left">
    <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={onClose} />
  </Stack.Toolbar>
)

function Action({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress(): void }) {
  const color = disabled ? palette.inkQuaternary : palette.ink
  return (
    <TouchableOpacity style={s.action} disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}>
      <View style={s.round}><Icon name={icon} size={20} weight="semibold" color={color} /></View>
      <Text style={[font.caption, { color }]}>{label}</Text>
    </TouchableOpacity>
  )
}

const R = 22, AROUND = 2 * Math.PI * R
function Ring({ done }: { done: number }) {
  return (
    <View accessible accessibilityLabel="Making the video" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}>
      <Svg width={52} height={52}>
        <Circle cx={26} cy={26} r={R} fill="none" stroke={palette.fill} strokeWidth={5} />
        <Circle cx={26} cy={26} r={R} fill="none" stroke={palette.running} strokeWidth={5}
          strokeDasharray={[AROUND * done, AROUND]} transform="rotate(-90 26 26)" />
      </Svg>
    </View>
  )
}

const s = StyleSheet.create({
  screen:  { ...shape.screen, paddingHorizontal: 16, paddingTop: 12, gap: 16 },
  deck:    { flex: 1, marginHorizontal: -16 },   // the neighbours reach the edge of the screen
  card:    { flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center', gap: 8 },
  dark:    { backgroundColor: palette.inkSecondary },   // white text on it; not part of the picture
  image:   { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  reason:  { ...font.support, textAlign: 'center', paddingHorizontal: 24 },
  onDark:  { color: palette.card },
  over:    { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  play:    { width: 64, height: 64, borderRadius: 32, backgroundColor: palette.ink, alignItems: 'center', justifyContent: 'center' },
  making:  { ...shape.card, alignItems: 'center', gap: 8, minWidth: 180 },
  actions: { flexDirection: 'row', justifyContent: 'space-around' },
  action:  { alignItems: 'center', gap: 6, minWidth: 72 },
  round:   { width: 52, height: 52, borderRadius: 26, backgroundColor: palette.card, alignItems: 'center', justifyContent: 'center' },
})
