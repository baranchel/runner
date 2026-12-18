// Consistency heatmap on Progress (spec §6). The maths is in src/heatmap/heatmap.ts.
import { Fragment, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Rect, Svg, Text as SvgText } from 'react-native-svg'
import { heat, layout, pick, VIEWS, type View as HeatView } from '../heatmap/heatmap'
import { useUnits } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import { fmtDateFull, fmtDistance, MONTHS } from '../utils/format'
import { isoDate } from '../utils/profile'
import { font, heatColors, palette, shape } from '../utils/tokens'
import { Segmented } from './Segmented'
import { Chevron } from './ui'

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const CHAR = 0.6   // width of a digit / capital, in font sizes: centres text without textAnchor

export function Heatmap() {
  const router = useRouter()
  const runs = useRunStore(s => s.runs)
  const { dist: unit, weekStart } = useUnits()
  const [view, setView] = useState<HeatView>('20w')
  const [width, setWidth] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const today = isoDate(new Date())
  const h = useMemo(() => heat(runs, view, today, weekStart), [runs, view, today, weekStart])
  const l = layout(h, view, width)
  const day = h.days.find(d => d.date === picked)
  const { weeks, longestKm, daysRun } = h.stats

  const open = () => {
    const ids = runs.filter(r => r.date === picked).map(r => r.id)
    if (ids.length === 1) router.push(`/run/${ids[0]}`)
    else router.push({ pathname: '/achievements/runs', params: { from: picked!, to: picked! } })
  }
  const label = (x: number, y: number, text: string, color: string, key: string | number) => (
    <SvgText key={key} x={x} y={y} fontSize={font.chart.fontSize} fill={color}>{text}</SvgText>
  )

  return (
    <View style={s.card}>
      <View><Segmented options={VIEWS} value={view} onChange={v => { setView(v); setPicked(null) }} /></View>

      <Pressable
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        onPress={e => setPicked(pick(h.days, l, e.nativeEvent.locationX, e.nativeEvent.locationY)?.date ?? null)}
        accessibilityRole="image"
        accessibilityLabel={`Calendar of your runs: ${daysRun} ${daysRun === 1 ? 'day' : 'days'} run`}
        style={{ minHeight: l.height }}
      >
        {width > 0 && (
          <View pointerEvents="none">
            <Svg width={width} height={l.height}>
              {view === 'month'
                ? LETTERS.map((_, i) => label(i * (l.cw + l.gap) + l.cw / 2 - 4, 11, LETTERS[(i + weekStart) % 7], palette.inkSecondary, `w${i}`))
                // no room: before a month that starts right after the first column, and at the right edge
                : h.months.map((m, i) => ((i === 0 && h.months[1]?.col * (l.cw + l.gap) < 26) || m.col * (l.cw + l.gap) > width - 22 ? null
                  : label(m.col * (l.cw + l.gap), 11, MONTHS[m.month], palette.inkSecondary, `m${i}`)))}
              {h.days.map(d => {
                if (d.future && view !== 'month') return null
                const x = d.col * (l.cw + l.gap), y = l.top + d.row * (l.ch + l.gap), n = String(Number(d.date.slice(8)))
                const on = d.date === picked
                return (
                  <Fragment key={d.date}>
                    <Rect x={x} y={y} width={l.cw} height={l.ch} rx={Math.min(8, l.cw * 0.22)} fill={d.future ? palette.fillSoft : heatColors[d.level]} />
                    {on && <Rect x={x + 1} y={y + 1} width={l.cw - 2} height={l.ch - 2} rx={Math.min(7, l.cw * 0.2)} fill="none" stroke={palette.ink} strokeWidth={view === 'year' ? 1.5 : 2} />}
                    {view === 'month' && (
                      <SvgText x={x + l.cw / 2 - n.length * 13 * CHAR / 2} y={y + l.ch / 2 + 4.5} fontSize={13} fontWeight="500"
                        fill={d.future ? palette.inkTertiary : d.level >= 3 ? palette.onRunning : palette.ink}>{n}</SvgText>
                    )}
                  </Fragment>
                )
              })}
            </Svg>
          </View>
        )}
      </Pressable>

      {day ? (
        <TouchableOpacity style={s.day} disabled={day.km === 0} onPress={open} activeOpacity={0.6} accessibilityRole={day.km > 0 ? 'button' : undefined}>
          <Text style={[font.bodyStrong, { flex: 1 }]}>{fmtDateFull(day.date)}</Text>
          <Text style={font.support}>{day.km > 0 ? fmtDistance(day.km, unit) : 'No run'}</Text>
          {day.km > 0 && <Chevron />}
        </TouchableOpacity>
      ) : (
        <View style={s.day}>
          <Text style={[font.caption, { flex: 1 }]}>Tap a day to see its run</Text>
          <View style={s.legend} accessible accessibilityLabel={`Darker means more ${unit}`}>
            <Text style={font.caption}>Less</Text>
            {heatColors.map(c => <View key={c} style={[s.key, { backgroundColor: c }]} />)}
            <Text style={font.caption}>More {unit}</Text>
          </View>
        </View>
      )}

      <View style={shape.divider} />
      <View style={s.stats}>
        {([['Weeks in a row', String(weeks)], ['Longest run', longestKm > 0 ? fmtDistance(longestKm, unit) : '—'], ['Days run', String(daysRun)]] as const).map(([name, v]) => (
          <View key={name} style={s.stat} accessible>
            <Text style={font.stat} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
            <Text style={font.caption}>{name}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  card:   { ...shape.card, gap: 12 },
  day:    { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },   // same height with and without a day, so nothing jumps
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  key:    { width: 12, height: 12, borderRadius: 3 },
  stats:  { flexDirection: 'row', gap: 12 },
  stat:   { flex: 1, gap: 2 },
})
