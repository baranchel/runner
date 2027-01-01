// The splits of a run as bars: the longer, the faster (Bar, 2027-01-01). Tap a row for its distance and time.
import { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { Run } from '../types'
import { paceShare } from '../utils/chart'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { buttons, font, palette, shape } from '../utils/tokens'
import { distIn, fastestSplit, splitsIn, type DistUnit } from '../utils/units'

const ONE_LINE = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75, maxFontSizeMultiplier: 1.3 } as const
const FIRST = 12   // a marathon is long: the rest on a tap
const BLUE = { fast: '#2f6fe0', rest: '#7db0ff' } as const   // the blues of the pace chart

export function SplitBars({ run, unit }: { run: Run; unit: DistUnit }) {
  const [all, setAll] = useState(false)
  const [on, setOn] = useState<number | null>(null)
  let from = 0
  const list = splitsIn(run, unit).map(x => { const km = x.km - from; from = x.km; return { km, sec: x.timeSec, pace: km > 0 ? x.timeSec / km : 0, hr: x.avgHr } }).filter(x => x.pace > 0)
  if (!list.length) return null
  const best = fastestSplit(run, unit), fastest = best?.pace ?? Math.min(...list.map(x => x.pace)), slowest = Math.max(...list.map(x => x.pace))
  const hasHr = list.some(x => x.hr != null)
  const shown = all || list.length <= FIRST + 2 ? list : list.slice(0, FIRST)
  const rows: DistUnit = unit === 'mi' && run.splitsMi?.length ? 'mi' : 'km'   // without mile splits the rows are km, also for a miles user
  const full = (km: number) => distIn(km, rows) >= 0.99
  return (
    <View>
      <View style={s.row}>
        <Text style={[font.caption, s.no]}>{rows}</Text>
        <View style={s.track} />
        <Text style={[font.caption, s.pace]}>Pace</Text>
        {hasHr && <Text style={[font.caption, s.hr]}>HR</Text>}
      </View>
      {shown.map((x, i) => {
        const top = best ? i + 1 === best.n : x.pace === fastest
        return (
          <TouchableOpacity key={i} style={[s.row, s.split, on === i && s.on]} activeOpacity={0.7} onPress={() => setOn(on === i ? null : i)} accessibilityRole="button"
            accessibilityLabel={[full(x.km) ? `${rows} ${i + 1}` : `Last ${fmtDistance(x.km, unit)}`, `${fmtPace(x.pace, unit)}`, x.hr != null && `heart rate ${x.hr}`, top && 'fastest'].filter(Boolean).join(', ')}>
            <Text style={[font.support, s.no]} {...ONE_LINE}>{full(x.km) ? i + 1 : distIn(x.km, rows).toFixed(2)}</Text>
            <View style={s.track}><View style={[s.bar, { width: `${paceShare(x.pace, fastest, slowest) * 100}%`, backgroundColor: top ? BLUE.fast : BLUE.rest }]} /></View>
            <Text style={[font.support, s.value, s.pace]} {...ONE_LINE}>{fmtMMSS(x.pace / distIn(1, unit))}</Text>
            {hasHr && <Text style={[font.support, s.value, s.hr]} {...ONE_LINE}>{x.hr ?? '—'}</Text>}
          </TouchableOpacity>
        )
      })}
      <View style={s.foot}>
        <Text style={[font.caption, { flex: 1 }]}>{on != null && list[on] ? `${fmtDistance(list[on].km, unit)} in ${fmtMMSS(list[on].sec)}` : 'The longest bar is the fastest'}</Text>
        {list.length > shown.length && <TouchableOpacity style={buttons.link} hitSlop={10} onPress={() => setAll(true)} accessibilityRole="button"><Text style={buttons.linkText}>Show all {list.length}</Text></TouchableOpacity>}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  row:   { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  split: { minHeight: 34, borderRadius: 8 },
  on:    { backgroundColor: palette.fillSoft },
  no:    { width: 38 },
  track: { flex: 1 },
  bar:   { height: 18, borderRadius: 5 },
  value: { color: palette.ink },
  pace:  { width: 54, textAlign: 'right' },
  hr:    { width: 38, textAlign: 'right' },
  foot:  { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, marginTop: 8 },
})
