// Pictures (9 : 16) side by side, to swipe through; the neighbours lean like tickets. Share run (RA-62) and the year recap (RA-69).
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import Animated, { runOnJS, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated'
import { tilt } from '../utils/motion'

const GAP = 14
type Props = {
  at: number                      // the chosen card. It is in the middle: swiping changes it, and changing it scrolls there
  onAt(i: number): void
  onMoving(on: boolean): void
  locked?: boolean
  children: ReactNode[]
}

/** Fills the space it gets and reaches the edges of a screen with 16 pt at the sides. */
export function CardDeck(props: Props) {
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null)   // what is left for the cards
  return (
    <View style={{ flex: 1, marginHorizontal: -16 }} onLayout={e => { const { width, height } = e.nativeEvent.layout; setRoom({ width, height }) }}>
      {room && <Cards key={`${room.width}×${room.height}`} room={room} {...props} />}
    </View>
  )
}

function Cards({ room, at, onAt, onMoving, locked, children }: Props & { room: { width: number; height: number } }) {
  const flat = useReducedMotion()
  const width = Math.round(Math.min(room.width * 0.78, room.height * 9 / 16)), step = width + GAP
  const list = useAnimatedRef<Animated.ScrollView>()
  const [start] = useState({ x: at * step, y: 0 })
  const x = useSharedValue(start.x)
  const shown = useRef(at)                     // the card this list last reported or was sent to
  const goal = useRef<number | null>(null)     // sent there from outside: the cards it passes are not chosen

  const go = (i: number) => { list.current?.scrollTo({ x: i * step, animated: !flat }) }
  useLayoutEffect(() => {   // before the next scroll report
    if (at === shown.current) return
    shown.current = goal.current = at
    go(at)
  }, [at, step])

  const report = (near: number, still: boolean) => {
    onMoving(!still)
    if (goal.current != null) { if (still && near === goal.current) goal.current = null; return }
    if (near === shown.current || !children[near]) return
    shown.current = near
    onAt(near)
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
    const near = goal.current ?? Math.max(0, Math.min(children.length - 1, Math.round(where)))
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
      {children.map((c, i) => <Card key={i} i={i} x={x} step={step} width={width} flat={flat} hidden={i !== at}>{c}</Card>)}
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
