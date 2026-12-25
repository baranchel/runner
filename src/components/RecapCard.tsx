// One card of the year recap (RA-69): draws what src/recap/cards.ts says and plays it when it is the middle one.
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { Path, Svg } from 'react-native-svg'
import type { Card } from '../recap/cards'
import type { Line } from '../share/scene'
import { PAGE_IN } from '../utils/motion'
import { recapLooks } from '../utils/tokens'
import { Confetti } from './Pop'

/** Neighbours in the list that look the same become one path: a year is 366 dots. */
function strokes(lines: readonly Line[]) {
  const out: { d: string; color: string; width: number }[] = []
  for (const { pts, color, width } of lines) {
    let d = ''
    for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : 'M'}${pts[i].toFixed(2)} ${pts[i + 1].toFixed(2)}`
    const last = out[out.length - 1]
    if (last && last.color === color && last.width === width) last.d += d
    else out.push({ d, color, width })
  }
  return out
}
const Stroke = memo(({ d, color, width }: { d: string; color: string; width: number }) =>
  <Path d={d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none" />)
/** What stands still has its own layer, so it is not drawn again for every frame. */
const Still = memo((p: { d: string; color: string; width: number }) => <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 640"><Stroke {...p} /></Svg>)

export function RecapCard({ card, active }: { card: Card; active: boolean }) {
  const flat = useReducedMotion()
  const [width, setWidth] = useState(0)
  const [t, setT] = useState(flat ? Infinity : 0)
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
  const [still, ...moving] = useMemo(() => strokes(scene.lines), [scene])
  const k = width / scene.width
  return (
    <Pressable style={[s.card, { backgroundColor: scene.fill }]} onPress={() => setRound(r => r + 1)} onLayout={e => setWidth(e.nativeEvent.layout.width)}
      accessible accessibilityRole="image" accessibilityLabel={card.says} accessibilityHint={flat ? undefined : 'Plays the card again'}>
      {still && <Still {...still} />}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 640">{moving.map((p, i) => <Stroke key={i} {...p} />)}</Svg>
      {width > 0 && scene.texts.map((w, i) => (
        // x, y = the centre of the text, as in the shared picture
        <View key={i} pointerEvents="none" style={[s.text, { width: 360 * k, height: 2 * w.size * k, left: (w.x - 180) * k, top: (w.y - w.size) * k, opacity: w.opacity ?? 1, transform: [{ scale: w.scale ?? 1 }] }]}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: w.size * k, fontWeight: w.bold ? '600' : '400', color: w.color, fontVariant: ['tabular-nums'] }}>{w.text}</Text>
        </View>
      ))}
      {active && !flat && card.confetti != null && t >= card.confetti && t < Infinity && <View style={[s.confetti, { height: 276 * k }]} pointerEvents="none"><Confetti delay={0} colors={CONFETTI} /></View>}
    </Pressable>
  )
}
const CONFETTI = [recapLooks.bold.best, recapLooks.bold.quiet, recapLooks.bold.soft, recapLooks.bold.idle]   // seen on red and on white

const s = StyleSheet.create({
  card:     { flex: 1, borderRadius: 14, overflow: 'hidden' },
  text:     { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  confetti: { position: 'absolute', top: 0, left: 0, right: 0 },   // its middle is the number
})
