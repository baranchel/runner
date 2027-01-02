// Share one of the user's own runs (RA-62): Map, Sticker, Numbers or Video, and a card for what else the run has (Splits, Achievement,
// Workout, Race; Bar, 2027-01-02), then Copy, Save or the iPhone's share menu. Spec 2026-12-19-share-run and 2027-01-02-small-ux.
// What they look like is src/share/scene.ts and cards.ts; the preview is the very file that is sent, the video plays from its description.
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CardDeck } from '../../../src/components/CardDeck'
import { Making } from '../../../src/components/Making'
import { ShareActions } from '../../../src/components/ShareActions'
import { VideoPreview, VideoSlider } from '../../../src/components/VideoPreview'
import { useAchievements } from '../../../src/achievements/useAchievements'
import { healthIds } from '../../../src/db/merge'
import { fineRoute } from '../../../src/routes/readRoutes'
import type { Timed } from '../../../src/routes/timed'
import { toTrack } from '../../../src/routes/track'
import { useRoute } from '../../../src/routes/useRoute'
import { badgeScene, raceScene, splitsScene, workoutScene } from '../../../src/share/cards'
import { makePlayer } from '../../../src/share/player'
import { mapScene, NO_TYPE, numbersOf, stickerScene, videoOf, type Scene } from '../../../src/share/scene'
import { cancelVideo, clearShare, sharePicture, shareVideo } from '../../../src/share/share'
import { useUnits } from '../../../src/store/useProfileStore'
import { useMine } from '../../../src/store/useRaceStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { workoutRows } from '../../../src/subtypes/subtypes'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import { nextToMake } from '../../../src/utils/motion'
import { buttons, font, palette, runTypeColor, shape } from '../../../src/utils/tokens'
import { splitsIn } from '../../../src/utils/units'

type Kind = 'map' | 'sticker' | 'numbers' | 'video' | 'splits' | 'badge' | 'workout' | 'race'
type Made = { file?: string; problem?: string }
// The first four always have a card, the others only when the run has something for it.
const ALL: { key: Kind; label: string }[] = [
  { key: 'map', label: 'Map' }, { key: 'sticker', label: 'Sticker' }, { key: 'numbers', label: 'Numbers' }, { key: 'video', label: 'Video' },
  { key: 'splits', label: 'Splits' }, { key: 'badge', label: 'Achievement' }, { key: 'workout', label: 'Workout' }, { key: 'race', label: 'Race' },
]
const ALWAYS = 4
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
  const uuids = run ? healthIds(run).join() : ''   // text, so the effect runs only when they change
  useEffect(() => {
    if (!uuids) { setTimed(null); return }
    let on = true
    fineRoute(uuids.split(',')).then(t => { if (on) setTimed(t ?? null) })
    return () => { on = false }
  }, [uuids])
  const reading = timed === undefined
  const line = timed?.line ?? saved
  const track = useMemo(() => (run && timed ? toTrack(timed.fixes, splitsIn(run, dist), timed.sec) : null), [run, timed, dist])

  const scenes = useMemo(() => {
    if (!run) return null
    const route = reading ? null : line
    return { map: route && mapScene(run, route, color, dist), sticker: route && stickerScene(run, route, dist), numbers: stickerScene(run, null, dist) }
  }, [run, reading, line, color, dist])
  const won = useAchievements().byRun[id], race = useMine().find(m => m.row.run_id === id), sub = useEffectiveSubTypes()[id]
  // With the saved route, so which cards there are is known at once and doesn't change while the times are read.
  const more = useMemo(() => (run ? {
    splits: splitsScene(run, saved, color, dist), badge: badgeScene(won ?? [], run, dist),
    workout: workoutScene(run, type?.name ?? null, workoutRows(sub ?? null, dist), dist), race: raceScene(race, run, saved, dist),
  } : null), [run, saved, color, dist, won, type?.name, sub, race])
  const kinds = useMemo(() => ALL.filter((k, i) => i < ALWAYS || more?.[k.key as keyof typeof more]), [more])
  const film = useMemo(() => (run && line && track ? videoOf(run, line, track, color, dist) : null), [run, line, track, color, dist])
  const [player] = useState(makePlayer)

  const [progress, setProgress] = useState<number | null>(null)     // null = no video is being made
  const making = progress != null

  // Video: what stands still; the rest is drawn over it. Kept per scene, so a changed run is drawn again.
  const sceneOf = (k: Kind): Scene | null => (k === 'video' ? film?.base : k === 'map' || k === 'sticker' || k === 'numbers' ? scenes?.[k] : more?.[k]) ?? null
  const at = Math.max(0, kinds.findIndex(k => k.key === kind))
  const scene = sceneOf(kind)
  const [made, setMade] = useState<ReadonlyMap<object, Made>>(new Map())
  const picture = scene ? made.get(scene) : undefined
  // The chosen card, then its neighbours, so that a swipe finds them ready. One map and one other picture at a time:
  // Apple's map can take long, and Sticker and Numbers don't need it.
  const next = (maps: boolean) => nextToMake<Scene>(at, kinds.map(k => { const c = sceneOf(k.key); return c && !!c.map === maps ? c : null }), made)
  const keep = (of: Scene, m: Made) => { if (!gone.current) setMade(old => new Map(old).set(of, m)) }
  useMaker(next(true), making, keep)
  useMaker(next(false), making, keep)
  const again = () => setMade(old => { const next = new Map(old); if (scene) next.delete(scene); return next })

  const video = useRef<{ of: object; file: string } | null>(null)   // made once while the page is open
  const cancelled = useRef(false)
  async function makeVideo(): Promise<string | null> {
    if (!film) return null
    if (video.current?.of === film) return video.current.file
    cancelled.current = false
    setProgress(0)
    try {
      const file = await shareVideo(film, p => {
        if (cancelled.current || gone.current) cancelVideo()   // the first Cancel came before the video had started
        else setProgress(p)
      })
      if (cancelled.current || gone.current) return null
      if (file) video.current = { of: film, file }
      else Alert.alert(NO_MAP)
      return file
    } catch {
      if (!cancelled.current && !gone.current) Alert.alert("The video couldn't be made. Try again.")
      return null
    } finally { setProgress(null) }
  }

  const [moving, setMoving] = useState(false)   // the buttons act on the middle card, so not while it changes

  if (!run) return <View style={s.screen}><Bar onClose={() => router.back()} /><Text style={s.reason}>Run not found</Text></View>

  const reasonOf = (k: Kind) => (reading || (k !== 'map' && k !== 'sticker' && k !== 'video') ? null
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
          ) : its?.file && k === 'video' && film ? (
            <VideoPreview video={film} file={its.file} player={player} active={kind === 'video' && !making && !moving} label={`Video: ${numbersOf(run, dist).join(', ')}`} />
          ) : its?.file ? (
            <Image source={{ uri: its.file }} style={s.image} resizeMode="contain" accessible
              accessibilityLabel={`${ALL.find(x => x.key === k)!.label}: ${(ALL.findIndex(x => x.key === k) < ALWAYS ? numbersOf(run, dist) : own!.texts.slice(0, -1).map(t => t.text)).join(', ')}`} />
          ) : <ActivityIndicator color={seeThrough ? palette.card : undefined} />}
        {k === 'video' && making && (
          <Making done={progress} onCancel={() => { cancelled.current = true; cancelVideo() }} />
        )}
      </View>
    )
  }
  return (
    <View style={[s.screen, { paddingBottom: bottom + 16 }]}>
      <Bar onClose={() => router.back()} />
      <Names kinds={kinds} at={at} onPick={setKind} locked={making} />

      <CardDeck at={at} onAt={i => setKind(kinds[i].key)} onMoving={setMoving} locked={making}>{kinds.map(k => card(k.key))}</CardDeck>

      {/* always the same height, so the cards keep their size */}
      <View style={s.slider}>{kind === 'video' && film && !making && <VideoSlider video={film} player={player} />}</View>

      <ShareActions file={async () => (kind === 'video' ? makeVideo() : picture?.file)} video={kind === 'video'} disabled={!ready || making} />
    </View>
  )
}

/** The names of the cards, to scroll through; too many for the iPhone's switch. The chosen one comes to the middle. */
function Names({ kinds, at, onPick, locked }: { kinds: readonly { key: Kind; label: string }[]; at: number; onPick(k: Kind): void; locked: boolean }) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null), places = useRef<Record<string, { x: number; width: number }>>({}), room = useRef(0)
  const key = kinds[at].key
  useEffect(() => {
    const p = places.current[key]
    if (p && room.current) list.current?.scrollTo({ x: Math.max(0, p.x + p.width / 2 - room.current / 2), animated: true })
  }, [key])
  return (
    <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} style={s.names} contentContainerStyle={s.namesIn} onLayout={e => { room.current = e.nativeEvent.layout.width }}>
      {kinds.map(k => (
        <TouchableOpacity key={k.key} style={[s.name, k.key === key && s.nameOn]} activeOpacity={0.7} disabled={locked} onPress={() => onPick(k.key)}
          onLayout={e => { const { x, width } = e.nativeEvent.layout; places.current[k.key] = { x, width } }}
          accessibilityRole="button" accessibilityState={{ selected: k.key === key, disabled: locked }}>
          <Text style={[s.nameText, k.key === key && { color: palette.onRunning }]} maxFontSizeMultiplier={1.5}>{k.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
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

const s = StyleSheet.create({
  screen:  { ...shape.screen, paddingHorizontal: 16, paddingTop: 12, gap: 16 },
  card:    { flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center', gap: 8 },
  dark:    { backgroundColor: palette.inkSecondary },   // white text on it; not part of the picture
  image:   { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  reason:  { ...font.support, textAlign: 'center', paddingHorizontal: 24 },
  onDark:  { color: palette.card },
  names:   { flexGrow: 0, marginHorizontal: -16 },
  namesIn: { gap: 8, paddingHorizontal: 16 },
  name:    { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: palette.card },
  nameOn:  { backgroundColor: palette.runningStrong },
  nameText: { ...font.support, fontWeight: '600', color: palette.ink },
  slider:  { height: 32, justifyContent: 'center' },
})
