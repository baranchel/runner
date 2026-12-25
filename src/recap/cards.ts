// RA-69: the recap cards. at(t) = the card t ms after it started; at(Infinity) = finished, which is also the shared picture.
// Pure. Check: node src/recap/recap.check.ts. Everything is lines and texts: the native drawer puts white under every dot,
// which would leave a light edge on red, so a dot here is a very short line with round ends.
import type { Pt } from '../routes/route.ts'
import { confetti } from '../utils/motion.ts'
import { fitted, type Line, type Scene, type Words } from '../share/scene.ts'
import { fmtDate, fmtDistance, fmtDuration, fmtMMSS, MONTHS } from '../utils/format.ts'
import { recapGrounds, runTypeColor } from '../utils/tokens.ts'
import { distIn, type DistUnit } from '../utils/units.ts'
import type { YearFacts } from './recap.ts'

export type Look = 'bold' | 'light'
/** opacity and scale are only there while the text is arriving. */
export interface Text extends Words { opacity?: number; scale?: number }
/** fill = a closed shape instead of a line. parts = points of each part, when the pen is lifted in between. */
export interface Shape extends Line { fill?: boolean; parts?: number[] }
/** over = drawn on top of the texts. */
export interface Frame extends Scene { fill: string; lines: Shape[]; texts: Text[]; over?: Shape[] }
export interface Card {
  key: 'year' | 'time' | 'average' | 'month' | 'when' | 'longest' | 'type' | 'bests' | 'all'
  ms: number               // how long it moves
  says: string             // for VoiceOver
  at(t: number): Frame
}

const W = 360, H = 640, MID = W / 2
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const clamp = (x: number) => Math.max(0, Math.min(1, x))
const out = (x: number) => 1 - (1 - clamp(x)) ** 3
const inOut = (x: number) => { const p = clamp(x); return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2 }
/** Goes a little too far, then back to 1. */
const spring = (x: number) => { const p = clamp(x) - 1; return 1 + 2.4 * p ** 3 + 1.4 * p ** 2 }

/** The largest size up to `max` at which the text fits, by a generous guess: letters 0.6 of the size, the widest 0.95, Chinese and the like 1. */
const fit = (text: string, max: number, width = 324) =>
  Math.min(max, Math.floor(width / [...text].reduce((a, ch) => a + (ch > '\u2e80' ? 1 : /[MWmw@%]/.test(ch) ? 0.95 : 0.6), 0)))
/** A long type name is cut here, so that the screen and the shared picture cut it the same way. */
const short = (name: string) => { const c = [...name]; return c.length > 16 ? c.slice(0, 15).join('').trimEnd() + '…' : name }
const word = (text: string, x: number, y: number, size: number, bold: boolean, color: string): Text => ({ text, x, y, size, bold, color })
/** Comes up into place from `from` ms on. */
const rise = (w: Text, t: number, from: number): Text[] => {
  const p = out((t - from) / 350)
  return p === 0 ? [] : p === 1 ? [w] : [{ ...w, y: w.y + (1 - p) * 14, opacity: p }]
}
/** Springs in from `from` ms on. */
const pop = (w: Text, t: number, from: number): Text[] => {
  const p = clamp((t - from) / 500)
  return p === 0 ? [] : p === 1 ? [w] : [{ ...w, scale: 0.3 + 0.7 * spring(p), opacity: clamp(p * 3) }]
}
/** Slams in from large to its size, with two echoes behind it. */
const slam = (w: Text, t: number, from: number): Text[] => [2, 1, 0].flatMap(back => {
  const p = clamp((t - from - back * 45) / 420)
  if (p === 0 || (back && p === 1)) return []
  if (p === 1) return [w]
  return [{ ...w, scale: 1 + 1.6 * (1 - out(p)), opacity: clamp(p * 4) * (back ? 0.28 / back : 1) }]
})
const alpha = (color: string, a: number) => color + Math.round(clamp(a) * 255).toString(16).padStart(2, '0')
const TAU = 2 * Math.PI
/** Part of a circle, in turns from the top, clockwise. */
const arc = (x: number, y: number, r: number, from: number, to: number, width: number, color: string): Line => {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) * 90))
  return { width, color, pts: Array.from({ length: n + 1 }, (_, i) => (from + (to - from) * i / n) * TAU).flatMap(a => [x + Math.sin(a) * r, y - Math.cos(a) * r]) }
}
/** A ring that runs outwards and fades: something has landed. */
const shock = (x: number, y: number, size: number, t: number, from: number, color: string): Line[] => {
  const p = (t - from) / 550
  return p <= 0 || p >= 1 ? [] : [arc(x, y, 8 + size * out(p), 0, 1, 1 + 9 * (1 - p), alpha(color, 1 - p))]
}
/** A place on an upright track in the middle, `p` laps from its right side on: `y` its centre, `s` its straights, `r` its bends. */
export const onTrack = (y: number, s: number, r: number, p: number): [number, number] => {
  const a = Math.PI * r, d = ((p % 1) + 1) % 1 * 2 * (s + a)
  if (d < s) return [MID + r, y + s / 2 - d]
  if (d < s + a) return [MID + r * Math.cos((d - s) / r), y - s / 2 - r * Math.sin((d - s) / r)]
  if (d < 2 * s + a) return [MID - r, y - s / 2 + d - s - a]
  const k = (d - 2 * s - a) / r
  return [MID - r * Math.cos(k), y + s / 2 + r * Math.sin(k)]
}
const PIECES = confetti(34)
export const CONFETTI_MS = 1300
/** Pieces fly out, turn and fall. */
export const party = (x: number, y: number, t: number, from: number, colors: readonly string[]): Line[] => {
  const p = (t - from) / CONFETTI_MS
  if (p <= 0 || p >= 1) return []
  return PIECES.map((c, i) => {
    const far = out(p) * (0.75 + (i % 5) * 0.12), a = c.turn / 57 + p * 9, px = x + c.x * far, py = y + (c.y - 40) * far + 90 * p * p
    const w = 4.5 * Math.cos(a), h = 4.5 * Math.sin(a)
    return { pts: [px - w, py - h, px + w, py + h], width: 6, color: alpha(colors[i % colors.length], Math.min(1, (1 - p) * 2.5)) }
  })
}
const bar = (x0: number, y0: number, x1: number, y1: number, width: number, color: string): Line => ({ pts: [x0, y0, x1, y1], width, color })
const dot = (x: number, y: number, r: number, color: string): Line => bar(x, y, x + 0.01, y, 2 * r, color)
const grouped = (n: number, digits: number) => n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const total = (km: number, u: DistUnit) => `${grouped(distIn(km, u), 1)} ${u}`
/** "2:12:55": as a headline an hour needs no leading zero. */
const clock = (sec: number) => fmtMMSS(sec).replace(/^0(?=\d:)/, '')
const many = (n: number, one: string) => `${grouped(n, 0)} ${one}${n === 1 ? '' : 's'}`
/** "116 runs, 777.5 km": where a recap is offered. */
export const inShort = (y: { runs: number; km: number }, u: DistUnit) => `${many(y.runs, 'run')}, ${total(y.km, u)}`

export function cardsOf(f: YearFacts, look: Look, u: DistUnit, route: readonly Pt[] | null): Card[] {
  // the ground changes from card to card, so what a card is made of asks for its own
  const grounds = recapGrounds[look]
  let c: (typeof grounds)[number] = grounds[0]
  const cards: Card[] = []
  const add = (make: () => Card) => { c = grounds[cards.length % grounds.length]; cards.push(make()) }
  const card = (key: Card['key'], ms: number, title: string, says: string, draw: (t: number) => { lines: Shape[]; texts: Text[]; over?: Shape[] }): Card => {
    const { fill, soft } = c
    return {
      key, ms, says: `${title}: ${says}`,
      at: t => {
        const now = draw(t < ms ? t : Infinity)
        return {
          width: W, height: H, scale: 3, fill, map: null, dots: [], ...now,
          texts: [word(title, MID, 68, 24, true, soft), ...now.texts, word('Soleprint', MID, 606, 16, true, soft)],
        }
      },
    }
  }

  const { month, when, types } = f
  // Bar's order (2026-12-25)
  add(allCard)
  add(yearCard)
  if (f.bests.length) add(bestsCard)
  add(longestCard)
  add(averageCard)
  add(timeCard)
  if (month) add(() => monthCard(month))
  if (when) add(() => whenCard(when))
  if (types) add(() => typeCard(types))
  return cards

  /** Every day with a run starts as a runner on the track, then takes its place in the calendar. */
  function yearCard() {
    const k = c, ran = new Set(f.days), days: { x: number; y: number; on: boolean }[] = []
    for (let d = new Date(Date.UTC(f.year, 0, 1)); d.getUTCFullYear() === f.year; d = new Date(d.getTime() + 86_400_000)) {
      days.push({ x: 30 + (d.getUTCDate() - 1) * 10, y: 306 + d.getUTCMonth() * 20, on: ran.has(d.toISOString().slice(0, 10)) })
    }
    const on = days.filter(d => d.on), big = total(f.km, u), more = f.more && `${total(f.more.km, u)} more than in ${f.more.than}`
    return card('year', 3400, `Distance in ${f.year}${f.running ? ' so far' : ''}`, [big, many(f.runs, 'run'), more].filter(Boolean).join(', '), t => {
      const idle = out((t - 1300) / 900)
      const runners = on.map((d, i) => {
        const lane = i % 5, from = 1150 + i / on.length * 1300, p = inOut((t - from) / 600), into = out((t - i / on.length * 500) / 400)
        const [x, y] = onTrack(420, 90, 50 + lane * 15, i / on.length + Math.min(t, 9000) / (2100 + lane * 260))
        return dot(x + (d.x - x) * p, y + (d.y - y) * p - Math.sin(p * Math.PI) * 26, Math.round(into * (p < 1 ? 4 + 2.5 * Math.sin(p * Math.PI) : 4.6) * 5) / 5, k.best)
      })
      const p = inOut((t - 300) / 2500)
      return {
        lines: [...(idle ? days.map(d => dot(d.x, d.y, 2.4 * idle, k.idle)) : []), ...runners.filter(l => l.width > 0)],
        texts: [
          ...(p < 1 ? [word(total(f.km * p, u), MID, 136, fit(big, 62), true, k.ink)] : [word(big, MID, 136, fit(big, 62), true, k.ink)]),
          word(many(Math.round(f.runs * p), 'run'), MID, 192, 24, false, k.ink),
          ...(more ? rise(word(more, MID, 234, fit(more, 20), false, k.soft), t, 2850) : []),
        ],
      }
    })
  }

  /** The whole time as laps on a track, one lane after the other. */
  function timeCard() {
    const k = c, hours = f.sec / 3600, unit = [1, 2, 6, 12, 24, 48, 96, 240].find(h => hours / h <= 5) ?? 480, laps = hours / unit
    const big = fmtDuration(f.sec), lanes = Math.ceil(laps), gap = Math.min(26, 90 / lanes), days = (hours / 24).toFixed(1), nonstop = hours < 24 ? 'without a break' : days === '1.0' ? 'a whole day without a break' : `${days} days without a break`
    return card('time', 3000, 'Time on your feet', `${big}, ${nonstop}`, t => {
      const p = inOut((t - 200) / 2300), done = laps * p, moving = p > 0 && p < 1, lines: Shape[] = []
      for (let i = 0; i < 60; i++) {   // the dial
        const a = i / 60 * TAU, r = 164, far = i % 5 ? 5 : 11, lit = moving && ((done % 1) * 60 - i + 60) % 60 < 9
        lines.push(bar(MID + Math.sin(a) * r, 400 - Math.cos(a) * r, MID + Math.sin(a) * (r - far), 400 - Math.cos(a) * (r - far), i % 5 ? 2 : 3, lit ? k.best : k.idle))
      }
      for (let i = 0; i < lanes; i++) {
        const r = 138 - i * gap, part = clamp(done - i), w = gap * 0.62
        lines.push(arc(MID, 400, r, 0, 1, w, alpha(k.idle, 0.4)))
        if (part <= 0) continue
        lines.push(arc(MID, 400, r, 0, part, w, i % 2 ? k.quiet : k.best))
        if (part < 1 && moving) {
          const a = part * TAU, x = MID + Math.sin(a) * r, y = 400 - Math.cos(a) * r
          lines.push(dot(x, y, w * 1.25, alpha(k.ink, 0.3)), dot(x, y, w * 0.75, k.ink))
        }
      }
      lines.push(...shock(MID, 400, 170, t, 2450, k.ink))
      return {
        lines,
        texts: [
          word(p < 1 ? fmtDuration(f.sec * p) : big, MID, 136, fit(big, 56), true, k.ink),
          ...rise(word(nonstop, MID, 190, 22, false, k.soft), t, 2450),
          ...rise(word('1 lap =', MID, 390, 14, false, k.soft), t, 300), ...rise(word(many(unit, 'hour'), MID, 409, 16, true, k.ink), t, 300),
        ],
      }
    })
  }

  /** Every run falls onto its distance; the average lands on them. */
  function averageCard() {
    const k = c, dist = f.each.map(km => distIn(km, u)), far = Math.max(...dist), step = [1, 2, 3, 5, 10, 20].find(x => far / x < 13) ?? 50
    const cols = Math.round(far / step) + 1, wide = 304 / cols, seen = Array<number>(cols).fill(0)
    const places = dist.map(d => { const col = Math.round(d / step); return { col, up: seen[col]++ } })
    // a tall column gets several runs side by side, as many as make the dots largest
    const size = (m: number) => Math.min(wide / m, 210 / Math.ceil(Math.max(...seen) / m), 18)
    const beside = [1, 2, 3, 4, 5].reduce((a, m) => (size(m) > size(a) ? m : a)), tall = size(beside), r = tall * 0.42
    const km = f.km / f.runs, sec = f.sec / f.runs, big = `${distIn(km, u).toFixed(1)} ${u}`, at = 28 + (distIn(km, u) / step + 0.5) * wide   // a column stands on its number
    return card('average', 3300, 'My average run', `${big} in ${clock(sec)}, from ${many(f.runs, 'run')}`, t => {
      const lines: Shape[] = [bar(28, 516, 332, 516, 2, k.idle)]
      places.forEach(({ col, up }, i) => {
        const p = (t - 150 - i / places.length * 1300) / 520
        if (p <= 0) return
        const y1 = 511 - r - Math.floor(up / beside) * tall, inRow = Math.min(beside, seen[col] - up + up % beside), y = p < 0.72 ? 240 + (y1 - 240) * (p / 0.72) ** 2 : p < 1 ? y1 - 14 * Math.sin((p - 0.72) / 0.28 * Math.PI) : y1
        lines.push(dot(28 + (col + 0.5) * wide + (up % beside - (inRow - 1) / 2) * tall, y, r, k.quiet))
      })
      const fall = clamp((t - 2050) / 260), y = 520 - 236 * fall ** 2
      const over: Shape[] = fall > 0 ? [bar(at, 520, at, y, 4, k.best), dot(at, y, 9, k.best), ...shock(at, 284, 90, t, 2310, k.best)] : []
      return {
        lines: [...lines, ...over],
        texts: [
          ...Array.from({ length: cols }, (_, i) => i).filter(i => i % Math.ceil(cols / 7) === 0).map(i => word(String(i * step), 28 + (i + 0.5) * wide, 538, 15, false, k.soft)),
          ...slam(word(big, MID, 136, fit(big, 66), true, k.ink), t, 2250),
          ...slam(word(clock(sec), MID, 198, 40, true, k.best), t, 2480),
          ...rise(word(`average of ${many(f.runs, 'run')}`, MID, 240, 20, false, k.soft), t, 2800),
        ],
      }
    })
  }

  /** Blocks grow out of the floor; the best month last. */
  function monthCard(m: NonNullable<YearFacts['month']>) {
    const k = c, name = LONG_MONTHS[m.best], says = `${total(m.km, u)}${m.running ? ' so far' : ''}`
    return card('month', 2500, 'Best month', `${name}, ${says}`, t => ({
      lines: [...m.all.flatMap((km, i): Shape[] => {
        const best = i === m.best, from = best ? 1000 : i * 60, p = (t - from) / (best ? 650 : 550)
        if (km <= 0 || p <= 0) return []
        const x = 27 + i * 26, y = 508 - 230 * km / m.km * spring(p), color = best ? k.best : k.quiet, w = 17, d = 6
        return [
          { pts: [x, 508, x + w, 508, x + w, y, x, y], width: 0, color, fill: true },
          { pts: [x + w, 508, x + w + d, 508 - d, x + w + d, y - d, x + w, y], width: 0, color, fill: true },
          { pts: [x + w, 508, x + w + d, 508 - d, x + w + d, y - d, x + w, y], width: 0, color: '#00000059', fill: true },
          { pts: [x, y, x + d, y - d, x + w + d, y - d, x + w, y], width: 0, color, fill: true },
          { pts: [x, y, x + d, y - d, x + w + d, y - d, x + w, y], width: 0, color: '#FFFFFF66', fill: true },
        ]
      }), ...shock(37 + m.best * 26, 275, 130, t, 1500, k.best), ...party(37 + m.best * 26, 275, t, 1500 - 350, [k.best, k.quiet, k.soft])],
      texts: [
        ...m.all.map((_, i) => word(MONTHS[i][0], 36 + i * 26, 534, 17, i === m.best, i === m.best ? k.ink : k.soft)),
        ...slam(word(name, MID, 134, fit(name, 56), true, k.ink), t, 1350),
        ...rise(word(says, MID, 188, 24, false, k.ink), t, 1750),
      ],
    }))
  }

  /** A hand sweeps over the day and the hours burst out behind it. */
  function whenCard({ hours, weekdays, timed }: NonNullable<YearFacts['when']>) {
    const k = c, parts = [['Early bird', 4, 8], ['Morning runner', 8, 12], ['Afternoon runner', 12, 17], ['Evening runner', 17, 21], ['Night owl', 21, 28]] as const
    const n = parts.map(([, a, b]) => Array.from({ length: b - a }, (_, i) => hours[(a + i) % 24]).reduce((x, y) => x + y, 0))
    const best = n.indexOf(Math.max(...n)), [name, from, to] = parts[best], most = Math.max(...hours), two = (h: number) => `${String(h % 24).padStart(2, '0')}:00`
    const says = `${n[best]} of ${timed} runs began ${two(from)}–${two(to)}`, day = `Favorite day: ${WEEKDAYS[weekdays.indexOf(Math.max(...weekdays))]}`
    return card('when', 3100, 'When I run', `${name}, ${says}, ${day}`, t => {
      const swept = inOut((t - 200) / 1900) * 27.2, hand = Math.min(24, swept), lines: Shape[] = [arc(MID, 412, 52, 0, 1, 3, k.idle)]
      hours.forEach((x, h) => {
        const a = (h + 0.5) / 24 * TAU, sin = Math.sin(a), cos = -Math.cos(a), mine = (h >= from && h < to) || h + 24 < to
        lines.push(bar(MID + sin * 62, 412 + cos * 62, MID + sin * 62.01, 412 + cos * 62.01, 5, k.idle))
        const p = (swept - h) / 3.2, len = 88 * x / most * spring(p)
        if (x && p > 0) lines.push(bar(MID + sin * 66, 412 + cos * 66, MID + sin * (66 + len), 412 + cos * (66 + len), 13, mine && t > 2050 ? k.best : k.quiet))
      })
      if (hand > 0 && hand < 24) for (let i = 14; i >= 0; i--) {
        const a = (hand - i * 0.13) / 24 * TAU
        if (a > 0) lines.push(bar(MID + Math.sin(a) * 58, 412 - Math.cos(a) * 58, MID + Math.sin(a) * 160, 412 - Math.cos(a) * 160, 4, alpha(k.ink, i ? 0.16 * (1 - i / 15) : 1)))
      }
      lines.push(...shock(MID, 412, 165, t, 2050, k.best))
      return {
        lines,
        texts: [
          ...[0, 6, 12, 18].map(h => word(String(h), MID + Math.sin(h / 24 * TAU) * 36, 412 - Math.cos(h / 24 * TAU) * 36, 15, true, k.soft)),
          ...slam(word(name, MID, 132, fit(name, 50), true, k.ink), t, 2050),
          ...rise(word(says, MID, 182, fit(says, 20), false, k.ink), t, 2380),
          ...rise(word(day, MID, 214, 20, false, k.soft), t, 2550),
        ],
      }
    })
  }

  function longestCard() {
    const k = c, l = f.longest, big = fmtDistance(l.km, u)
    const art = route && route.length > 1 ? fitted(route, 280, 280) : null
    const top = art ? 270 + (290 - art.height) / 2 : 0
    const pts = art ? art.pts.map((v, i) => (i % 2 ? v + top : v)) : []
    const far = [0]   // length of the line up to each point
    for (let i = 2; i < pts.length; i += 2) far.push(far[far.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]))
    const length = far[far.length - 1]
    /** The line up to share p of its length. */
    const until = (p: number): number[] => {
      const i = far.findIndex(x => x >= length * p)
      if (i <= 0) return pts.slice(0, 2)
      const part = (length * p - far[i - 1]) / (far[i] - far[i - 1]), [x0, y0, x1, y1] = pts.slice(2 * i - 2, 2 * i + 2)
      return [...pts.slice(0, 2 * i), x0 + (x1 - x0) * part, y0 + (y1 - y0) * part]
    }
    const y = art ? 0 : 130   // no route: the numbers move to the middle
    /** The route lies flat and turned at first and stands up while it is run. */
    const stand = (flatPts: number[], q: number) => {
      const turn = -1.1 * (1 - q), lean = 1.05 * (1 - q), cy = top + (art?.height ?? 0) / 2, out3: number[] = []
      for (let i = 0; i < flatPts.length; i += 2) {
        const x = flatPts[i] - MID, y0 = flatPts[i + 1] - cy, x1 = x * Math.cos(turn) - y0 * Math.sin(turn), y1 = x * Math.sin(turn) + y0 * Math.cos(turn)
        const deep = 1 / (1 - y1 * Math.sin(lean) / 900)
        out3.push(MID + x1 * deep * (0.8 + 0.2 * q), cy + y1 * Math.cos(lean) * deep * (0.8 + 0.2 * q))
      }
      return out3
    }
    return card('longest', 3300, 'Longest run', `${big}, ${clock(l.sec)}, ${fmtDate(l.date)}`, t => {
      const p = inOut((t - 250) / 2300), lines: Shape[] = [], q = out((t - 250) / 2300)
      if (art) {
        const at3 = (x: number[]) => (q === 1 ? x : stand(x, q)), done = until(p), now = at3(done), [hx, hy] = now.slice(-2)
        lines.push({ pts: at3(pts), width: 2, color: k.idle })
        if (q < 1) lines.push({ pts: at3(pts).map((v, i) => (i % 2 ? v + 16 * (1 - q) : v)), width: 7, color: '#00000026' })   // its shadow
        if (done.length > 2) {
          lines.push({ pts: now, width: 7, color: k.best })
          if (p < 1) lines.push({ pts: now.slice(-2 * Math.max(2, Math.ceil(pts.length / 24))), width: 15, color: alpha(k.best, 0.35) }, { pts: now.slice(-2 * Math.max(2, Math.ceil(pts.length / 60))), width: 8, color: k.ink })
        }
        lines.push(...shock(hx, hy, 80, t, 2550, k.best), dot(hx, hy, 11, k.fill), dot(hx, hy, 8, k.ink))
      }
      const now = p === 1 ? big : `${distIn(l.km * p, u).toFixed(2)} ${u}`
      return {
        lines,
        texts: [
          word(now, MID, 136 + y, fit(big, 62), true, k.ink),
          word(clock(l.sec * p), MID, 192 + y, 24, false, k.ink),
          ...rise(word(fmtDate(l.date), MID, 230 + y, 20, false, k.soft), t, 2600),
        ],
      }
    })
  }

  /** A race: every type runs in its lane until its own number is reached. */
  function typeCard({ list: all, typed }: NonNullable<YearFacts['types']>) {
    const k = c, list = all.map(t => ({ ...t, name: short(t.name) })), top = list[0], says = `${top.n} of ${typed} runs with a type`
    return card('type', 2900, 'Favorite type', `${all[0].name}, ${says}; ${all.map(t => `${t.name} ${t.n}`).join(', ')}`, t => {
      const front = top.n * inOut((t - 150) / 1750)
      return {
        lines: list.flatMap((r, i): Shape[] => {
          const n = Math.min(r.n, front), y = 290 + i * 40, x = 140 + 150 * n / top.n, color = look === 'light' ? runTypeColor(r.hue) : i ? k.quiet : k.best, racing = n > 0 && n < r.n
          return [
            bar(140, y, 290, y, 18, alpha(k.idle, 0.35)),
            ...(n > 0 ? [bar(140, y, x, y, 18, color)] : []),
            ...(racing ? [0, 1, 2].map(j => bar(Math.max(140, x - 34 - j * 9), y - 5 + j * 5, Math.max(140, x - 14), y - 5 + j * 5, 1.5, alpha(k.ink, 0.55))) : []),
            ...(racing ? [dot(x, y, 12, alpha(k.ink, 0.3)), dot(x, y, 7, k.ink)] : []),
          ]
        }).concat(shock(290, 290, 110, t, 1900, k.best), party(MID, 134, t, 2000 - 450, [k.best, k.quiet, k.soft])),
        texts: [
          ...list.flatMap((r, i) => {
            const n = Math.min(r.n, front), y = 290 + i * 40
            return [word(r.name, 70, y, fit(r.name, 20, 112), i === 0, k.ink), word(String(Math.round(n)), 322, y, 20, true, k.ink)]
          }),
          ...slam(word(top.name, MID, 134, fit(top.name, 62), true, k.ink), t, 1900),
          ...rise(word(says, MID, 190, fit(says, 22), false, k.ink), t, 2250),
        ],
      }
    })
  }

  function bestsCard() {
    const k = c, list = f.bests, n = list.length, step = 600, last = 300 + (n - 1) * step
    const gain = (b: (typeof list)[number]) => (b.before == null ? 'first time' : `${b.before - b.sec < 60 ? `${b.before - b.sec} s` : clock(b.before - b.sec)} faster`)
    const tight = n > 3, gap = tight ? 88 : 108, start = (tight ? 408 : 390) - (n - 1) * gap / 2
    return card('bests', last + 450 + CONFETTI_MS, f.beaten === 1 ? 'New best' : 'New bests', `${f.beaten}; ` + list.map(b => `${b.name} ${clock(b.sec)}, ${gain(b)}`).join('; '), t => ({
      lines: [...list.flatMap((_, i) => shock(MID, start + i * gap, 150, t, 300 + i * step + 120, k.quiet)), ...party(MID, 138, t, last + 450, [k.best, k.quiet, k.soft, k.idle])],
      texts: [
        word(String(t >= last + 400 ? f.beaten : list.filter((_, i) => t >= 300 + i * step + 400).length), MID, 138, 72, true, k.ink),
        word(f.beaten === 1 ? 'new best time' : 'new best times', MID, 196, 22, false, k.ink),
        ...list.flatMap((b, i) => {
          const from = 300 + i * step, y = start + i * gap, p = out((t - from - 120) / 480)
          const time = clock(b.before == null ? b.sec * p : b.before + (b.sec - b.before) * p)
          return [
            ...rise(word(b.name, MID, y - (tight ? 27 : 34), tight ? 18 : 20, true, k.soft), t, from),
            ...slam(word(time, MID, y, tight ? 32 : 38, true, k.best), t, from),
            ...rise(word(gain(b), MID, y + (tight ? 24 : 30), tight ? 16 : 18, false, k.soft), t, from + 480),
          ]
        }),
      ],
    }))
  }

  /** The whole year on one card: the tiles fly in from all sides. */
  function allCard() {
    const k = c, d = (km: number) => `${distIn(km, u).toFixed(1)} ${u}`
    const tiles: [string, string][] = [
      ['Distance', total(f.km, u)], ['Runs', grouped(f.runs, 0)], ['Total time', fmtDuration(f.sec)], ['Days with a run', String(f.days.length)],
      ['Average distance', d(f.km / f.runs)], ['Average time', clock(f.sec / f.runs)], ['Longest run', d(f.longest.km)],
      ...(f.month ? [['Best month', LONG_MONTHS[f.month.best]] as [string, string]] : []),
    ]
    return card('all', 3000, `My ${f.year}${f.running ? ' so far' : ''}`, tiles.map(x => x.join(' ')).join(', '), t => {
      const lines: Shape[] = [], texts: Text[] = []
      tiles.forEach(([label, value], i) => {
        const x = i % 2 ? 266 : 94, y = 168 + Math.floor(i / 2) * 112, p = clamp((t - 120 - i * 150) / 650), q = spring(p)
        if (p === 0) return
        const cx = x + (i % 2 ? 300 : -300) * (1 - q), cy = y + (i % 4 < 2 ? -160 : 160) * (1 - q), turn = (i % 2 ? 1.2 : -1.2) * (1 - q)
        const at = (dx: number, dy: number) => [cx + dx * Math.cos(turn) - dy * Math.sin(turn), cy + dx * Math.sin(turn) + dy * Math.cos(turn)]
        lines.push({ pts: [...at(-68, -36), ...at(68, -36), ...at(68, 36), ...at(-68, 36), ...at(-68, -36)], width: 20, color: k.tile }, { pts: [...at(-68, -36), ...at(68, -36), ...at(68, 36), ...at(-68, 36)], width: 0, color: k.tile, fill: true })
        const shown = p === 1 ? {} : { opacity: clamp(p * 2 - 1), scale: 0.4 + 0.6 * q }
        texts.push({ ...word(label, cx, cy - 20, 15, false, k.soft), ...shown }, { ...word(value, cx, cy + 12, fit(value, 28, 146), true, i ? k.ink : k.best), ...shown })
      })
      return { lines: [...lines, ...party(MID, 330, t, 1550, [k.best, k.quiet, k.soft, k.ink])], texts }
    })
  }
}
