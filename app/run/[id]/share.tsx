// Share one of the user's own runs (RA-62): Map, Sticker, Numbers or Video, then Copy, Save or the iPhone's share menu.
// Spec 2026-12-19-share-run. What they look like is src/share/scene.ts; the preview is the very file that is sent.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Image, Linking, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Circle, Svg } from 'react-native-svg'
import { Icon, type IconName } from '../../../src/components/Icon'
import { Segmented } from '../../../src/components/Segmented'
import { fineRoute } from '../../../src/routes/readRoutes'
import type { Timed } from '../../../src/routes/timed'
import { toTrack } from '../../../src/routes/track'
import { useRoute } from '../../../src/routes/useRoute'
import { mapScene, NO_TYPE, numbersOf, stickerScene, videoOf } from '../../../src/share/scene'
import { cancelVideo, clearShare, copyPicture, saveToPhotos, sharePicture, shareVideo } from '../../../src/share/share'
import { useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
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

  // The picture on screen; Video shows the Map picture. Kept per scene, so a changed run is drawn again.
  const scene = scenes?.[kind === 'video' ? 'map' : kind] ?? null
  const [made, setMade] = useState<ReadonlyMap<object, Made>>(new Map())
  const picture = scene ? made.get(scene) : undefined
  const missing = !!scene && !picture
  useEffect(() => {
    if (!scene || !missing) return
    let on = true
    const keep = (m: Made) => { if (on) setMade(old => new Map(old).set(scene, m)) }
    sharePicture(scene).then(file => keep(file ? { file } : { problem: NO_MAP }), () => keep({ problem: "The picture couldn't be made. Try again." }))
    return () => { on = false }
  }, [scene, missing])
  const again = () => setMade(old => { const next = new Map(old); if (scene) next.delete(scene); return next })

  const video = useRef<{ of: object; file: string } | null>(null)   // made once while the page is open
  const [progress, setProgress] = useState<number | null>(null)     // null = no video is being made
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
  const busy = useRef(false)
  async function act(what: Act) {
    if (busy.current) return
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

  const reason = kind === 'numbers' || reading ? null
    : !line ? 'This run has no route.'
    : kind === 'video' && !track ? 'This route has no times, so there is no replay.' : null
  const ready = !reason && !!picture?.file && (kind !== 'video' || !!track), making = progress != null
  const seeThrough = kind === 'sticker' || kind === 'numbers'
  return (
    <View style={[s.screen, { paddingBottom: bottom + 16 }]}>
      <Bar onClose={() => router.back()} />
      <Segmented options={KINDS} value={kind} onChange={setKind} enabled={!making} />

      <View style={[s.preview, seeThrough && !reason && s.dark]}>
        {reason ? <Text style={s.reason}>{reason}</Text>
          : picture?.problem ? (
            <>
              <Text style={[s.reason, seeThrough && s.onDark]}>{picture.problem}</Text>
              <TouchableOpacity style={buttons.link} onPress={again}><Text style={[buttons.linkText, seeThrough && s.onDark]}>Try again</Text></TouchableOpacity>
            </>
          ) : picture?.file ? (
            <Image source={{ uri: picture.file }} style={s.image} resizeMode="contain" accessible
              accessibilityLabel={`${KINDS.find(k => k.key === kind)!.label}: ${numbersOf(run, dist).join(', ')}`} />
          ) : <ActivityIndicator color={seeThrough ? palette.card : undefined} />}
        {kind === 'video' && ready && !making && <View style={s.over} pointerEvents="none"><View style={s.play}><Icon name="play.fill" size={26} color={palette.card} /></View></View>}
        {making && (
          <View style={s.over}>
            <View style={s.making}>
              <Ring done={progress} />
              <Text style={font.support}>Making the video</Text>
              <TouchableOpacity style={buttons.link} onPress={() => { cancelled.current = true; cancelVideo() }}><Text style={buttons.linkText}>Cancel</Text></TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      <View style={s.actions}>
        <Action icon={done === 'copy' ? 'checkmark' : 'doc.on.doc'} label={done === 'copy' ? 'Copied' : 'Copy'} disabled={!ready || making || kind === 'video'} onPress={() => act('copy')} />
        <Action icon={done === 'save' ? 'checkmark' : 'square.and.arrow.down'} label={done === 'save' ? 'Saved' : 'Save'} disabled={!ready || making} onPress={() => act('save')} />
        <Action icon="square.and.arrow.up" label="More" disabled={!ready || making} onPress={() => act('more')} />
      </View>
    </View>
  )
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
  preview: { flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center', gap: 8 },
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
