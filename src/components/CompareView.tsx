import { useState } from 'react'
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { Circle, Line, Polyline, Svg, Text as SvgText } from 'react-native-svg'
import { Icon } from './Icon'
import { Face } from './Person'
import { Bone, Skeleton } from './Skeleton'
import { useTypeMap } from '../store/useRunTypeStore'
import { useProfileStore, useUnits } from '../store/useProfileStore'
import type { Run } from '../types'
import { betterValue, distanceLabel, firstName, hiddenText, metricsFor, noChart, paceOf, paceTakeaway, type CompareSide } from '../utils/compare'
import { fmtDate, fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { font, palette, runTypeColor, shape } from '../utils/tokens'
import { distIn, type DistUnit } from '../utils/units'

export type Slot = 'a' | 'b'
/** What a run is called: its date, or whose it is when the other one is someone else's (RA-53). */
const nameOf = (x: CompareSide, b: CompareSide) => (!b.person ? fmtDate(x.run.date) : x.person ? firstName(x.person) : 'You')

// per-split pace in sec per `u` (km or mi); a partial last split uses its own length. `rows` = which splits to read.
function splitPaces(run: Run, rows: 'km' | 'mi', u: DistUnit): number[] {
  const splits = rows === 'mi' ? run.splitsMi! : run.splits
  return splits.map((sp, i) => {
    const len = sp.km - (i === 0 ? 0 : splits[i - 1].km)
    return (len > 0 ? sp.timeSec / len : sp.timeSec) / distIn(1, u)
  })
}

/** side null = it is loading, or couldn't be loaded. people = the other run is someone else's, so the slots say whose they are. */
function SlotCard({ slot, side, people, onPress }: { slot: Slot; side: CompareSide | null; people: boolean; onPress: () => void }) {
  const typeMap = useTypeMap()
  const me = useProfileStore(s => s.profile)
  const { dist } = useUnits()
  const run = side?.run
  const type = run?.typeId ? typeMap[run.typeId] : undefined
  const mine = [me?.first_name, me?.last_name].filter(Boolean).join(' ')
  return (
    <TouchableOpacity style={s.slot} activeOpacity={0.7} onPress={onPress} accessibilityRole="button" accessibilityHint="Chooses another run">
      <View style={s.slotTop}>
        <View style={s.slotLabelRow}>
          {people ? side && <Face name={side.person?.name ?? mine} photo={side.person ? side.person.photo : me?.photo} size={22} />
            : <View style={[s.dot, { backgroundColor: type ? runTypeColor(type.hue) : palette.inkQuaternary }]} />}
          <Text style={s.slotLabel} numberOfLines={1}>{people && side ? (side.person ? firstName(side.person) : 'You') : `Run ${slot.toUpperCase()}`}</Text>
        </View>
        <Icon name="chevron.down" size={11} color={palette.inkSecondary} weight="semibold" />
      </View>
      {run && (
        <>
          <Text style={s.slotDate}>{fmtDate(run.date)}</Text>
          <Text style={s.slotMeta} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{[fmtDistance(run.distanceKm, dist), ...(run.distanceKm > 0 ? [fmtPace(paceOf(run), dist)] : [])].join(' · ')}</Text>
        </>
      )}
    </TouchableOpacity>
  )
}

const CH = 150          // svg height
const PAD_L = 36        // y-label column
const PAD_T = 8
const PAD_B = 22        // x labels
const INK = palette.ink
const AXIS = { fill: palette.inkSecondary, fontSize: font.chart.fontSize }

function PaceChart({ a: sa, b: sb }: { a: CompareSide; b: CompareSide }) {
  const a = sa.run, b = sb.run
  const [w, setW] = useState(0)
  const { dist } = useUnits()
  // real mile splits when both runs have them; else the km rows with their pace shown per mile
  const rows = dist === 'mi' && a.splitsMi?.length && b.splitsMi?.length ? 'mi' : 'km'
  const pa = splitPaces(a, rows, dist)
  const pb = splitPaces(b, rows, dist)
  const n = Math.max(pa.length, pb.length)
  const all = [...pa, ...pb]
  // nice 20s bounds around the data; faster (lower sec) on top
  const lo = Math.floor((Math.min(...all) - 5) / 20) * 20
  const hi = Math.ceil((Math.max(...all) + 5) / 20) * 20
  const ticks = [lo, Math.round((lo + hi) / 2), hi]
  const plotH = CH - PAD_T - PAD_B
  const plotW = w - PAD_L - 8
  const x = (i: number) => PAD_L + 6 + (n > 1 ? (i / (n - 1)) * (plotW - 6) : plotW / 2)
  const y = (p: number) => PAD_T + ((p - lo) / (hi - lo || 1)) * plotH
  const pts = (ps: number[]) => ps.map((p, i) => `${x(i)},${y(p)}`).join(' ')
  const showX = (i: number) => n <= 10 || i % 2 === 0 || i === n - 1

  return (
    <View style={s.chartCard}>
      <Text style={s.chartTitle}>Pace by {rows === 'mi' ? 'mile' : 'kilometer'}</Text>
      <View style={s.legend}>
        <View style={s.legendItem}><View style={[s.legendLine, { backgroundColor: INK }]} /><Text style={s.legendText} numberOfLines={1}>{nameOf(sa, sb)}</Text></View>
        <View style={s.legendItem}><View style={[s.legendLine, { backgroundColor: INK, opacity: 0.55 }]} /><Text style={s.legendText} numberOfLines={1}>{nameOf(sb, sb)}</Text></View>
        <Text style={[s.legendText, s.legendUnit]}>{`min/${dist}`}</Text>
      </View>
      <View onLayout={e => setW(e.nativeEvent.layout.width)}>
        {w > 0 && (
          <Svg width={w} height={CH}>
            {ticks.map(t => (
              <Line key={t} x1={PAD_L} y1={y(t)} x2={w} y2={y(t)} stroke={palette.separatorStrong} strokeWidth={1} />
            ))}
            {ticks.map(t => (
              <SvgText key={`l${t}`} x={0} y={y(t) + 4} {...AXIS}>
                {fmtMMSS(t)}
              </SvgText>
            ))}
            <Polyline points={pts(pb)} fill="none" stroke={INK} strokeOpacity={0.55} strokeWidth={2} strokeDasharray="5 4" />
            <Polyline points={pts(pa)} fill="none" stroke={INK} strokeWidth={2.5} />
            {pa.map((p, i) => <Circle key={i} cx={x(i)} cy={y(p)} r={3} fill={INK} />)}
            {Array.from({ length: n }, (_, i) => showX(i) && (
              <SvgText key={`x${i}`} x={x(i) - 3} y={CH - 4} {...AXIS}>
                {i + 1}
              </SvgText>
            ))}
          </Svg>
        )}
      </View>
      <Text style={s.axisTitle}>{rows === 'mi' ? 'Miles' : 'Kilometers'}</Text>
    </View>
  )
}

function MetricsTable({ a, b, onOpen }: { a: CompareSide; b: CompareSide; onOpen: (slot: Slot) => void }) {
  const [highlight, setHighlight] = useState(false)
  const units = useUnits()
  const hidden = hiddenText(b)
  return (
    <View style={s.tableWrap}>
      <View style={s.toggleRow}>
        <Text style={s.toggleLabel}>Highlight better results</Text>
        <Switch
          value={highlight}
          onValueChange={setHighlight}
          trackColor={{ true: palette.running, false: palette.fill }}
          ios_backgroundColor={palette.fill}
        />
      </View>
      <View style={s.tRow}>
        <View style={s.tLabelCol} />
        <Text style={[s.tHead, s.tCol]} numberOfLines={1} onPress={() => onOpen('a')} accessibilityRole="button" accessibilityHint="Opens the run">{nameOf(a, b)}</Text>
        <Text style={[s.tHead, s.tCol]} numberOfLines={1} onPress={() => onOpen('b')} accessibilityRole="button" accessibilityHint="Opens the run">{nameOf(b, b)}</Text>
      </View>
      {metricsFor(b).map(m => {
        const va = m.get(a)
        const vb = m.get(b)
        const better = highlight ? betterValue(m, a, b) : null
        return (
          <View key={m.label} style={[s.tRow, s.tDivider]}>
            <Text style={[s.tLabel, s.tLabelCol]}>{m.label}</Text>
            <Text style={[s.tCol, s.tValA, better === 'a' && s.tBetter]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{va == null ? '—' : m.fmt(va, units)}</Text>
            <Text style={[s.tCol, s.tValB, better === 'b' && s.tBetter]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{vb == null ? '—' : m.fmt(vb, units)}</Text>
          </View>
        )
      })}
      {hidden && <Text style={[font.caption, s.hidden]}>{hidden}</Text>}
    </View>
  )
}

// Run comparison from the Strides Figma: A/B on top, results below. The screen says which runs; a tap on a slot asks for another.
export function CompareView({ a, b, people, note, onPick, onOpen }: {
  a: CompareSide
  b: CompareSide | null   // null = someone else's run that is loading, or couldn't be loaded
  people: boolean         // run B is someone else's
  note?: { text: string; onPress?: () => void }   // why there is no run B; without it, it is loading
  onPick: (slot: Slot) => void
  onOpen: (slot: Slot) => void
}) {
  const { dist } = useUnits()
  const noSplits = b && noChart(a, b, dist)
  const takeaway = b && paceTakeaway(a, b, dist)
  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <View style={s.header}>
        <Text style={s.title} accessibilityRole="header">Compare runs</Text>
      </View>

      <View style={s.selectors}>
        {b && <Text style={s.kicker}>{distanceLabel(a.run, b.run)}</Text>}
        <View style={s.slots}>
          <SlotCard slot="a" side={a} people={people} onPress={() => onPick('a')} />
          <SlotCard slot="b" side={b} people={people} onPress={() => onPick('b')} />
        </View>
      </View>

      {b ? (
        <>
          {noSplits ? <Text style={[shape.card, font.support]}>{noSplits}</Text> : <PaceChart a={a} b={b} />}
          {!people && <Text style={s.headline}>{fmtDate(a.run.date)} vs {fmtDate(b.run.date)}</Text>}
          <MetricsTable a={a} b={b} onOpen={onOpen} />
          {takeaway && <View style={s.takeaway}><Text style={s.takeawayText}>{takeaway}</Text></View>}
        </>
      ) : note ? (
        <TouchableOpacity accessibilityRole={note.onPress ? 'button' : undefined} disabled={!note.onPress} onPress={note.onPress} activeOpacity={0.7}><Text style={s.hint}>{note.text}</Text></TouchableOpacity>
      ) : (
        <Skeleton style={s.bones}><Bone h={CH + 80} r={14} /><Bone h={360} r={14} /></Skeleton>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content:  { ...shape.content, paddingTop: 14 },
  header:   { gap: 6 },
  title:    font.number,

  selectors: { gap: 12 },
  kicker:    font.caption,
  slots:     { flexDirection: 'row', gap: 12 },
  slot:      { ...shape.card, flex: 1, minHeight: 110, gap: 8 },
  slotTop:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  slotLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  dot:       { width: 8, height: 8, borderRadius: 4 },
  slotLabel: { ...font.caption, fontWeight: '600', flexShrink: 1 },
  slotDate:  font.stat,
  slotMeta:  { ...font.caption, color: palette.ink },   // "12.34 mi · 12:34/mi" at 13 pt is ~130 of the 133 pt inside a slot
  hint:      { ...font.support, textAlign: 'center', marginTop: 24 },
  bones:     { gap: 12 },

  chartCard:  { ...shape.card, gap: 10 },
  chartTitle: font.bodyStrong,
  legend:     { flexDirection: 'row', alignItems: 'center', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  legendLine: { width: 15, height: 3, borderRadius: 1 },
  legendText: { ...font.caption, color: palette.ink },
  legendUnit: { marginLeft: 'auto' },
  axisTitle:  { ...font.caption, textAlign: 'center' },

  headline:   font.bodyStrong,
  // columns on a 375 pt phone (311 pt inside the card): two value columns of 84 hold "100.25 km" (75 pt at 15 pt), the label takes the rest
  tableWrap:  { ...shape.card, paddingVertical: 8 },
  toggleRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  toggleLabel: { ...font.support, color: palette.ink },
  tRow:       { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  tDivider:   { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separatorStrong },
  tLabelCol:  { flex: 1 },
  tCol:       { width: 84, textAlign: 'center' },
  tHead:      { ...font.caption, fontWeight: '600' },
  tLabel:     font.support,
  tValA:      { ...font.support, fontWeight: '600', color: palette.ink },
  tValB:      font.support,
  hidden:     { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separatorStrong },
  tBetter:    { color: palette.runningStrong, fontWeight: '600' },

  takeaway:     shape.card,
  takeawayText: font.bodyStrong,
})
