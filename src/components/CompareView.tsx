import { useState } from 'react'
import { useRouter } from 'expo-router'
import { Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { Circle, Line, Polyline, Svg, Text as SvgText } from 'react-native-svg'
import { Icon } from './Icon'
import { RunPickerList } from './RunPickerList'
import { useTypeMap } from '../store/useRunTypeStore'
import { useUnits, useZoneStarts } from '../store/useProfileStore'
import type { Run } from '../types'
import { COMPARE_METRICS, betterValue, distanceLabel, paceOf, paceTakeaway } from '../utils/compare'
import { fmtDate, fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { font, palette, runTypeColor, shape } from '../utils/tokens'
import { distIn, type DistUnit } from '../utils/units'

type Slot = 'a' | 'b'

// per-split pace in sec per `u` (km or mi); a partial last split uses its own length. `rows` = which splits to read.
function splitPaces(run: Run, rows: 'km' | 'mi', u: DistUnit): number[] {
  const splits = rows === 'mi' ? run.splitsMi! : run.splits
  return splits.map((sp, i) => {
    const len = sp.km - (i === 0 ? 0 : splits[i - 1].km)
    return (len > 0 ? sp.timeSec / len : sp.timeSec) / distIn(1, u)
  })
}

function SlotCard({ slot, run, onPress }: { slot: Slot; run: Run | null; onPress: () => void }) {
  const typeMap = useTypeMap()
  const { dist } = useUnits()
  const type = run?.typeId ? typeMap[run.typeId] : undefined
  return (
    <TouchableOpacity style={s.slot} activeOpacity={0.7} onPress={onPress}>
      <View style={s.slotTop}>
        <View style={s.slotLabelRow}>
          {run && <View style={[s.dot, { backgroundColor: type ? runTypeColor(type.hue) : palette.inkQuaternary }]} />}
          <Text style={s.slotLabel}>Run {slot.toUpperCase()}</Text>
        </View>
        <Icon name="chevron.down" size={11} color={palette.inkSecondary} weight="semibold" />
      </View>
      {run ? (
        <>
          <Text style={s.slotDate}>{fmtDate(run.date)}</Text>
          <Text style={s.slotMeta} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{fmtDistance(run.distanceKm, dist)} · {fmtPace(paceOf(run), dist)}</Text>
        </>
      ) : (
        <Text style={s.slotEmpty}>Pick a run</Text>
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

function PaceChart({ a, b }: { a: Run; b: Run }) {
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
        <View style={s.legendItem}><View style={[s.legendLine, { backgroundColor: INK }]} /><Text style={s.legendText}>{fmtDate(a.date)}</Text></View>
        <View style={s.legendItem}><View style={[s.legendLine, { backgroundColor: INK, opacity: 0.55 }]} /><Text style={s.legendText}>{fmtDate(b.date)}</Text></View>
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

function MetricsTable({ a, b }: { a: Run; b: Run }) {
  const [highlight, setHighlight] = useState(false)
  const router = useRouter()
  const starts = useZoneStarts()
  const units = useUnits()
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
        <Text style={[s.tHead, s.tCol]} onPress={() => router.push(`/run/${a.id}`)}>{fmtDate(a.date)} ›</Text>
        <Text style={[s.tHead, s.tCol]} onPress={() => router.push(`/run/${b.id}`)}>{fmtDate(b.date)} ›</Text>
      </View>
      {COMPARE_METRICS.map(m => {
        const va = m.get(a, starts)
        const vb = m.get(b, starts)
        const better = highlight ? betterValue(m, a, b, starts) : null
        return (
          <View key={m.label} style={[s.tRow, s.tDivider]}>
            <Text style={[s.tLabel, s.tLabelCol]}>{m.label}</Text>
            <Text style={[s.tCol, s.tValA, better === 'a' && s.tBetter]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{va == null ? '—' : m.fmt(va, units)}</Text>
            <Text style={[s.tCol, s.tValB, better === 'b' && s.tBetter]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{vb == null ? '—' : m.fmt(vb, units)}</Text>
          </View>
        )
      })}
    </View>
  )
}

// Run comparison from the Strides Figma: pick A/B on top, results fill in below.
export function CompareView({ initialA = null, initialB = null }: {
  initialA?: Run | null
  initialB?: Run | null
}) {
  const [slots, setSlots] = useState<Record<Slot, Run | null>>({ a: initialA, b: initialB })
  const [picking, setPicking] = useState<Slot | null>(null)
  const { a, b } = slots
  const { dist } = useUnits()
  const other = picking === 'a' ? b : picking === 'b' ? a : null

  return (
    <>
      <ScrollView contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
        <View style={s.header}>
          <Text style={s.title}>See how you’re growing.</Text>
          <Text style={s.subtitle}>Two runs. A little more perspective.</Text>
        </View>

        <View style={s.selectors}>
          {a && b && <Text style={s.kicker}>{distanceLabel(a, b)}</Text>}
          <View style={s.slots}>
            <SlotCard slot="a" run={a} onPress={() => setPicking('a')} />
            <SlotCard slot="b" run={b} onPress={() => setPicking('b')} />
          </View>
        </View>

        {a && b ? (
          <>
            <PaceChart a={a} b={b} />
            <Text style={s.headline}>{fmtDate(a.date)} vs {fmtDate(b.date)}</Text>
            <MetricsTable a={a} b={b} />
            <View style={s.takeaway}>
              <Text style={s.takeawayText}>{paceTakeaway(a, b, dist)}</Text>
            </View>
          </>
        ) : (
          <Text style={s.hint}>Pick two runs to compare.</Text>
        )}
      </ScrollView>

      <Modal visible={picking !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPicking(null)}>
        <View style={s.modal}>
          <View style={s.modalHeader}>
            <Text style={s.modalTitle}>Select run {picking?.toUpperCase()}</Text>
            <TouchableOpacity onPress={() => setPicking(null)} hitSlop={14} accessibilityLabel="Close">
              <Icon name="xmark" size={17} color={palette.inkSecondary} weight="semibold" />
            </TouchableOpacity>
          </View>
          <RunPickerList
            onPressRun={run => {
              if (picking) setSlots(prev => ({ ...prev, [picking]: run }))
              setPicking(null)
            }}
            disabledIds={other ? [other.id] : []}
          />
        </View>
      </Modal>
    </>
  )
}

const s = StyleSheet.create({
  content:  { ...shape.content, paddingTop: 14 },
  header:   { gap: 6 },
  title:    font.number,
  subtitle: font.support,

  selectors: { gap: 12 },
  kicker:    font.caption,
  slots:     { flexDirection: 'row', gap: 12 },
  slot:      { ...shape.card, flex: 1, minHeight: 110, gap: 8 },
  slotTop:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  slotLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot:       { width: 8, height: 8, borderRadius: 4 },
  slotLabel: { ...font.caption, fontWeight: '600' },
  slotDate:  font.stat,
  slotMeta:  { ...font.caption, color: palette.ink },   // "12.34 mi · 12:34/mi" at 13 pt is ~130 of the 133 pt inside a slot
  slotEmpty: { ...font.support, marginTop: 8 },
  hint:      { ...font.support, textAlign: 'center' },

  chartCard:  { ...shape.card, gap: 10 },
  chartTitle: font.bodyStrong,
  legend:     { flexDirection: 'row', alignItems: 'center', gap: 18 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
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
  tBetter:    { color: palette.runningStrong, fontWeight: '600' },

  takeaway:     shape.card,
  takeawayText: font.bodyStrong,

  modal:       shape.screen,
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 16 },
  modalTitle:  font.bodyStrong,
})
