// RA-67: Home counts down to my races, first to last: one card each, to swipe through. The one thing in the app that moves all the time (FRONTEND_SPEC → Motion).
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import Animated, { Easing, interpolateColor, Keyframe, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg'
import { left, moment } from '../races/countdown'
import { coming, distName, guessRun, type Mine } from '../races/races'
import { useUnits } from '../store/useProfileStore'
import { useMine } from '../store/useRaceStore'
import { useRunStore } from '../store/useRunStore'
import { fmtDateFull } from '../utils/format'
import { lean, textScale } from '../utils/motion'
import { font, palette, shape } from '../utils/tokens'
import { RacePicture } from './RacePicture'
import { Result, Shade } from './RaceCard'

const MAX_TEXT = 1.3, ROLL = 260

/** The time, again at every full second while the screen is open. Always read from the clock, so it can't drift. */
export function useNow(run: boolean): number {
  const [now, setNow] = useState(Date.now)
  useFocusEffect(useCallback(() => {
    if (!run) return
    let t: ReturnType<typeof setTimeout>
    const tick = () => { setNow(Date.now()); t = setTimeout(tick, 1000 - Date.now() % 1000 + 5) }
    tick()
    return () => clearTimeout(t)
  }, [run]))
  return now
}

const move = (from: number, to: number) => new Keyframe({ 0: { transform: [{ translateY: from }] }, 100: { transform: [{ translateY: to }], easing: Easing.out(Easing.cubic) } }).duration(ROLL)

/** A digit that changed comes from below and pushes the old one out. The first one shown just stands there. */
function Digit({ d, size, ink }: { d: string; size: number; ink: string }) {
  const { fontScale } = useWindowDimensions(), still = useReducedMotion()
  const h = Math.round(size * 1.2 * Math.min(fontScale, MAX_TEXT)), first = useRef(true)
  useEffect(() => { first.current = false }, [])
  const text = { fontSize: size, lineHeight: Math.round(size * 1.2), color: ink }
  return (
    <View style={{ height: h, overflow: 'hidden' }}>
      <Text style={[s.digit, text, { opacity: 0 }]} maxFontSizeMultiplier={MAX_TEXT}>0</Text>
      <Animated.View key={d} style={StyleSheet.absoluteFill} entering={first.current || still ? undefined : move(h, 0)} exiting={still ? undefined : move(0, -h)}>
        <Text style={[s.digit, text]} maxFontSizeMultiplier={MAX_TEXT}>{d}</Text>
      </Animated.View>
    </View>
  )
}

export function Part({ n, label, size, pad, ink = palette.ink }: { n: number; label: string; size: number; pad?: boolean; ink?: string }) {
  const digits = [...String(n).padStart(pad ? 2 : 1, '0')]
  return (
    <View style={s.part}>
      {/* from the right, so the ones stay the ones when 100 becomes 99 */}
      <View style={s.digits}>{digits.map((d, i) => <Digit key={digits.length - i} d={d} size={size} ink={ink} />)}</View>
      <Text style={[font.caption, ink !== palette.ink && { color: ink }]} maxFontSizeMultiplier={MAX_TEXT}>{label}</Text>
    </View>
  )
}

/** After a race day: "Is this your race?", until it is answered. Then the races to come. */
export function RaceCountdown() {
  const all = useMine(), runs = useRunStore(x => x.runs)
  const ask = all.find(m => guessRun(m, runs, Date.now()))
  const has = coming(all, Date.now()).length > 0
  return (
    <>
      {ask && (
        <View style={shape.card}>
          <Text style={font.section}>{ask.name}</Text>
          <Result item={ask} mine={ask} />
        </View>
      )}
      {has && <Clock all={all} />}
    </>
  )
}

/** One page per race, as wide as the screen, so iOS (and VoiceOver) turns exactly one at a time. */
function Clock({ all }: { all: Mine[] }) {
  const now = useNow(true), still = useReducedMotion()
  const { width, fontScale } = useWindowDimensions()
  const list = coming(all, now)
  const [near, setNear] = useState(0)
  const x = useSharedValue(0)
  const onScroll = useAnimatedScrollHandler(e => { x.value = e.contentOffset.x })
  useAnimatedReaction(() => Math.round(x.value / width), (i, was) => { if (was != null && i !== was) runOnJS(setNear)(i) }, [width])
  if (!list.length) return null   // the last one ended while the screen was open

  const at = Math.max(0, Math.min(near, list.length - 1)), height = CARD_H * textScale(fontScale)
  return (
    <View>
      <Animated.ScrollView style={s.deck} horizontal pagingEnabled scrollEnabled={list.length > 1} onScroll={onScroll} scrollEventThrottle={16} showsHorizontalScrollIndicator={false}>
        {list.map((m, i) => (
          <Page key={m.row.id} i={i} x={x} width={width} still={still}>
            <RaceFace m={m} now={now} width={width - 32} height={height} />
            {!still && <Shine on={i === at} width={width - 32} height={height} />}
          </Page>
        ))}
      </Animated.ScrollView>
      {list.length > 1 && (
        <View style={s.dots} accessible accessibilityLabel={`Race ${at + 1} of ${list.length}`}>
          {list.map((m, i) => <Dot key={m.row.id} i={i} x={x} width={width} />)}
        </View>
      )}
    </View>
  )
}

function Page({ i, x, width, still, children }: { i: number; x: SharedValue<number>; width: number; still: boolean; children: ReactNode }) {
  const moved = useAnimatedStyle(() => {
    if (still) return {}
    const l = lean(i - x.value / width)
    return { transform: [{ translateX: l.near }, { rotate: `${l.turn}deg` }, { scale: l.scale }] }
  }, [i, width, still])
  return <Animated.View style={[{ width, paddingHorizontal: 16 }, moved]}>{children}</Animated.View>
}

function Dot({ i, x, width }: { i: number; x: SharedValue<number>; width: number }) {
  const look = useAnimatedStyle(() => {
    const on = Math.max(0, 1 - Math.abs(i - x.value / width))
    return { width: 6 + on * 12, backgroundColor: interpolateColor(on, [0, 1], [palette.inkQuaternary, palette.ink]) }
  }, [i, width])
  return <Animated.View style={[s.dot, look]} />
}

/** The city fills the card; the text stands on the dark lower part. */
function RaceFace({ m, now, width, height }: { m: Mine; now: number; width: number; height: number }) {
  const router = useRouter()
  const { dist } = useUnits()
  const l = left(moment(m.date, m.start, m.tz), now), km = m.row.distance_km
  const about = [fmtDateFull(m.date), km && distName(km, dist), m.start].filter(Boolean).join(' · ')
  const white = palette.onRunning
  return (
    <TouchableOpacity style={[s.card, { width, height }]} activeOpacity={0.85} onPress={() => router.push(`/race/${m.race?.id ?? m.row.id}`)} accessibilityRole="button" accessibilityHint="Opens the race"
      accessibilityLabel={[m.name, about, m.race && !m.confirmed && 'Date not confirmed yet', l ? `${l.days} days, ${l.h} hours to go` : 'Race day'].filter(Boolean).join(', ')}>
      <View style={[StyleSheet.absoluteFill, s.plain]}>{m.race?.photo && <RacePicture race={m.race} code="" height={height} />}</View>
      <Shade id={`race-${m.row.id}`} color={palette.ink} from={0} to={0.86} end={0.42} />
      <View style={s.face}>
        <Text style={[font.section, s.white]} numberOfLines={2} maxFontSizeMultiplier={MAX_TEXT}>{m.name}</Text>
        <Text style={[font.support, s.white]} numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT}>{about}</Text>
        {m.race && !m.confirmed && <Text style={[font.caption, s.white]} maxFontSizeMultiplier={MAX_TEXT}>Date not confirmed yet</Text>}
        {l ? (
          <View style={s.clock}>
            <Part n={l.days} label={l.days === 1 ? 'day' : 'days'} size={48} ink={white} />
            <View style={s.hours}><Part n={l.h} label="hours" size={26} pad ink={white} /><Part n={l.m} label="min" size={26} pad ink={white} /><Part n={l.s} label="sec" size={26} pad ink={white} /></View>
          </View>
        ) : <Text style={[font.hero, s.white, { marginTop: 10 }]} maxFontSizeMultiplier={MAX_TEXT}>Race day!</Text>}
      </View>
    </TouchableOpacity>
  )
}

/** A light that crosses the card once each time it comes to the middle; not on the one Home opens with. */
const Shine = memo(function Shine({ on, width, height }: { on: boolean; width: number; height: number }) {
  const u = useSharedValue(1), was = useRef(on)
  useEffect(() => {
    if (on && !was.current) { u.value = 0; u.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.quad) }) }
    was.current = on
  }, [on])
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: -SHINE * 2 + u.value * (width + SHINE * 4) }, { rotate: '16deg' }] }), [width])
  return (
    <View style={[s.glass, { width, height }]} pointerEvents="none" accessibilityElementsHidden>
      <Animated.View style={[{ width: SHINE, height: height * 1.5, top: -height / 4 }, move]}>
        <Svg width="100%" height="100%">
          <Defs><LinearGradient id="shine" x1="0" y1="0" x2="1" y2="0">{[0, 0.28, 0].map((o, i) => <Stop key={i} offset={i / 2} stopColor={palette.onRunning} stopOpacity={o} />)}</LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#shine)" />
        </Svg>
      </Animated.View>
    </View>
  )
})

const CARD_H = 236, SHINE = 110
const s = StyleSheet.create({
  deck:   { marginHorizontal: -16, overflow: 'visible' },   // the pages reach the edges of the screen
  card:   { borderRadius: 20, overflow: 'hidden', justifyContent: 'flex-end' },
  glass:  { position: 'absolute', left: 16, top: 0, borderRadius: 20, overflow: 'hidden' },
  face:   { padding: 16, gap: 2 },
  plain:  { backgroundColor: palette.runningStrong },   // a race without a photo
  white:  { color: palette.onRunning },
  part:   { alignItems: 'center' },
  digits: { flexDirection: 'row' },
  digit:  { ...font.hero },
  clock:  { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 6 },
  hours:  { flexDirection: 'row', gap: 18 },
  dots:   { flexDirection: 'row', justifyContent: 'center', gap: 5, paddingTop: 10 },
  dot:    { height: 6, borderRadius: 3 },
})
