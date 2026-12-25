// RA-67: Home counts down to my races, first to last. The one thing in the app that moves all the time (FRONTEND_SPEC → Motion).
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { Easing, Keyframe, useReducedMotion } from 'react-native-reanimated'
import { left, moment } from '../races/countdown'
import { coming, distName, guessRun, type Mine } from '../races/races'
import { useUnits } from '../store/useProfileStore'
import { useMine } from '../store/useRaceStore'
import { useRunStore } from '../store/useRunStore'
import { fmtDateFull } from '../utils/format'
import { font, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { RacePicture } from './RacePicture'
import { Result } from './RaceCard'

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

function Clock({ all }: { all: Mine[] }) {
  const router = useRouter()
  const { dist } = useUnits()
  const now = useNow(true)
  const list = coming(all, now)
  const [id, setId] = useState<string | null>(null)
  const i = Math.max(0, list.findIndex(m => m.row.id === id)), m = list[i]
  const go = (n: 1 | -1) => { const next = list[i + n]; if (next) setId(next.row.id) }
  const swipe = Gesture.Pan().runOnJS(true).activeOffsetX([-20, 20]).failOffsetY([-12, 12]).enabled(list.length > 1)
    .onEnd(e => { if (Math.abs(e.translationX) > 40 || Math.abs(e.velocityX) > 500) go(e.translationX < 0 ? 1 : -1) })
  if (!m) return null   // the last one ended while the screen was open

  const l = left(moment(m.date, m.start, m.tz), now), km = m.row.distance_km
  const about = [fmtDateFull(m.date), km && distName(km, dist), m.start].filter(Boolean).join(' · ')
  const arrow = (n: 1 | -1) => {
    const off = !list[i + n]
    return (
      <TouchableOpacity style={s.arrow} disabled={off} onPress={() => go(n)} accessibilityRole="button" accessibilityLabel={n > 0 ? 'Next race' : 'Previous race'} accessibilityState={{ disabled: off }}>
        <Icon name={n > 0 ? 'chevron.right' : 'chevron.left'} size={15} color={off ? palette.inkQuaternary : palette.inkSecondary} weight="semibold" />
      </TouchableOpacity>
    )
  }
  return (
    <GestureDetector gesture={swipe}>
      <View style={s.card}>
        <TouchableOpacity activeOpacity={0.85} onPress={() => router.push(`/race/${m.race?.id ?? m.row.id}`)} accessibilityRole="button" accessibilityHint="Opens the race"
          accessibilityLabel={[m.name, about, l ? `${l.days} days, ${l.h} hours to go` : 'Race day'].join(', ')}>
          <RacePicture race={m.race} code={m.code} height={110} />
          <View style={s.body}>
            <Text style={[font.section, s.middle]}>{m.name}</Text>
            <Text style={[font.support, s.middle]}>{about}</Text>
            {m.race && !m.confirmed && <Text style={font.caption}>Date not confirmed yet</Text>}
            {l ? (
              <>
                <Part n={l.days} label={l.days === 1 ? 'day' : 'days'} size={52} />
                <View style={s.clock}>
                  <Part n={l.h} label="hours" size={28} pad /><Part n={l.m} label="min" size={28} pad /><Part n={l.s} label="sec" size={28} pad />
                </View>
              </>
            ) : <Text style={[font.hero, { color: palette.runningStrong, marginVertical: 12 }]}>Race day!</Text>}
          </View>
        </TouchableOpacity>
        {list.length > 1 && <View style={s.foot}>{arrow(-1)}<Text style={font.caption}>Race {i + 1} of {list.length}</Text>{arrow(1)}</View>}
      </View>
    </GestureDetector>
  )
}

const s = StyleSheet.create({
  card:   { ...shape.card, padding: 0, overflow: 'hidden' },
  body:   { alignItems: 'center', gap: 2, padding: 16 },
  middle: { textAlign: 'center' },
  part:   { alignItems: 'center' },
  digits: { flexDirection: 'row' },
  digit:  { ...font.hero },
  clock:  { flexDirection: 'row', gap: 26, marginTop: 6 },
  foot:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, paddingBottom: 6, marginTop: -8 },
  arrow:  { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
})
