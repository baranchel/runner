import React, { useRef, useState } from 'react'
import { PanResponder, View } from 'react-native'
import { Circle, Line, Path, Rect, Svg, Text as SvgText } from 'react-native-svg'
import type { Bucket } from '../insights/summary'
import { topRound } from '../utils/chart'
import { fmtDate, fmtMMSS, fmtPace, MONTHS } from '../utils/format'
import { distIn, type DistUnit } from '../utils/units'
import { font, palette, runColors } from '../utils/tokens'

// axis text: 11 pt, system font. SVG text sizes are in viewBox units, so it draws about 10 % larger on a phone.
const AXIS = { fill: palette.inkSecondary, fontSize: font.chart.fontSize }

/** Touch and drag to read a chart: the index under the finger, null when it lifts. `indexAt` gets x in points. */
export function useScrub(indexAt: (x: number) => number) {
  const [active, setActive] = useState<number | null>(null)
  const read = useRef(indexAt)
  read.current = indexAt   // the responder is made once; this keeps it on the current data and width
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: e => setActive(read.current(e.nativeEvent.locationX)),
    onPanResponderMove: e => setActive(read.current(e.nativeEvent.locationX)),
    onPanResponderRelease: () => setActive(null),
    onPanResponderTerminate: () => setActive(null),
  })).current
  return [active, pan.panHandlers] as const
}

const CHAR_W = AXIS.fontSize * 0.6   // tabular digit advance
const bubbleSize = (lines: string[]) => ({ w: Math.max(...lines.map(l => l.length)) * CHAR_W + 12, h: 6 + 13 * lines.length })

/** Dark label with the value under the finger, kept between 0 and `maxX`. The last line is the value. */
function Bubble({ x, y, maxX, lines }: { x: number; y: number; maxX: number; lines: string[] }) {
  const { w, h } = bubbleSize(lines)
  const left = Math.max(0, Math.min(x - w / 2, maxX - w))
  return (
    <>
      <Rect x={left} y={y} width={w} height={h} rx={4} fill={palette.ink} />
      {/* manual centering — textAnchor is ignored in this rn-svg build */}
      {lines.map((l, i) => (
        <SvgText key={i} x={left + (w - l.length * CHAR_W) / 2} y={y + 13 + 13 * i} {...AXIS} fill={palette.card} fillOpacity={i < lines.length - 1 ? 0.7 : 1}>{l}</SvgText>
      ))}
    </>
  )
}
const DOTTED = { stroke: palette.separatorStrong, strokeWidth: 1, strokeDasharray: '1 3' }

const R_LABEL = 28   // right-side label column
const DOT_Y   = 14
const DOT_H   = 86
const DOT_TL  = 20
const DOT_VW  = 300

function fmtElapsed(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

// HR range bars — each bar spans min→max bpm of a time window (run.hrCurve)
export function HrRangeBarsChart({ bars, timeSec, plotH = DOT_H }: {
  bars: [number, number][]
  timeSec: number
  plotH?: number
}) {
  const [svgWidth, setSvgWidth] = useState(0)

  const vh = DOT_Y + plotH + DOT_TL
  const renderH = svgWidth * vh / DOT_VW   // aspect-matched: fills width, no letterbox
  const plotW = DOT_VW - R_LABEL
  const dataMin = Math.min(...bars.map(b => b[0]))
  const dataMax = Math.max(...bars.map(b => b[1]))
  const range = dataMax - dataMin || 1
  const toY = (v: number) => DOT_Y + plotH - ((v - dataMin) / range) * plotH
  const m = bars.length
  const slotW = plotW / m
  const barW = Math.max(1.5, slotW * 0.6)
  const barCx = (i: number) => (i + 0.5) * slotW

  const tl = [0, Math.round(timeSec / 2), timeSec]
  const tlX = [5, plotW / 2, plotW]   // inset so start labels don't touch the edges
  const tlAnchor = ['start', 'middle', 'end'] as const

  // uniform scale, no letterbox: viewBox x = touch x * DOT_VW / width
  const [activeIdx, scrub] = useScrub(x => Math.max(0, Math.min(m - 1, Math.floor((x * DOT_VW) / svgWidth / slotW))))

  const activeX   = activeIdx !== null ? barCx(activeIdx) : null
  const activeLo  = activeIdx !== null ? bars[activeIdx][0] : null
  const activeHi  = activeIdx !== null ? bars[activeIdx][1] : null

  // elapsed time + min–max bpm above the active bar; below it if it would leave the top
  const tip = activeIdx !== null
    ? [fmtElapsed(Math.round(((activeIdx + 0.5) / m) * timeSec)), `${activeLo}–${activeHi} bpm`] : []
  const tipAbove = activeHi !== null ? toY(activeHi) - 38 : 0
  const tipY = tipAbove >= 2 || activeLo === null ? tipAbove : toY(activeLo) + 6

  return (
    <View
      onLayout={e => setSvgWidth(e.nativeEvent.layout.width)}
      {...scrub}
    >
      {svgWidth > 0 && (
        <Svg viewBox={`0 0 ${DOT_VW} ${vh}`} width={svgWidth} height={renderH}>
          {bars.map(([lo, hi], i) => (
            <Rect
              key={i}
              x={barCx(i) - barW / 2}
              y={toY(hi)}
              width={barW}
              height={Math.max(2, toY(lo) - toY(hi))}
              rx={barW / 2}
              fill={runColors.hr}
              fillOpacity={activeIdx === null || activeIdx === i ? 0.9 : 0.3}
            />
          ))}

          {/* scrubber */}
          {activeIdx !== null && activeX !== null && (
            <>
              <Line
                x1={activeX} y1={DOT_Y} x2={activeX} y2={DOT_Y + plotH}
                stroke={palette.ink} strokeOpacity={0.25} strokeWidth={1}
              />
              <Bubble x={activeX} y={tipY} maxX={plotW} lines={tip} />
            </>
          )}

          {/* right-side min/max aligned to actual data positions */}
          {activeIdx === null && (
            <>
              <SvgText x={DOT_VW - 2} y={toY(dataMax) + 4} textAnchor="end" {...AXIS}>
                {dataMax}
              </SvgText>
              <SvgText x={DOT_VW - 2} y={toY(dataMin) + 8} textAnchor="end" {...AXIS}>
                {dataMin}
              </SvgText>
            </>
          )}

          <Line x1={0} y1={DOT_Y + plotH + 6} x2={plotW} y2={DOT_Y + plotH + 6}
            stroke={palette.separatorStrong} strokeWidth={0.5} />
          {tl.map((t, i) => (
            <SvgText key={i} x={tlX[i]} y={vh - 2} {...AXIS} textAnchor={tlAnchor[i]}>
              {fmtElapsed(t)}
            </SvgText>
          ))}
        </Svg>
      )}
    </View>
  )
}

const P_L_LABEL    = 36    // left column: pace scale (2:00–12:00); "12:00" at 11 pt needs about 30
const P_R_LABEL    = 32    // right column: avg pace callout
const P_BAR_Y      = 10
const P_TOP_MARGIN = 26    // room above 2:00 so faster paces still register
const P_BOT_MARGIN = 26    // room below 12:00 so slower paces still register
const P_GRID_H     = 240   // height of the 2:00–12:00 band (bigger = more space between marks)
const P_BAR_H      = P_TOP_MARGIN + P_GRID_H + P_BOT_MARGIN
const P_VW         = 300
const P_VH         = P_BAR_Y + P_BAR_H + 6

// fixed absolute pace axis: 2:00/km at the top of the band, 12:00/km at the
// bottom, gridline label every 1:00. Faster pace = taller bar. Paces beyond
// 2:00/12:00 spill into the top/bottom margins before clamping.
const P_PACE_TOP = 120   // 2:00 / km
const P_PACE_BOT = 720   // 12:00 / km
const P_MARKS: number[] = []
for (let sec = P_PACE_TOP; sec <= P_PACE_BOT; sec += 60) P_MARKS.push(sec)

// fixed blue palette — work bars bold, rest brighter, warmup/cooldown muted
export type PaceKind = 'work' | 'rest' | 'ends'
const PACE_STYLE: Record<PaceKind, { fill: string; opacity: number }> = {
  work: { fill: '#2f6fe0', opacity: 1 },     // bold deep blue
  rest: { fill: '#7db0ff', opacity: 1 },     // brighter/lighter blue
  ends: { fill: '#3b82f6', opacity: 0.5 },   // warmup + cooldown, muted same tone
}
const PACE_AVG_COLOR = palette.ink   // line and number (Bar, 2026-12-18): the light blue was almost invisible

export interface PaceBar { pace: number; kind: PaceKind; dist: number }

export function PaceBarsChart({ bars, avgPace, unit }: {
  bars: PaceBar[]
  avgPace: number
  unit: DistUnit   // the y-scale stays s/km; only the axis labels are in the user's unit
}) {
  const [svgWidth, setSvgWidth] = useState(0)

  const n = bars.length
  const barAreaW = P_VW - P_L_LABEL - P_R_LABEL
  const plotLeft = P_L_LABEL
  const plotRight = P_VW - P_R_LABEL
  const baseY = P_BAR_Y + P_BAR_H

  // bar width reflects split distance: each slot is proportional to its dist
  const GAP = 2
  const totalDist = bars.reduce((s, b) => s + (b.dist > 0 ? b.dist : 0), 0) || 1
  let cum = 0
  const slots = bars.map(b => {
    const w = ((b.dist > 0 ? b.dist : 0) / totalDist) * barAreaW
    const x0 = plotLeft + (cum / totalDist) * barAreaW
    cum += b.dist > 0 ? b.dist : 0
    return { x0, w, cx: x0 + w / 2 }
  })

  // fixed axis: 2:00 at yTop, 12:00 at yBot; slope stays linear beyond the
  // band so faster/slower paces spill into the margins, then clamp to the chart
  const yTop  = P_BAR_Y + P_TOP_MARGIN
  const slope = P_GRID_H / (P_PACE_BOT - P_PACE_TOP)
  const paceToY = (p: number) =>
    Math.min(baseY, Math.max(P_BAR_Y, yTop + (p - P_PACE_TOP) * slope))
  const avgY = paceToY(avgPace)
  const barCx = (i: number) => slots[i].cx

  // svg height matches the viewBox aspect, so the scale is uniform with no
  // letterbox: viewBox x = touch x * P_VW / width
  const [activeIdx, scrub] = useScrub(x => {
    const vbX = (x * P_VW) / svgWidth
    const i = slots.findIndex(s => vbX < s.x0 + s.w)
    return i < 0 ? n - 1 : i
  })

  const activeX = activeIdx !== null ? barCx(activeIdx) : null

  return (
    <View
      onLayout={e => setSvgWidth(e.nativeEvent.layout.width)}
      {...scrub}
    >
      {svgWidth > 0 && (
        <Svg viewBox={`0 0 ${P_VW} ${P_VH}`} width={svgWidth} height={svgWidth * P_VH / P_VW}>
          {/* pace gridlines + scale labels every 1:00 */}
          {P_MARKS.map(g => {
            const gy = paceToY(g)
            return (
              <React.Fragment key={g}>
                <Line x1={plotLeft} y1={gy} x2={plotRight} y2={gy}
                  {...DOTTED} />
                <SvgText x={P_L_LABEL - 4} y={gy + 3} textAnchor="end" {...AXIS}>
                  {fmtMMSS(g / distIn(1, unit))}
                </SvgText>
              </React.Fragment>
            )
          })}

          {bars.map(({ pace, kind }, i) => {
            const y = paceToY(pace)
            const style = PACE_STYLE[kind]
            const dim = activeIdx !== null && activeIdx !== i
            const w = Math.max(2, slots[i].w - GAP)
            return (
              <Path
                key={i}
                d={topRound(slots[i].x0 + (slots[i].w - w) / 2, y, w, baseY - y, 3)}
                fill={style.fill}
                fillOpacity={dim ? style.opacity * 0.3 : style.opacity}
              />
            )
          })}

          {/* avg dashed line + callout */}
          <Line
            x1={plotLeft} y1={avgY} x2={plotRight} y2={avgY}
            stroke={PACE_AVG_COLOR} strokeOpacity={0.9} strokeWidth={1}
            strokeDasharray="4 3"
          />
          <SvgText x={P_VW - 2} y={avgY + 3} textAnchor="end" {...AXIS} fill={PACE_AVG_COLOR}>
            {fmtMMSS(avgPace / distIn(1, unit))}
          </SvgText>

          {/* scrubber */}
          {activeIdx !== null && activeX !== null && (
            <>
              <Line
                x1={activeX} y1={P_BAR_Y} x2={activeX} y2={baseY}
                stroke={palette.ink} strokeOpacity={0.25} strokeWidth={1}
              />
              <Bubble x={activeX} y={P_BAR_Y - 2} maxX={P_VW} lines={[fmtPace(bars[activeIdx].pace, unit)]} />
            </>
          )}
        </Svg>
      )}
    </View>
  )
}

// ─── Insights (RA-29) ────────────────────────────────────────────────────────
// Real data only. line = readings (group colour line + 12 % fill, last point dotted);
// bars = totals (past buckets 40 % opacity, latest solid).

type TrendPoint = { date: string; value: number }

export function Sparkline({ points, kind, color, height = 30, ring = palette.card }: {
  points: TrendPoint[]; kind: 'line' | 'bars'; color: string; height?: number
  ring?: string   // end-dot outline = the card's background
}) {
  const [w, setW] = useState(0)
  const n = points.length
  let body: React.ReactNode = null
  if (w > 0 && n > 0) {
    const v = points.map(p => p.value)
    if (kind === 'bars') {
      const gap = Math.min(3, w / n * 0.3), bw = Math.max(1, (w - gap * (n - 1)) / n), max = Math.max(...v) || 1
      body = v.map((x, i) => {
        const bh = Math.max(2, (height - 2) * x / max)
        return <Path key={i} d={topRound(i * (bw + gap), height - bh, bw, bh, 2)} fill={color} opacity={i === n - 1 ? 1 : 0.4} />
      })
    } else {
      const p = 4, min = Math.min(...v), range = (Math.max(...v) - min) || 1
      const X = (i: number) => (n === 1 ? w / 2 : p + i * (w - 2 * p) / (n - 1))
      const Y = (x: number) => p + (height - 2 * p) * (1 - (x - min) / range)
      const d = v.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x).toFixed(1)}`).join(' ')
      body = <>
        {n > 1 && <Path d={`${d} L${X(n - 1)} ${height} L${X(0)} ${height} Z`} fill={color} opacity={0.12} />}
        {n > 1 && <Path d={d} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />}
        <Circle cx={X(n - 1)} cy={Y(v[n - 1])} r={3.2} fill={color} stroke={ring} strokeWidth={2} />
      </>
    }
  }
  return (
    <View style={{ height }} onLayout={e => setW(e.nativeEvent.layout.width)}>
      {body && <Svg width={w} height={height}>{body}</Svg>}
    </View>
  )
}

const when = (iso: string, b: Bucket) =>
  (b === 'month' ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : b === 'week' ? `Week of ${fmtDate(iso)}` : fmtDate(iso))

/** Detail chart: 3 dotted gridlines with values on the right, 3 date labels below. Touch and drag reads a point.
 *  `bucket` = what one point covers, for the date in the label. */
export function TrendChart({ points, kind, color, format, bucket, height = 190 }: {
  points: TrendPoint[]; kind: 'line' | 'bars'; color: string; format: (v: number) => string; bucket: Bucket; height?: number
}) {
  const [w, setW] = useState(0)
  const n = points.length
  const pl = 4, pr = 48, pt = 28, pb = 22   // pt: room for the label under the finger; pr: value labels such as "55.2 ms" at 11 pt
  const plotW = w - pl - pr
  const [active, scrub] = useScrub(x => {
    const at = (x - pl) / plotW
    return Math.max(0, Math.min(n - 1, kind === 'bars' ? Math.floor(at * n) : Math.round(at * (n - 1))))
  })
  const on = active !== null && active < n ? active : null   // a period switch can shorten the list
  let body: React.ReactNode = null
  if (w > 0 && n > 0) {
    const v = points.map(p => p.value)
    const lo = kind === 'bars' ? 0 : Math.min(...v), hi = Math.max(...v)
    const pad = kind === 'bars' ? 0 : ((hi - lo) || 1) * 0.1
    const min = lo - pad, max = hi + pad, range = (max - min) || 1
    const plotH = height - pt - pb
    const Y = (x: number) => pt + plotH * (1 - (x - min) / range)
    const grid = [min, (min + max) / 2, max].map((g, i) => (
      <React.Fragment key={`g${i}`}>
        <Line x1={pl} x2={pl + plotW} y1={Y(g)} y2={Y(g)} {...DOTTED} />
        <SvgText x={w - pr + 6} y={Y(g) + 4} {...AXIS}>{format(g)}</SvgText>
      </React.Fragment>
    ))
    const idx = n === 1 ? [0] : n === 2 ? [0, 1] : [0, Math.floor((n - 1) / 2), n - 1]
    const X = (i: number) => (n === 1 ? pl + plotW / 2 : pl + i * plotW / (n - 1))
    const anchors = (n === 2 ? ['start', 'end'] : ['start', 'middle', 'end']) as ('start' | 'middle' | 'end')[]
    const dates = idx.map((i, k) => (
      <SvgText key={`d${k}`} x={X(i)} y={height - 4} {...AXIS}
        textAnchor={n === 1 ? 'middle' : anchors[k]}>{fmtDate(points[i].date)}</SvgText>
    ))
    let marks: React.ReactNode
    const slot = plotW / n
    if (kind === 'bars') {
      const bw = Math.max(1.5, slot * 0.6)
      marks = v.map((x, i) => (
        <Path key={i} d={topRound(pl + i * slot + (slot - bw) / 2, Y(x), bw, Math.max(1, Y(0) - Y(x)))}
          fill={color} opacity={on !== null ? (i === on ? 1 : 0.3) : i === n - 1 ? 1 : 0.4} />
      ))
    } else {
      const d = v.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x).toFixed(1)}`).join(' ')
      marks = <>
        {n > 1 && <Path d={`${d} L${X(n - 1)} ${pt + plotH} L${X(0)} ${pt + plotH} Z`} fill={color} opacity={0.12} />}
        {n > 1 && <Path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />}
        <Circle cx={X(on ?? n - 1)} cy={Y(v[on ?? n - 1])} r={4} fill={color} stroke={palette.card} strokeWidth={2} />
      </>
    }
    const x = on === null ? 0 : kind === 'bars' ? pl + (on + 0.5) * slot : X(on)
    body = <>
      {grid}
      {on !== null && <Line x1={x} x2={x} y1={pt} y2={pt + plotH} stroke={palette.ink} strokeOpacity={0.25} strokeWidth={1} />}
      {marks}{dates}
      {on !== null && <Bubble x={x} y={0} maxX={w} lines={[`${when(points[on].date, bucket)}  ${format(v[on])}`]} />}
    </>
  }
  return (
    <View style={{ height }} onLayout={e => setW(e.nativeEvent.layout.width)} {...scrub}>
      {body && <Svg width={w} height={height}>{body}</Svg>}
    </View>
  )
}
