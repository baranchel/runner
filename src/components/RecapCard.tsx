// The year recap (RA-69) on the screen: one card, or the whole film as a story. Both draw what src/recap/cards.ts and film.ts say.
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { useReducedMotion } from 'react-native-reanimated'
import { Path, Svg } from 'react-native-svg'
import type { Card, Frame, Shape } from '../recap/cards'
import { joined, type Film } from '../recap/film'
import { tapFeel } from '../utils/haptics'
import { PAGE_IN } from '../utils/motion'
import { palette } from '../utils/tokens'
import { Icon } from './Icon'

function pathOf({ pts, parts, fill }: Shape) {
  let d = '', at = 0
  for (const n of parts ?? [pts.length / 2]) {
    for (let i = 0; i < n; i++, at++) d += `${i ? 'L' : 'M'}${pts[2 * at].toFixed(2)} ${pts[2 * at + 1].toFixed(2)}`
    if (fill) d += 'Z'
  }
  return d
}
type Look = { d: string; color: string; width: number; fill?: boolean }
const lookOf = (l: Shape): Look => ({ d: pathOf(l), color: l.color, width: l.width, fill: l.fill })
const Stroke = memo(({ d, color, width, fill }: Look) => (fill
  ? <Path d={d} fill={color} />
  : <Path d={d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none" />))
/** What stands still has its own layer, so it is not drawn again for every frame. */
const Still = memo((p: Look) => <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 640"><Stroke {...p} /></Svg>)

/** Fills a 9 : 16 view. Also the preview of a run's video. */
export function Picture({ scene }: { scene: Pick<Frame, 'width' | 'fill' | 'lines' | 'texts' | 'over'> }) {
  const [width, setWidth] = useState(0)
  const [still, ...moving] = useMemo(() => joined(scene.lines).map(lookOf), [scene])
  const over = useMemo(() => joined(scene.over ?? []).map(lookOf), [scene])
  const k = width / scene.width
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: scene.fill }]} pointerEvents="none" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {still && <Still {...still} />}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 640">{moving.map((p, i) => <Stroke key={i} {...p} />)}</Svg>
      {width > 0 && scene.texts.map((w, i) => (
        // x, y = the centre of the text, as in the shared picture
        <View key={i} style={[s.text, { width: 360 * k, height: 2 * w.size * k, left: (w.x - 180) * k, top: (w.y - w.size) * k, opacity: w.opacity ?? 1, transform: [{ scale: w.scale ?? 1 }] }]}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: w.size * k, fontWeight: w.bold ? '600' : '400', color: w.color, fontVariant: ['tabular-nums'] }}>{w.text}</Text>
        </View>
      ))}
      {over.length > 0 && <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 640">{over.map((p, i) => <Stroke key={i} {...p} />)}</Svg>}
    </View>
  )
}

/** Plays when it is the middle one. */
export function RecapCard({ card, active }: { card: Card; active: boolean }) {
  const flat = useReducedMotion()
  const [width, setWidth] = useState(0)
  const [t, setT] = useState(flat || !active ? Infinity : 0)   // the neighbours wait finished
  const [round, setRound] = useState(0)   // goes up with every tap: plays again
  const played = useRef(-1)               // the round that has run: coming back to a card shows it finished
  const { ms } = card
  useEffect(() => {
    if (!active || flat || played.current === round) return
    played.current = round
    let frame = 0, start: number | null = null
    setT(0)
    const next = (now: number) => {
      start ??= now + PAGE_IN   // the page or the swipe comes to rest first
      const at = now - start
      if (at >= ms) { setT(Infinity); return }
      if (at > 0) setT(at)
      frame = requestAnimationFrame(next)
    }
    frame = requestAnimationFrame(next)
    return () => { cancelAnimationFrame(frame); setT(Infinity) }   // left early: finished
  }, [active, flat, round, ms])

  const scene = useMemo(() => card.at(t), [card, t])
  return (
    <Pressable style={s.card} onPress={() => setRound(r => r + 1)}
      accessible accessibilityRole="image" accessibilityLabel={card.says} accessibilityHint={flat ? undefined : 'Plays the card again'}>
      <Picture scene={scene} />
    </Pressable>
  )
}

/** The whole recap as a story: plays by itself, tap = next card (left third = back), hold = pause. `take` = a new one starts it again;
 *  a film that changes otherwise (new runs) plays on. `locked` = waits; `paused` = until
 *  the next tap, which calls onWake. Reduce Motion: finished cards, only taps change them. */
export function Story({ film, cards, take, locked, paused, onWake, light, onClose }: {
  film: Film; cards: readonly Card[]; take: string; locked: boolean; paused: boolean; onWake(): void; light: boolean; onClose(): void
}) {
  const flat = useReducedMotion()
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null)
  const first = flat ? film.jump(0, 1, true) : 0
  const [t, setT] = useState(first)
  const [ended, setEnded] = useState(false)
  const [held, setHeld] = useState(false)
  const [away, setAway] = useState(false)
  const at = useRef(first), took = useRef(take), down = useRef(Infinity)
  const show = (x: number) => { at.current = x; setT(x); setEnded(x >= film.ms) }

  useEffect(() => {
    if (took.current === take) return
    took.current = take
    show(first)
  }, [take, first])
  useEffect(() => { if (flat) show(film.jump(at.current, 0, true)) }, [flat, film])   // new runs move the cards in time
  useEffect(() => {
    const sub = AppState.addEventListener('change', x => setAway(x !== 'active'))
    return () => sub.remove()
  }, [])
  const on = !flat && !ended && !held && !away && !locked && !paused
  useEffect(() => {
    if (!on) return
    let frame = 0, last: number | null = null, wait = at.current === 0 ? PAGE_IN : 0   // the page comes to rest first
    const next = (now: number) => {
      const step = last == null ? 0 : Math.min(100, now - last)
      last = now
      if (wait > 0) wait -= step
      else {
        const was = film.cardAt(at.current), to = Math.min(film.ms, at.current + step)
        if (was >= 0 && film.cardAt(to) !== was) tapFeel()
        show(to)
        if (to >= film.ms) return
      }
      frame = requestAnimationFrame(next)
    }
    frame = requestAnimationFrame(next)
    return () => cancelAnimationFrame(frame)
  }, [on, film])
  const go = (by: 1 | -1) => {
    if (locked) return
    if (paused) { onWake(); if (!flat) return }
    const again = !flat && by > 0 && at.current >= film.ms   // at the end: from the start
    const to = again ? 0 : film.jump(at.current, by, flat)
    if (film.cardAt(to) !== film.cardAt(at.current)) tapFeel()
    show(to)
  }

  const calm = film.calm(t), scene = useMemo(() => film.at(calm), [film, calm])
  const width = room ? Math.floor(Math.min(room.width, room.height * 9 / 16)) : 0
  const card = Math.max(0, film.cardAt(t)), glass = isLiquidGlassAvailable()
  return (
    <View style={s.room} onLayout={e => { const { width, height } = e.nativeEvent.layout; setRoom({ width, height }) }}>
      {width > 0 && (
        <View style={[s.film, { width }]}>
          {/* a hold is no tap, also when the finger slides a little (then onLongPress would not help); VoiceOver has no finger down: Infinity */}
          <Pressable style={StyleSheet.absoluteFill} onPressIn={() => { down.current = Date.now(); setHeld(true) }} onPressOut={() => setHeld(false)}
            onPress={e => { const ms = Date.now() - down.current; down.current = Infinity; if (ms < 250) go(e.nativeEvent.locationX < width / 3 ? -1 : 1) }}
            accessible accessibilityRole="adjustable" accessibilityLabel={cards[card]?.says} accessibilityValue={{ text: `${card + 1} of ${cards.length}` }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={e => go(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
            <Picture scene={scene} />
            {paused && !flat && <View style={s.over} pointerEvents="none"><View style={s.play}><Icon name="play.fill" size={26} color={palette.card} /></View></View>}
          </Pressable>
          <GlassView style={[s.close, { top: 68 * width / 360 - 22 }, !glass && s.flat]} glassEffectStyle="regular" colorScheme={light ? 'light' : 'dark'}>
            <TouchableOpacity style={s.button} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="xmark" size={15} weight="semibold" color={glass && light ? palette.ink : palette.card} />
            </TouchableOpacity>
          </GlassView>
        </View>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  card: { flex: 1, borderRadius: 14, overflow: 'hidden' },
  room: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  film: { aspectRatio: 9 / 16, borderRadius: 14, overflow: 'hidden' },
  text: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', right: 8, width: 44, height: 44, borderRadius: 22, overflow: 'hidden' },
  flat: { backgroundColor: palette.ink },
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  play: { width: 64, height: 64, borderRadius: 32, backgroundColor: palette.ink, alignItems: 'center', justifyContent: 'center' },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center' },
})
