// RA-68: a month as the page of a wall calendar. The next month: the page rolls up and away; the month before: it rolls back down.
// Knows nothing about races: a cell brings its tile. The movement is rollAt() in src/utils/motion.ts.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg'
import { addMonths, type Cell } from '../races/races'
import { BAND, rollAt, TURN_MS } from '../utils/motion'
import { font, paper, palette } from '../utils/tokens'
import type { WeekStart } from '../utils/units'
import { Icon } from './Icon'
import { popIn } from './Pop'

const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ROW = 44, HEIGHT = 356       // six weeks always, so nothing below moves
const RINGS = 12, SHADOW = 34      // SHADOW = how far the rolled paper darkens the month under it
const AROUND = 60                  // room around the page inside the cutting box, for its slant
const PIVOT = BAND * 0.7           // the page is cut here, a little above the lower edge of the rolled paper
const MAX_TEXT = 1.2               // the cells can't grow

export interface Look { text: string; fill: string | null; ink: string; line?: string; dot?: boolean }   // line = outline colour
interface PageProps {
  cells: (ym: string) => (Cell | null)[]
  look: (c: Cell) => Look | null    // the tile; null = just the date
  say: (c: Cell) => string          // for VoiceOver
  weekStart: WeekStart
  today: string
  picked: string | null
  pop: string | null                // a day whose tile has just come: it springs in
  onPick: (date: string) => void
}
type Props = PageProps & { ym: string; min: string; max: string; onMonth: (ym: string) => void }

/** ym is the parent's: arrows and swipes ask for another one once the page has turned; a new ym from outside turns the page too. */
export function WallCalendar({ ym, min, max, onMonth, ...page }: Props) {
  const still = useReducedMotion()
  const [width, setWidth] = useState(0)
  const [shown, setShown] = useState(ym)
  const [turn, setTurn] = useState<{ to: string; up: boolean } | null>(null)   // up = the page rolls away
  const u = useSharedValue(0)

  // refs: the turn's end still calls the land() of the render it began in. A month chosen meanwhile ("Today") wins; the effect then goes there.
  const latest = useRef(ym), from = useRef(ym)
  latest.current = ym
  const land = (to: string) => { setShown(to); setTurn(null); if (latest.current === from.current && to !== latest.current) onMonth(to) }
  const go = (to: string) => {
    if (turn || to === shown || (to < min && to < shown) || (to > max && to > shown)) return   // never further out, always back in
    from.current = ym
    if (still || !width) return land(to)
    const up = to > shown
    u.value = up ? 0 : 1   // before the turning page is drawn for the first time
    setTurn({ to, up })
  }
  useEffect(() => { if (!turn && ym !== shown) go(ym) }, [ym, shown, turn])   // from outside ("Today")
  useLayoutEffect(() => {
    if (turn) u.value = withTiming(turn.up ? 1 : 0, { duration: TURN_MS, easing: Easing.inOut(Easing.quad) }, done => { if (done) runOnJS(land)(turn.to) })
  }, [turn])
  const step = (n: 1 | -1) => go(addMonths(shown, n))

  const swipe = Gesture.Pan().runOnJS(true).activeOffsetX([-20, 20]).failOffsetY([-12, 12])
    .onEnd(e => { if (Math.abs(e.translationX) > 40 || Math.abs(e.velocityX) > 500) step(e.translationX < 0 ? 1 : -1) })

  // A box around the page whose lower edge is the slanted cut; its content is turned back, so the page itself stands still.
  const cut = useAnimatedStyle(() => { const r = rollAt(u.value, width, HEIGHT); return { transform: [{ translateY: r.y }, { rotate: `${r.turn}rad` }] } }, [width])
  const back = useAnimatedStyle(() => { const r = rollAt(u.value, width, HEIGHT); return { transform: [{ rotate: `${-r.turn}rad` }, { translateY: -r.y }] } }, [width])
  const band = useAnimatedStyle(() => { const r = rollAt(u.value, width, HEIGHT); return { opacity: r.show, transform: [{ translateY: r.y }, { rotate: `${r.turn}rad` }, { scaleY: r.band / BAND }] } }, [width])

  const lower = turn?.up ? turn.to : shown, upper = turn && (turn.up ? shown : turn.to)
  const bar = { onStep: step, first: shown <= min, last: shown >= max }
  return (
    <GestureDetector gesture={swipe}>
      <View style={s.box} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        <View style={[s.under, { left: 8, right: 8, bottom: -8 }]} />
        <View style={[s.under, { left: 4, right: 4, bottom: -4 }]} />
        {/* the turning page takes no touches, and the one under it must not either */}
        <View style={StyleSheet.absoluteFill} pointerEvents={turn ? 'none' : 'auto'}><Page ym={lower} {...page} {...bar} /></View>
        {upper && (
          <Animated.View style={[s.cut, cut]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Animated.View style={[s.back, back]}>
              <View style={[s.page, { left: AROUND, top: HEIGHT + AROUND, width }]}><Page ym={upper} {...page} {...bar} /></View>
            </Animated.View>
          </Animated.View>
        )}
        <Rings width={width} />
        {upper && <Animated.View style={[s.band, band]} pointerEvents="none"><Paper width={width + 14} /></Animated.View>}
      </View>
    </GestureDetector>
  )
}

const Page = memo(function Page({ ym, cells, look, say, weekStart, today, picked, pop, onPick, onStep, first, last }: PageProps & { ym: string; onStep: (n: 1 | -1) => void; first: boolean; last: boolean }) {
  const all = useMemo(() => cells(ym), [cells, ym])
  const arrow = (n: 1 | -1, off: boolean) => (
    <TouchableOpacity style={s.arrow} hitSlop={4} disabled={off} onPress={() => onStep(n)} accessibilityRole="button" accessibilityLabel={n > 0 ? 'Next month' : 'Previous month'} accessibilityState={{ disabled: off }}>
      <Icon name={n > 0 ? 'chevron.right' : 'chevron.left'} size={17} color={off ? palette.inkQuaternary : palette.inkSecondary} weight="semibold" />
    </TouchableOpacity>
  )
  return (
    <View style={s.sheet}>
      <View style={s.head}>
        <Text style={s.month} accessibilityRole="header" maxFontSizeMultiplier={MAX_TEXT}>{NAMES[Number(ym.slice(5)) - 1]} <Text style={s.year}>{ym.slice(0, 4)}</Text></Text>
        {arrow(-1, first)}{arrow(1, last)}
      </View>
      <View style={s.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {DAYS.map((_, i) => <Text key={i} style={s.weekday} maxFontSizeMultiplier={MAX_TEXT}>{DAYS[(i + weekStart) % 7]}</Text>)}
      </View>
      <View style={s.grid}>
        {all.map((c, i) => c ? <Day key={c.date} c={c} tile={look(c)} label={say(c)} today={c.date === today} on={c.date === picked} pop={c.date === pop} onPick={onPick} /> : <View key={i} style={s.cell} />)}
      </View>
    </View>
  )
})

function Day({ c, tile, label, today, on, pop, onPick }: { c: Cell; tile: Look | null; label: string; today: boolean; on: boolean; pop: boolean; onPick: (date: string) => void }) {
  return (
    <TouchableOpacity style={s.cell} activeOpacity={0.6} onPress={() => onPick(c.date)} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}>
      {tile ? (
        <>
          {/* the key: a day that had a tile already springs in too */}
          <Animated.View key={pop ? 'new' : 'tile'} entering={pop ? popIn(0) : undefined} style={[s.ring, (on || today) && { borderColor: palette.ink }]}>
            <View style={[s.tile, tile.fill != null && { backgroundColor: tile.fill }, tile.line != null && { borderWidth: 1.5, borderColor: tile.line }]}>
              <Text style={[s.code, { color: tile.ink }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={MAX_TEXT}>{tile.text}</Text>
            </View>
          </Animated.View>
          {tile.dot && <View style={s.dot} />}
          <View style={s.date}><Text style={s.dateText} maxFontSizeMultiplier={1}>{c.day}</Text></View>
          {c.more > 0 && <View style={s.more}><Text style={s.moreText} maxFontSizeMultiplier={1}>+{c.more}</Text></View>}
        </>
      ) : (
        <View style={[s.plain, on && { backgroundColor: palette.fill }, today && { backgroundColor: palette.ink }]}>
          <Text style={[s.day, today && { color: palette.card }]} maxFontSizeMultiplier={MAX_TEXT}>{c.day}</Text>
        </View>
      )}
    </TouchableOpacity>
  )
}

/** The rings of the binding, over both pages. */
const Rings = memo(function Rings({ width }: { width: number }) {
  if (!width) return null
  const gap = (width - 48 - 6) / (RINGS - 1)
  return (
    <Svg width={width} height={22} style={s.rings} pointerEvents="none">
      <Defs><LinearGradient id="ring" x1="0" y1="0" x2="1" y2="0">{paper.ring.map((c, i) => <Stop key={i} offset={i / 2} stopColor={c} />)}</LinearGradient></Defs>
      {Array.from({ length: RINGS }, (_, i) => <Rect key={i} x={24 + i * gap} y={1} width={6} height={20} rx={3} fill="url(#ring)" />)}
    </Svg>
  )
})

/** The back of the rolled page, and its shadow on the month under it. */
const Paper = memo(function Paper({ width }: { width: number }) {
  return (
    <Svg width={width} height={BAND + SHADOW}>
      <Defs>
        <LinearGradient id="paper" x1="0" y1="0" x2="0" y2="1">{paper.roll.map((c, i) => <Stop key={i} offset={[0, 0.35, 0.86, 1][i]} stopColor={c} />)}</LinearGradient>
        <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><Stop offset={0} stopColor={paper.shade} stopOpacity={0.16} /><Stop offset={1} stopColor={paper.shade} stopOpacity={0} /></LinearGradient>
      </Defs>
      <Rect x={9} y={BAND - 6} width={Math.max(0, width - 18)} height={SHADOW + 6} fill="url(#shade)" />
      <Rect x={0} y={0} width={width} height={BAND} rx={12} fill="url(#paper)" />
    </Svg>
  )
})

const s = StyleSheet.create({
  box:     { height: HEIGHT, marginTop: 12, marginBottom: 10 },
  under:   { position: 'absolute', height: 30, borderRadius: 14, backgroundColor: paper.under, borderWidth: 0.5, borderColor: paper.edge },
  sheet:   { flex: 1, backgroundColor: palette.card, borderRadius: 14, borderWidth: 0.5, borderColor: paper.edge, paddingTop: 20, paddingHorizontal: 8 },
  rings:   { position: 'absolute', left: 0, top: -9 },

  // the cutting box: its lower edge starts at the top of the page and is moved down to the cut
  cut:     { position: 'absolute', left: -AROUND, right: -AROUND, top: -(HEIGHT + AROUND), height: HEIGHT + AROUND, overflow: 'hidden', transformOrigin: 'bottom' },
  back:    { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'bottom' },
  page:    { position: 'absolute', height: HEIGHT },
  band:    { position: 'absolute', left: -7, right: -7, top: -PIVOT, height: BAND + SHADOW, transformOrigin: ['50%', PIVOT, 0] },

  head:    { flexDirection: 'row', alignItems: 'center', height: 32, paddingLeft: 8 },
  month:   { ...font.section, flex: 1 },
  year:    { color: palette.inkTertiary, fontWeight: '400' },
  arrow:   { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  week:    { flexDirection: 'row', height: 22, alignItems: 'center' },
  weekday: { ...font.chart, flex: 1, textAlign: 'center' },
  grid:    { flexDirection: 'row', flexWrap: 'wrap' },
  cell:    { width: `${100 / 7}%`, height: ROW, alignItems: 'center', justifyContent: 'center' },
  plain:   { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  day:     { ...font.body, fontSize: 15 },
  ring:    { padding: 1.5, borderWidth: 1.5, borderColor: 'transparent', borderRadius: 12 },
  tile:    { width: 34, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  code:    { fontSize: 12, fontWeight: '700' },
  date:    { position: 'absolute', right: 0, bottom: 0, backgroundColor: palette.card, borderRadius: 5, paddingHorizontal: 3 },
  dateText:{ ...font.chart, color: palette.ink, lineHeight: 13 },
  more:    { position: 'absolute', right: -1, top: 0, minWidth: 18, height: 15, borderRadius: 7.5, paddingHorizontal: 3, backgroundColor: palette.ink, alignItems: 'center', justifyContent: 'center' },
  moreText:{ ...font.chart, color: palette.card, fontWeight: '600', lineHeight: 14 },
  dot:     { position: 'absolute', left: 3, top: 2, width: 8, height: 8, borderRadius: 4, backgroundColor: palette.running },
})
