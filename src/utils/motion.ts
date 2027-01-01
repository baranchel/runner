// When, how far and in which order things move. Spec 2026-12-24-animations. Pure. Check: node src/utils/motion.check.ts

/** iOS slides a new page in first; what plays on it waits for that. */
export const PAGE_IN = 350

// Podium: bronze, silver, gold (ms after PAGE_IN)
export type PlaceNo = 1 | 2 | 3
export const STEP_H = { 1: 172, 2: 140, 3: 116 } as const
export const STEP_AT = { 1: 450, 2: 200, 3: 0 } as const
export const STEP_MS = 550
export const BADGE_AFTER = 300
export const TEXT_AFTER = 400
export const HOP = 6              // how far a step goes over its height
export const LARGEST_TEXT = 1.3   // text on the steps grows up to here, and the steps with it
export const textScale = (fontScale: number): number => Math.min(LARGEST_TEXT, Math.max(1, fontScale))
export const stepHeight = (place: PlaceNo, fontScale: number): number => Math.round(STEP_H[place] * textScale(fontScale))

/** Where each piece ends (points from the middle of the badge), its turn in degrees and its colour number. */
export interface Piece { x: number; y: number; turn: number; color: number }
export const confetti = (n: number): Piece[] => Array.from({ length: n }, (_, i) => {
  const angle = i / n * 2 * Math.PI, far = 95 + (i * 37) % 50   // uneven, but the same every time
  return { x: Math.round(Math.cos(angle) * far), y: Math.round(Math.sin(angle) * far + 40), turn: i * 47 % 360, color: i }
})

/** The medal of a reached target (RA-78): how long it falls and swings, and where it is at each moment (% of SWING_MS → degrees).
 *  It hits the end of its ribbon at the first one and swings less each time. */
export const SWING_MS = 2200
export const SWING: readonly (readonly [number, number])[] = [[16, 0], [28, 12], [42, -8.5], [56, 5.5], [70, -3], [85, 1.5], [100, 0]]

/** Where the kudos sparks end (points from the middle of the thumb): a fan upwards. */
export const sparks = (n: number): Piece[] => Array.from({ length: n }, (_, i) => {
  const angle = (-160 + i * 140 / (n - 1)) * Math.PI / 180
  return { x: Math.round(Math.cos(angle) * 26), y: Math.round(Math.sin(angle) * 26), turn: 0, color: i }
})

/** A route that draws itself (RA-78): once iOS has slid the page in, then its finish dot. */
export const DRAW_MS = 1400
export const DOT_MS = 250

/** A share card `away` cards from the middle (negative = left). */
export function tilt(away: number): { turn: number; down: number; scale: number } {
  'worklet'
  const a = Math.max(-1, Math.min(1, away)), far = Math.abs(a)
  return { turn: a * 8, down: far * 14, scale: 1 - far * 0.07 }
}

const STACK_GAP = 12
/** The race cards on Home move like the iPhone's widget stack, sideways: inside a frame that stands still, one slides out at
 *  nearly full size, the next follows close behind it, smaller, and grows into the frame. `away` = pages from the middle
 *  (right = positive), width = the frame's. shift is added to where the page lies in the row anyway. */
export function stacked(away: number, width: number): { shift: number; scale: number } {
  'worklet'
  const a = Math.max(-1, Math.min(1, away)), far = Math.abs(a)
  const scale = a > 0 ? 1 - 0.16 * Math.sqrt(far) : 1 - 0.05 * far, side = width * (1 - scale) / 2   // side = what the page loses on each side
  return { shift: a > 0 ? STACK_GAP * Math.min(1, far * 8) - side : side, scale }
}

/** The next picture to make: the chosen card's, then its neighbours'. null = nothing to do. */
export function nextToMake<T>(at: number, cards: readonly (T | null)[], made: { has(t: T): boolean }): T | null {
  for (const i of [at, at + 1, at - 1]) {
    const t = cards[i]
    if (t != null && !made.has(t)) return t
  }
  return null
}

// ─── The wall calendar's page (RA-68) ────────────────────────────────────────
// u = 0: the page lies flat; 1: it has rolled up and is gone. Going back a month plays it from 1 to 0.
export const TURN_MS = 550
export const BAND = 90              // the rolled paper at its largest
const SLANT = 22                    // how much higher the right side is than the left, half way
export interface Roll { y: number; turn: number; band: number; show: number }
/** y = where the page is cut, in the middle; turn = the cut's angle in radians; band = height of the rolled paper; show = its opacity. */
export function rollAt(u: number, width: number, height: number): Roll {
  'worklet'
  return {
    y: height * (1 - u),
    turn: -Math.atan(Math.sin(u * Math.PI) * SLANT / Math.max(1, width)),
    band: 16 + (BAND - 16) * u * u,
    show: Math.max(0, Math.min(1, u / 0.04, (1 - u) / 0.14)),
  }
}
