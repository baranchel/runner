// The splits of a run as bars, across or upright: the longer, the faster (Bar, 2027-01-01 and 02).
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { Run } from '../types'
import { paceShare } from '../utils/chart'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { font, palette, splitBlue as BLUE } from '../utils/tokens'
import { useScrub } from './Chart'
import { distIn, fastestSplit, splitsIn, type DistUnit } from '../utils/units'

const ONE_LINE = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75, maxFontSizeMultiplier: 1.3 } as const
const SMALL = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.8, maxFontSizeMultiplier: 1.2 } as const
const MANY = 14                    // more rows than this are lower, so that a marathon stays one card
const TALL = 150, WIDEST = 56, GAP = 4, LABEL = 40   // upright: the fastest bar's height, the room of a bar, and of a text that is wider than its bar

export function SplitBars({ run, unit, upright = false }: { run: Run; unit: DistUnit; upright?: boolean }) {
  let from = 0
  const list = splitsIn(run, unit).map(x => { const km = x.km - from; from = x.km; return { km, pace: km > 0 ? x.timeSec / km : 0, hr: x.avgHr } }).filter(x => x.pace > 0)
  if (!list.length) return null
  const best = fastestSplit(run, unit), fastest = best?.pace ?? Math.min(...list.map(x => x.pace)), slowest = Math.max(...list.map(x => x.pace))
  const hasHr = list.some(x => x.hr != null)
  const rows: DistUnit = unit === 'mi' && run.splitsMi?.length ? 'mi' : 'km'   // without mile splits the rows are km, also for a miles user
  const full = (km: number) => distIn(km, rows) >= 0.99
  const isTop = (x: typeof list[number], i: number) => (best ? i + 1 === best.n : x.pace === fastest)
  const nameOf = (x: typeof list[number], i: number) => (full(x.km) ? String(i + 1) : distIn(x.km, rows).toFixed(2))
  const says = (x: typeof list[number], i: number) => [full(x.km) ? `${rows} ${i + 1}` : `Last ${fmtDistance(x.km, unit)}`, `${fmtPace(x.pace, unit)}`, x.hr != null && `heart rate ${x.hr}`, isTop(x, i) && 'fastest'].filter(Boolean).join(', ')

  if (upright) {
    const paces = list.map(x => fmtMMSS(x.pace / distIn(1, unit)))
    return <Upright bars={list.map((x, i) => ({ share: paceShare(x.pace, fastest, slowest), pace: paces[i], name: nameOf(x, i), says: says(x, i), top: isTop(x, i) }))} />
  }
  const low = list.length > MANY
  return (
    <View>
      <View style={s.row}>
        <Text style={[font.caption, s.no]}>{rows}</Text>
        <View style={s.track} />
        <Text style={[font.caption, s.pace]}>Pace</Text>
        {hasHr && <Text style={[font.caption, s.hr]}>HR</Text>}
      </View>
      {list.map((x, i) => {
        const top = isTop(x, i)
        return (
          <View key={i} style={[s.row, low ? s.low : s.split]} accessible accessibilityLabel={says(x, i)}>
            <Text style={[font.support, s.no]} {...ONE_LINE}>{nameOf(x, i)}</Text>
            <View style={s.track}><View style={[s.bar, low && s.barLow, { width: `${paceShare(x.pace, fastest, slowest) * 100}%`, backgroundColor: top ? BLUE.fast : BLUE.rest }]} /></View>
            <Text style={[font.support, s.value, s.pace]} {...ONE_LINE}>{fmtMMSS(x.pace / distIn(1, unit))}</Text>
            {hasHr && <Text style={[font.support, s.value, s.hr]} {...ONE_LINE}>{x.hr ?? '—'}</Text>}
          </View>
        )
      })}
    </View>
  )
}

interface Bar { share: number; pace: string; name: string; says: string; top: boolean }
/** All splits side by side, always within the card: few are as wide as WIDEST and stand in the middle, many get narrow and
 *  then only the fastest has its pace, and every 5th or 10th its number; a finger on the chart shows the pace of the bar under it. */
function Upright({ bars }: { bars: Bar[] }) {
  const [width, setWidth] = useState(0)
  const each = Math.min(WIDEST, width / bars.length), left = (width - each * bars.length) / 2
  const [on, scrub] = useScrub(x => Math.max(0, Math.min(bars.length - 1, Math.floor((x - left) / (each || 1)))))
  const wordy = each >= Math.max(...bars.map(x => x.pace.length)) * 6.2, step = each >= 16 ? 1 : bars.length <= 30 ? 5 : 10
  const gap = Math.min(GAP, each * 0.2), from = (i: number) => left + each * i, mid = (i: number) => from(i) + each / 2
  const room = wordy ? each : LABEL, wide = Math.max(each, 24)   // of a pace, of a number
  const at = (i: number, w: number) => Math.max(0, Math.min(width - w, mid(i) - w / 2))
  const hasPace = (i: number) => wordy || i === on || (bars[i].top && (on == null || Math.abs(mid(i) - mid(on)) >= LABEL))
  return (
    <View>
      <View style={s.chart} onLayout={e => setWidth(e.nativeEvent.layout.width)} {...(wordy ? null : scrub)}>
        {/* pointerEvents: the finger's place must be counted from the chart, not from the bar it is on */}
        {width > 0 && <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {bars.map((x, i) => {
            const h = x.share * TALL
            return (
              <View key={i} style={[s.column, { left: from(i), width: each }, on === i && s.chosen]} accessible accessibilityLabel={x.says}>
                <View style={[s.upright, { left: gap / 2, right: gap / 2, height: h, backgroundColor: x.top ? BLUE.fast : BLUE.rest }]} />
                {hasPace(i) && <Text style={[font.chart, s.label, { color: palette.ink, left: at(i, room) - from(i), minWidth: room, bottom: BELOW + h + 2 }]} {...SMALL}>{x.pace}</Text>}
                {(step === 1 || (i + 1) % step === 0) && <Text style={[font.chart, s.label, { left: at(i, wide) - from(i), minWidth: wide, bottom: 0 }]} {...SMALL}>{x.name}</Text>}
              </View>
            )
          })}
        </View>}
      </View>
    </View>
  )
}
const BELOW = 18   // the numbers under the bars

const s = StyleSheet.create({
  row:   { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  split: { minHeight: 34, borderRadius: 8 },
  no:    { width: 38 },
  track: { flex: 1 },
  bar:   { height: 18, borderRadius: 5 },
  low:    { minHeight: 24, borderRadius: 6 },
  barLow: { height: 12, borderRadius: 4 },
  chart:  { height: TALL + BELOW + 18 },
  column: { position: 'absolute', top: 0, bottom: 0 },
  chosen: { borderRadius: 6, backgroundColor: palette.fillSoft },
  upright: { position: 'absolute', bottom: BELOW, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  label:  { position: 'absolute', textAlign: 'center' },
  value: { color: palette.ink },
  pace:  { width: 54, textAlign: 'right' },
  hr:    { width: 38, textAlign: 'right' },
})
