// The recap as one video: an opening, then every card, moving and at rest, with a sweep of track lanes in between.
// Pure. Spec 2026-12-25-recap-video. The preview and the file both draw at(t).
import { recapGrounds } from '../utils/tokens.ts'
import { onTrack, type Card, type Frame, type Look, type Shape } from './cards.ts'

export const REST = 1500, OPEN = 1900, SWEEP = 420   // SWEEP = until the lanes cover everything, and again until they are gone
const W = 360, H = 640
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const inOut = (x: number) => { const p = clamp(x); return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2 }

/** Neighbours that look the same become one line with several parts: a year is hundreds of dots, and each line costs time on its way to
 *  the screen and to Swift. Not see-through ones, which would look different where they cross, nor filled shapes. */
export function joined(lines: readonly Shape[]): Shape[] {
  const all: (Shape & { parts: number[] })[] = []
  for (const l of lines) {
    const last = all[all.length - 1]
    if (last && !l.fill && !last.fill && l.color.length === 7 && last.color === l.color && last.width === l.width) {
      for (const v of l.pts) last.pts.push(v)
      last.parts.push(l.pts.length / 2)
    } else all.push({ ...l, pts: [...l.pts], parts: [l.pts.length / 2] })
  }
  return all
}

export interface Shot { scene: Frame; times: number }   // a frame, and how often it is shown
export interface Film {
  ms: number
  starts: number[]                 // when each card comes
  cardAt(t: number): number        // -1 = the opening
  at(t: number): Frame
  calm(t: number): number          // the same time for as long as a card stands still, so nothing is drawn again
  /** A tap in the story: the next card (after the last one the end), or back: this card from its start, the one before when it only just
   *  began. `still` = every card finished (Reduce Motion); there 0 = this one. */
  jump(t: number, by: 1 | 0 | -1, still?: boolean): number
  shots(fps: number): Shot[]       // the file, picture by picture; scenes are only made when asked for
}

export function filmOf(cards: readonly Card[], year: number, look: Look): Film {
  const g = recapGrounds[look][0], lanes = [g.best, g.quiet, '#E2401F', g.soft, g.best, '#E2401F', g.quiet, g.soft]
  const starts: number[] = []
  let end = OPEN
  for (const c of cards) { starts.push(end); end += c.ms + REST }
  const cardAt = (t: number) => { let i = -1; while (i + 1 < starts.length && t >= starts[i + 1]) i++; return i }

  /** Lanes run across; `t` = 0 when they cover everything. The next one comes from the other side. */
  const sweep = (t: number, n: number): Shape[] => {
    if (Math.abs(t) >= SWEEP) return []
    return lanes.flatMap((color, i) => {
      const late = Math.abs(i - 3.5) / 3.5 * 0.35, p = t < 0 ? (t + SWEEP) / SWEEP : t / SWEEP, q = inOut((p - late) / 0.65), y = -170 + i * 140
      const from = t < 0 ? -90 : -90 + 540 * q, to = t < 0 ? -90 + 540 * q : 450
      if (to - from < 1) return []
      const at = (x: number) => [n % 2 ? W - x : x, y + 190 - x * 0.55]
      return [{ pts: [...at(from), ...at(to)], width: 128, color }]
    })
  }
  /** One bar per card, full when its card has come to rest. */
  const bars = (t: number): Shape[] => {
    const gap = 9, wide = (W - 40 - gap * (cards.length - 1)) / cards.length
    return cards.flatMap((c, i) => {
      const x = 20 + i * (wide + gap), p = clamp((t - starts[i]) / c.ms), one = (to: number, color: string): Shape => ({ pts: [x, 24, to, 24], width: 4, color })
      return [one(x + wide, '#8E8E9399'), ...(p > 0 ? [one(x + wide * p, look === 'light' ? g.best : '#FFFFFF')] : [])]
    })
  }
  /** Runners go around the track and the year lands in the middle. */
  const opening = (t: number): Frame => {
    const lines: Shape[] = []
    for (let i = 0; i < 6; i++) {
      const r = 82 + i * 15, head = inOut((t - i * 60) / 1500) * (1.7 - i * 0.12), tail = Math.max(0, head - 0.42)
      lines.push({ pts: Array.from({ length: 91 }, (_, j) => onTrack(320, 170, r, j / 90)).flat(), width: 1.5, color: g.idle })
      if (head > 0) lines.push({ pts: Array.from({ length: 41 }, (_, j) => onTrack(320, 170, r, tail + (head - tail) * j / 40)).flat(), width: 9, color: [g.best, g.quiet, g.soft][i % 3] })
    }
    const p = clamp((t - 350) / 420), q = 1 - (1 - p) ** 3
    return {
      width: W, height: H, scale: 3, fill: g.fill, map: null, dots: [], lines,
      texts: p > 0 ? [
        { text: String(year), x: 180, y: 306, size: 60, bold: true, color: g.ink, opacity: clamp(p * 3), scale: 1 + 2.4 * (1 - q) },
        { text: 'My year of running', x: 180, y: 352, size: 15, bold: true, color: g.soft, opacity: clamp((t - 750) / 300) },
      ] : [],
    }
  }
  /** Between its motion and the next sweep a card stands still. */
  const still = (t: number) => { const i = cardAt(t); return i >= 0 && t >= starts[i] + cards[i].ms && t < (starts[i + 1] == null ? Infinity : starts[i + 1] - SWEEP) ? i : -1 }
  const film: Film = {
    ms: end, starts, cardAt,
    calm: t => { const i = still(t); return i < 0 ? t : starts[i] + cards[i].ms },
    jump: (t, by, still = false) => {
      const i = cardAt(t), n = by < 0 && !still && t - starts[i] > 1200 ? i : i + by
      if (still) { const c = Math.max(0, Math.min(cards.length - 1, n)); return starts[c] + cards[c].ms }
      return n < 0 ? 0 : starts[n] ?? end
    },
    shots: fps => {
      const all: { t: number; times: number }[] = []
      for (let n = 0; n < Math.ceil(end / 1000 * fps); n++) {
        const t = n * 1000 / fps, last = all[all.length - 1]
        if (last && still(t) >= 0 && still(last.t) === still(t)) last.times++
        else all.push({ t, times: 1 })
      }
      return all.map(({ t, times }) => ({ times, get scene() { const s = film.at(t); return { ...s, lines: joined(s.lines), over: joined(s.over ?? []) } } }))
    },
    at: t => {
      const i = cardAt(t), base = i < 0 ? opening(t) : cards[i].at(t >= end ? Infinity : t - starts[i])
      const next = starts[i + 1], lanesNow = next != null && next - t < SWEEP ? sweep(t - next, i + 1) : i >= 0 ? sweep(t - starts[i], i) : []
      return { ...base, over: [...(base.over ?? []), ...lanesNow, ...bars(t)] }
    },
  }
  return film
}
