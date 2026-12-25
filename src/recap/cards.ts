// RA-69: the recap cards. at(t) = the card t ms after it started; at(Infinity) = finished, which is also the shared picture.
// Pure. Check: node src/recap/recap.check.ts. Everything is lines and texts: the native drawer puts white under every dot,
// which would leave a light edge on red, so a dot here is a very short line with round ends.
import type { Pt } from '../routes/route.ts'
import { fitted, type Line, type Scene, type Words } from '../share/scene.ts'
import { fmtDate, fmtDistance, fmtMMSS, MONTHS } from '../utils/format.ts'
import { recapLooks, runTypeColor } from '../utils/tokens.ts'
import { distIn, type DistUnit } from '../utils/units.ts'
import type { YearFacts } from './recap.ts'

export type Look = keyof typeof recapLooks
/** opacity and scale are only there while the text is arriving. */
export interface Text extends Words { opacity?: number; scale?: number }
export interface Frame extends Scene { fill: string; texts: Text[] }
export interface Card {
  key: 'year' | 'month' | 'longest' | 'type' | 'bests'
  ms: number               // how long it moves
  confetti: number | null  // when it flies
  says: string             // for VoiceOver
  at(t: number): Frame
}

const W = 360, H = 640, MID = W / 2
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
  const c = recapLooks[look]
  const card = (key: Card['key'], ms: number, title: string, says: string, draw: (t: number) => { lines: Line[]; texts: Text[] }, confetti: number | null = null): Card => ({
    key, ms, confetti, says: `${title}: ${says}`,
    at: t => {
      const { lines, texts } = draw(t)
      return {
        width: W, height: H, scale: 3, fill: c.fill, map: null, dots: [], lines,
        texts: [word(title, MID, 68, 24, true, c.soft), ...texts, word('Soleprint', MID, 606, 16, true, c.soft)],
      }
    },
  })

  const cards = [yearCard()]
  if (f.month) cards.push(monthCard(f.month))
  cards.push(longestCard())
  if (f.types) cards.push(typeCard(f.types))
  if (f.bests.length) cards.push(bestsCard())
  return cards

  function yearCard() {
    const ran = new Set(f.days), days: { x: number; y: number; on: boolean }[] = []
    for (let d = new Date(Date.UTC(f.year, 0, 1)); d.getUTCFullYear() === f.year; d = new Date(d.getTime() + 86_400_000)) {
      days.push({ x: 30 + (d.getUTCDate() - 1) * 10, y: 306 + d.getUTCMonth() * 20, on: ran.has(d.toISOString().slice(0, 10)) })
    }
    const idle = days.map(d => dot(d.x, d.y, 2.4, c.idle))
    const big = total(f.km, u), hours = (sec: number) => many(Math.floor(sec / 3600), 'hour')
    const more = f.more && `${total(f.more.km, u)} more than in ${f.more.than}`
    return card('year', 2400, `My ${f.year}${f.running ? ' so far' : ''}`, [big, many(f.runs, 'run'), hours(f.sec), more].filter(Boolean).join(', '), t => {
      const p = inOut(t / 1900), upTo = p * (days.length + 9)   // the last day has time to settle
      return {
        lines: [...idle, ...days.flatMap((d, i) => {
          if (!d.on || i >= upTo) return []
          const fresh = clamp((upTo - i) / 9)   // a day is larger just after the year has reached it
          return [dot(d.x, d.y, 4.6 + (fresh < 1 ? 2.6 * Math.sin(fresh * Math.PI) : 0), c.best)]
        })],
        texts: [
          word(total(f.km * p, u), MID, 136, fit(big, 62), true, c.ink),
          word(`${many(Math.round(f.runs * p), 'run')} · ${hours(f.sec * p)}`, MID, 192, 24, false, c.ink),
          ...(more ? rise(word(more, MID, 234, fit(more, 20), false, c.soft), t, 1950) : []),
        ],
      }
    })
  }

  function monthCard(m: NonNullable<YearFacts['month']>) {
    const name = LONG_MONTHS[m.best], says = `${total(m.km, u)}${m.running ? ' so far' : ''}`
    return card('month', 1700, 'Best month', `${name}, ${says}`, t => ({
      lines: m.all.flatMap((km, i) => {
        const grown = i === m.best ? spring((t - 650) / 650) : out((t - i * 45) / 500)
        if (km <= 0 || (i === m.best ? t <= 650 : t <= i * 45)) return []
        const x = 37 + i * 26
        return [bar(x, 500, x, 499.99 - 230 * km / m.km * grown, 15, i === m.best ? c.best : c.quiet)]
      }),
      texts: [
        ...m.all.map((_, i) => word(MONTHS[i][0], 37 + i * 26, 534, 17, i === m.best, i === m.best ? c.ink : c.soft)),
        ...pop(word(name, MID, 134, fit(name, 56), true, c.ink), t, 1000),
        ...rise(word(says, MID, 188, 24, false, c.ink), t, 1250),
      ],
    }))
  }

  function longestCard() {
    const l = f.longest, big = fmtDistance(l.km, u)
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
      const k = (length * p - far[i - 1]) / (far[i] - far[i - 1]), [x0, y0, x1, y1] = pts.slice(2 * i - 2, 2 * i + 2)
      return [...pts.slice(0, 2 * i), x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]
    }
    const y = art ? 0 : 130   // no route: the numbers move to the middle
    return card('longest', 2600, 'Longest run', `${big}, ${clock(l.sec)}, ${fmtDate(l.date)}`, t => {
      const p = inOut((t - 150) / 2000), lines: Line[] = []
      if (art) {
        const done = until(p), [hx, hy] = done.slice(-2)
        lines.push({ pts, width: 2, color: c.idle })
        if (done.length > 2) lines.push({ pts: done, width: 7, color: c.best })
        lines.push(dot(hx, hy, 11, c.fill), dot(hx, hy, 8, c.ink))
      }
      const now = p === 1 ? big : `${distIn(l.km * p, u).toFixed(2)} ${u}`
      return {
        lines,
        texts: [
          word(now, MID, 136 + y, fit(big, 62), true, c.ink),
          word(clock(l.sec * p), MID, 192 + y, 24, false, c.ink),
          ...rise(word(fmtDate(l.date), MID, 230 + y, 20, false, c.soft), t, 2150),
        ],
      }
    })
  }

  function typeCard({ list: all, typed }: NonNullable<YearFacts['types']>) {
    const list = all.map(t => ({ ...t, name: short(t.name) })), top = list[0], says = `${top.n} of ${typed} runs with a type`
    return card('type', 1900, 'Favorite type', `${all[0].name}, ${says}; ${all.map(t => `${t.name} ${t.n}`).join(', ')}`, t => {
      const front = top.n * out(t / 1300)   // everyone runs along with the front until their own number is reached
      return {
        lines: list.flatMap((r, i) => {
          const n = Math.min(r.n, front), y = 290 + i * 40
          return n > 0 ? [bar(140, y, 140 + 150 * n / top.n, y, 18, look === 'light' ? runTypeColor(r.hue) : i ? c.quiet : c.best)] : []
        }),
        texts: [
          ...list.flatMap((r, i) => {
            const n = Math.min(r.n, front), y = 290 + i * 40
            return [word(r.name, 70, y, fit(r.name, 20, 112), i === 0, c.ink), word(String(Math.round(n)), 170 + 150 * n / top.n, y, 20, true, c.ink)]
          }),
          ...pop(word(top.name, MID, 134, fit(top.name, 62), true, c.ink), t, 1200),
          ...rise(word(says, MID, 190, fit(says, 22), false, c.ink), t, 1450),
        ],
      }
    })
  }

  function bestsCard() {
    const list = f.bests, n = list.length, step = 600, last = 300 + (n - 1) * step
    const gain = (b: (typeof list)[number]) => (b.before == null ? 'first time' : `${b.before - b.sec < 60 ? `${b.before - b.sec} s` : clock(b.before - b.sec)} faster`)
    const tight = n > 3, gap = tight ? 88 : 108, start = (tight ? 408 : 390) - (n - 1) * gap / 2
    return card('bests', last + 1600, f.beaten === 1 ? 'New best' : 'New bests', `${f.beaten}; ` + list.map(b => `${b.name} ${clock(b.sec)}, ${gain(b)}`).join('; '), t => ({
      lines: [],
      texts: [
        word(String(t >= last + 400 ? f.beaten : list.filter((_, i) => t >= 300 + i * step + 400).length), MID, 138, 72, true, c.ink),
        word(f.beaten === 1 ? 'new best time' : 'new best times', MID, 196, 22, false, c.ink),
        ...list.flatMap((b, i) => {
          const from = 300 + i * step, y = start + i * gap, p = out((t - from - 120) / 480)
          const time = clock(b.before == null ? b.sec * p : b.before + (b.sec - b.before) * p)
          return [
            ...rise(word(b.name, MID, y - (tight ? 27 : 34), tight ? 18 : 20, true, c.soft), t, from),
            ...pop(word(time, MID, y, tight ? 32 : 38, true, c.best), t, from),
            ...rise(word(gain(b), MID, y + (tight ? 24 : 30), tight ? 16 : 18, false, c.soft), t, from + 480),
          ]
        }),
      ],
    }), last + 450)
  }
}
