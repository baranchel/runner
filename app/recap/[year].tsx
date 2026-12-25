// RA-69: a year of running as a full-screen story, to save as a video. Specs 2026-12-25-year-recap and -recap-video.
// What the cards say: src/recap/recap.ts. What they look like: src/recap/cards.ts and film.ts. One by one: [year]/cards.tsx.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { MenuView, type MenuAction } from '@expo/ui/community/menu'
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon } from '../../src/components/Icon'
import { Making } from '../../src/components/Making'
import { Story } from '../../src/components/RecapCard'
import { useShare } from '../../src/components/ShareActions'
import { recapDone } from '../../src/notify/native'
import type { Look } from '../../src/recap/cards'
import { filmOf, type Film } from '../../src/recap/film'
import { LOOKS, useRecap } from '../../src/recap/useRecap'
import { cancelVideo, canFilm, clearShare, makeFilm } from '../../src/share/share'
import { buttons, font, palette, shape, story } from '../../src/utils/tokens'

export default function Recap() {
  const { year } = useLocalSearchParams<{ year: string }>()
  const router = useRouter()
  const focused = useIsFocused()   // false under the page of single cards
  const { top, bottom } = useSafeAreaInsets()
  const [look, setLook] = useState<Look>('bold')
  const [hide, setHide] = useState(false)       // the route
  const [paused, setPaused] = useState(false)   // under the share menu, until the next tap on the story
  useEffect(() => { recapDone(Number(year)) }, [])

  const [progress, setProgress] = useState<number | null>(null)   // null = no video is being made
  const making = progress != null
  const stop = useRef<'cancelled' | 'left' | null>(null)
  useEffect(() => {
    stop.current = null
    clearShare()
    // iOS stops the encoder in the background anyway; this way it always ends the same
    const sub = AppState.addEventListener('change', x => { if (x === 'background') { stop.current ??= 'left'; cancelVideo() } })
    return () => { sub.remove(); stop.current = 'cancelled'; cancelVideo() }
  }, [])

  const { cards, hasRoute } = useRecap(Number(year), look, hide)
  const film = useMemo(() => (cards.length ? filmOf(cards, Number(year), look) : null), [cards, year, look])
  const saved = useRef<{ of: Film; file: string } | null>(null)
  const video = async () => {
    if (!film) return null
    if (saved.current?.of === film) return saved.current.file
    stop.current = null
    setProgress(0)
    try {
      const file = await makeFilm(film, setProgress, () => stop.current != null)
      saved.current = { of: film, file }
      return file
    } catch {
      if (stop.current !== 'cancelled') Alert.alert("The video couldn't be made. Try again.")
      return null
    } finally { setProgress(null) }
  }
  const { act, done } = useShare({ file: video, video: true, disabled: making })

  const state = (on: boolean) => (on ? 'on' as const : 'off' as const)
  const menu: MenuAction[] = [
    ...LOOKS.map(x => ({ id: x.key, title: x.label, state: state(x.key === look) })),
    ...(hasRoute ? [{ id: 'hide', title: 'Hide route', state: state(hide) }] : []),
    { id: 'cards', title: 'One card', image: 'rectangle.portrait.on.rectangle.portrait' as const },
  ]
  const choose = (what: string) => {
    if (making) return
    if (what === 'cards') router.push({ pathname: '/recap/[year]/cards', params: { year, look, hide: hide ? '1' : '0' } })
    else if (what === 'hide') setHide(!hide)
    else setLook(what as Look)
  }

  if (!film) return (
    <View style={[shape.screen, s.none]}>
      <Text style={[font.support, s.center]}>There aren't enough runs in {year} to look back on.</Text>
      <TouchableOpacity style={buttons.link} onPress={() => router.back()}><Text style={buttons.linkText}>Close</Text></TouchableOpacity>
    </View>
  )
  return (
    <View style={[s.story, { paddingTop: top, paddingBottom: Math.max(bottom, 12) }]}>
      {focused && <StatusBar style="light" />}
      <View style={s.film}>
        <Story film={film} cards={cards} take={`${look} ${hide}`} locked={making || !focused} paused={paused} onWake={() => setPaused(false)}
          light={look === 'light'} onClose={() => router.back()} />
        {making && <Making done={progress} onCancel={() => { stop.current = 'cancelled'; cancelVideo() }} />}
      </View>
      <View style={[s.row, making && s.waits]} pointerEvents={making ? 'none' : 'auto'}>
        {canFilm && <>
          <TouchableOpacity style={[buttons.primary, s.save]} disabled={making} onPress={() => act('save')} accessibilityRole="button">
            <Text style={buttons.primaryText}>{done === 'save' ? 'Saved' : 'Save video'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.round} disabled={making} onPress={async () => { if (await act('more')) setPaused(true) }} accessibilityRole="button" accessibilityLabel="Share">
            <Icon name="square.and.arrow.up" size={18} weight="semibold" color={palette.card} />
          </TouchableOpacity>
        </>}
        <MenuView actions={menu} onPressAction={e => choose(e.nativeEvent.event)}>
          <View style={s.round} accessible accessibilityRole="button" accessibilityLabel="Options"><Icon name="ellipsis" size={18} weight="semibold" color={palette.card} /></View>
        </MenuView>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  none:   { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  center: { textAlign: 'center' },
  story:  { flex: 1, backgroundColor: story.ground, gap: 8 },
  film:   { flex: 1 },
  row:    { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, paddingHorizontal: 16 },
  waits:  { opacity: 0.4 },
  save:   { flex: 1, height: 44, borderRadius: 22 },
  round:  { width: 44, height: 44, borderRadius: 22, backgroundColor: story.control, alignItems: 'center', justifyContent: 'center' },
})
