// What a shared run looks like (RA-62): pictures and the replay video as plain drawing instructions.
// Pure. Check: node src/share/scene.check.ts. modules/route-map (RunShare.swift) only draws what this says.
import { frame, simplify, simplifyAt, type Pt } from '../routes/route.ts'
import { atSec, endOf, paceAt, type Track } from '../routes/track.ts'
import type { Run } from '../types'
import { fmtDistance, fmtMMSS, fmtPace } from '../utils/format.ts'
import { palette } from '../utils/tokens.ts'
import type { DistUnit } from '../utils/units.ts'

/** All places in points, from the top left. x, y of a text = its centre. */
export interface Words { text: string; x: number; y: number; size: number; bold: boolean; color: string }
export interface Line { pts: number[]; color: string; width: number; fill?: boolean }   // x, y, x, y …; fill = a closed shape instead of a line
export interface Dot { x: number; y: number; r: number; color: string; ring: number }   // ring = white edge around it
export interface Scene {
  width: number; height: number; scale: number           // scale = pixels per point
  fill: string | null                                    // null = see-through, saved as PNG
  map: { rect: number[]; height: number } | null         // a map across the top; rect = x, y, w, h as shares of the world map
  lines: Line[]; dots: Dot[]; texts: Words[]
}
export interface Video {
  base: Scene            // what stands still
  path: number[]; color: string; width: number           // the route that gets its colour
  frames: number[]       // per frame: points of the path already passed, then the dot's x and y
  numbers: string[]      // per frame: one text for each of `slots`
  slots: Words[]; dots: Dot[]; dot: Dot                   // dot: its own x and y don't count
  last: Scene; lastFrames: number; fps: number
}
type Told = Pick<Run, 'distanceKm' | 'timeSec'>

const W = 360, H = 640, SCALE = 3                        // 1080 × 1920 pixels
const STRIP = 104, MAP_H = H - STRIP, PAD = 36
const ROUTE = 5, EDGE = 9
const BRAND = 'Soleprint'
const SEEN = 1 / 3   // pt: a line this close to the real one looks the same, with far fewer points

const flat = (pts: readonly Pt[]) => pts.flatMap(([x, y]) => [x, y])
const words = (text: string, x: number, y: number, size: number, bold: boolean, color: string): Words => ({ text, x, y, size, bold, color })
const told = (km: number, sec: number, pace: number, u: DistUnit) => [fmtDistance(km, u), fmtMMSS(sec), fmtPace(pace, u)]
const average = (r: Told) => (r.distanceKm > 0 ? r.timeSec / r.distanceKm : 0)
const inStrip = (texts: string[]) => texts.map((t, i) => words(t, W / 6 * (2 * i + 1), MAP_H + 40, 21, true, palette.ink))

/** What is on every picture, also for VoiceOver. */
export const numbersOf = (r: Told, u: DistUnit) => told(r.distanceKm, r.timeSec, average(r), u)

export function mapScene(r: Told, line: readonly Pt[], color: string, u: DistUnit): Scene {
  const f = frame(line, W, MAP_H, PAD), pts = flat(simplify(line, f.perPt * SEEN).map(f.at))
  return {
    width: W, height: H, scale: SCALE, fill: palette.card,
    map: { rect: [f.rect.x, f.rect.y, f.rect.w, f.rect.h], height: MAP_H },
    lines: [{ pts, color: palette.card, width: EDGE }, { pts, color, width: ROUTE }],
    dots: ends(f.ends),
    texts: [...inStrip(numbersOf(r, u)), brand(MAP_H + 76, palette.inkSecondary)],
  }
}
const brand = (y: number, color: string) => words(BRAND, W / 2, y, 13, true, color)
const ends = ([a, b]: [Pt, Pt]): Dot[] => [   // the finish is smaller and on top: both show when a run ends where it began
  { x: a[0], y: a[1], r: 8, color: palette.routeStart, ring: 2.5 },
  { x: b[0], y: b[1], r: 5, color: palette.routeEnd, ring: 2.5 },
]

const ART_W = 240, ART_H = 260, GAP = 16
/** See-through, white. line null = the numbers alone. The height follows the content. */
export function stickerScene(r: Told, line: readonly Pt[] | null, u: DistUnit): Scene {
  const [distance, time, pace] = numbersOf(r, u), white = palette.card
  const art = line && fitted(line), top = art ? art.height + GAP : 0
  return {
    width: W, height: top + 124, scale: SCALE, fill: null, map: null, dots: [],
    lines: art ? [{ pts: art.pts, color: white, width: ROUTE }] : [],
    texts: [words(distance, W / 2, top + 32, 48, true, white), words(`${time} · ${pace}`, W / 2, top + 76, 22, true, white), brand(top + 108, white)],
  }
}
/** The route as large as w × h allows, in the middle, starting at the top. */
export function fitted(line: readonly Pt[], w = ART_W, h = ART_H) {
  let [x0, y0] = line[0], [x1, y1] = line[0]
  for (const [x, y] of line) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const k = Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0)), left = (W - (x1 - x0) * k) / 2
  return { pts: flat(line.map(([x, y]): Pt => [left + (x - x0) * k, ROUTE / 2 + (y - y0) * k])), height: (y1 - y0) * k + ROUTE }
}

const TO_COME = palette.inkQuaternary   // the part of the route that is not run yet
/** A run without a type is grey elsewhere; here that would hide the progress. */
export const NO_TYPE = palette.running
const FPS = 30, MOVING = 30 * FPS, STILL = 1.5 * FPS
/** The replay at 1×: 30 s for any run, then the Map picture for a moment. `line` = the one the Map picture uses. */
export function videoOf(r: Told, line: readonly Pt[], track: Track, color: string, u: DistUnit): Video {
  const last = mapScene(r, line, color, u), { at, perPt } = frame(line, W, MAP_H, PAD), end = endOf(track)
  const keep = simplifyAt(track.map((p): Pt => [p.x, p.y]), perPt * SEEN), kept = track.filter((_, i) => keep.has(i))
  const path = flat(kept.map(p => at([p.x, p.y])))
  // an edited run: the numbers still count up to the totals on the run screen
  const perKm = r.distanceKm / end.km, perSec = r.timeSec / end.sec
  const frames: number[] = [], numbers: string[] = []
  for (let i = 0, passed = 0; i < MOVING; i++) {
    const p = atSec(track, end.sec * i / (MOVING - 1)), [x, y] = at([p.x, p.y])
    while (passed < kept.length && kept[passed].sec <= p.sec) passed++
    frames.push(passed, x, y)
    numbers.push(...told(p.km * perKm, p.sec * perSec, paceAt(track, p.km) * (perKm > 0 ? perSec / perKm : 0), u))
  }
  return {
    base: { ...last, dots: [], lines: [last.lines[0], { pts: path, color: TO_COME, width: ROUTE }], texts: last.texts.slice(3) },
    path, color, width: ROUTE, frames, numbers, slots: last.texts.slice(0, 3), dots: last.dots,
    dot: { x: 0, y: 0, r: 9, color: palette.ink, ring: 2.5 }, last, lastFrames: STILL, fps: FPS,
  }
}

/** What lies over `base` at picture `i` of the video, for the preview in the app: the same order as RunShare.swift draws it (`base` has its own texts).
 *  A dot is a very short line with round ends. After the last frame: the finished picture. */
export function videoFrame(v: Video, i: number): { width: number; lines: Line[]; texts: Words[] } {
  const all = v.frames.length / 3, n = Math.max(0, Math.min(all - 1, i)), over = i >= all
  const passed = over ? v.path.length / 2 : v.frames[3 * n]
  const spot = (d: Dot): Line[] => [[d.r, palette.card], [d.r - d.ring, d.color]].map(([r, color]) => ({ pts: [d.x, d.y, d.x + 0.01, d.y], width: 2 * (r as number), color: color as string }))
  return {
    width: v.base.width,
    lines: [
      ...(passed > 0 ? [{ pts: [...v.path.slice(0, 2 * passed), ...(over ? [] : [v.frames[3 * n + 1], v.frames[3 * n + 2]])], color: v.color, width: v.width }] : []),
      ...v.dots.flatMap(spot), ...(over ? [] : spot({ ...v.dot, x: v.frames[3 * n + 1], y: v.frames[3 * n + 2] })),
    ],
    texts: v.slots.map((s, k) => ({ ...s, text: v.numbers[3 * n + k] })),
  }
}
/** Pictures in the whole video, and its length in seconds. */
export const videoLength = (v: Video): { pictures: number; sec: number } => { const n = v.frames.length / 3 + v.lastFrames; return { pictures: n, sec: n / v.fps } }
