// Share one of the user's own runs (RA-62): Map, Sticker, Numbers or Video, then Copy, Save or the iPhone's share menu.
// Spec 2026-12-19-share-run. What they look like is src/share/scene.ts; the preview is the very file that is sent.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Circle, Svg } from 'react-native-svg'
import { CardDeck } from '../../../src/components/CardDeck'
import { Icon } from '../../../src/components/Icon'
import { Segmented } from '../../../src/components/Segmented'
import { ShareActions } from '../../../src/components/ShareActions'
import { fineRoute } from '../../../src/routes/readRoutes'
import type { Timed } from '../../../src/routes/timed'
import { toTrack } from '../../../src/routes/track'
import { useRoute } from '../../../src/routes/useRoute'
import { mapScene, NO_TYPE, numbersOf, stickerScene, videoOf, type Scene } from '../../../src/share/scene'
import { cancelVideo, clearShare, sharePicture, shareVideo } from '../../../src/share/share'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { nextToMake } from '../../../src/utils/motion'
import { buttons, font, palette, runTypeColor, shape } from '../../../src/utils/tokens'
import { splitsIn } from '../../../src/utils/units'

type Kind = 'map' | 'sticker' | 'numbers' | 'video'
type Made = { file?: string; problem?: string }
const KINDS: { key: Kind; label: string }[] = [
  { key: 'map', label: 'Map' }, { key: 'sticker', label: 'Sticker' }, { key: 'numbers', label: 'Numbers' }, { key: 'video', label: 'Video' },
]
const NO_MAP = "The map couldn't be loaded. Check your connection and try again."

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

  const [moving, setMoving] = useState(false)   // the buttons act on the middle card, so not while it changes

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

      <CardDeck at={KINDS.findIndex(k => k.key === kind)} onAt={i => setKind(KINDS[i].key)} onMoving={setMoving} locked={making}>{KINDS.map(k => card(k.key))}</CardDeck>

      <ShareActions file={async () => (kind === 'video' ? makeVideo() : picture?.file)} video={kind === 'video'} disabled={!ready || making} />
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

const Bar = ({ onClose }: { onClose(): void }) => (
  <Stack.Toolbar placement="left">
    <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={onClose} />
  </Stack.Toolbar>
)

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
  card:    { flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center', gap: 8 },
  dark:    { backgroundColor: palette.inkSecondary },   // white text on it; not part of the picture
  image:   { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  reason:  { ...font.support, textAlign: 'center', paddingHorizontal: 24 },
  onDark:  { color: palette.card },
  over:    { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  play:    { width: 64, height: 64, borderRadius: 32, backgroundColor: palette.ink, alignItems: 'center', justifyContent: 'center' },
  making:  { ...shape.card, alignItems: 'center', gap: 8, minWidth: 180 },
})
