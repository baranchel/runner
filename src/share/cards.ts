// The share cards that are about one thing of a run (Bar, 2027-01-02): Splits, Achievement, Workout, Race. null = the run doesn't have it.
// Pure. Check: node src/share/cards.check.ts. Only filled shapes, lines and centred texts (the native drawer takes nothing else);
// never heart rate.
import type { RunBadge } from '../achievements/badges.ts'
import { fmtValue } from '../achievements/words.ts'
import type { Mine } from '../races/races.ts'
import type { Pt } from '../routes/route.ts'
import type { WorkoutRow } from '../subtypes/subtypes.ts'
import type { Run, Segment } from '../types/index.ts'
import { paceShare } from '../utils/chart.ts'
import { fmtDateFull, fmtDistance, fmtMMSS, fmtPace } from '../utils/format.ts'
import { kindOf } from '../utils/segFilter.ts'
import { shownPace } from '../utils/step.ts'
import { badgeColors, palette, splitBlue } from '../utils/tokens.ts'
import { distIn, fastestSplit, splitsIn, type DistUnit } from '../utils/units.ts'
import { fitted, numbersOf, type Line, type Scene, type Words } from './scene.ts'

const W = 360, H = 640, MID = W / 2, ROOM = W - 48, LEAST = 0.6   // a long text shrinks to this, then it is cut
const GREY = palette.inkSecondary, INK = palette.ink, WHITE = palette.card

/** A generous guess: the widest letters of SF Pro are wider, most are narrower. */
const wide = (text: string, size: number) => [...text].length * size * 0.6
/** Centred, smaller when it is long, and cut when even that doesn't fit. */
function words(text: string, x: number, y: number, size: number, bold: boolean, color: string, room = ROOM): Words {
  const fit = Math.max(size * LEAST, Math.min(size, size * room / Math.max(1, wide(text, size))))
  const most = Math.floor(room / (fit * 0.6)), all = [...text]
  return { text: all.length > most ? `${all.slice(0, most - 1).join('').trimEnd()}…` : text, x, y, size: fit, bold, color }
}
/** Over two lines at most, broken between words. */
function lines(text: string, size: number, room = ROOM): string[] {
  if (wide(text, size) <= room) return [text]
  const all = text.split(' ')
  let first = all.shift()!
  while (all.length && wide(`${first} ${all[0]}`, size) <= room) first += ` ${all.shift()}`
  return all.length ? [first, all.join(' ')] : [first]
}

/** A filled box; `round` = its top corners, or all four. */
function box(x: number, y: number, w: number, h: number, r: number, color: string, round: 'top' | 'all' = 'all'): Line {
  const k = Math.min(r, w / 2, round === 'all' ? h / 2 : h), pts: number[] = []
  const corner = (cx: number, cy: number, from: number, sharp: boolean, px: number, py: number) => {
    if (sharp) { pts.push(px, py); return }
    for (let i = 0; i <= 5; i++) { const a = from + i * Math.PI / 10; pts.push(cx + k * Math.cos(a), cy + k * Math.sin(a)) }
  }
  corner(x + k, y + k, Math.PI, false, x, y)
  corner(x + w - k, y + k, 1.5 * Math.PI, false, x + w, y)
  corner(x + w - k, y + h - k, 0, round === 'top', x + w, y + h)
  corner(x + k, y + h - k, Math.PI / 2, round === 'top', x, y + h)
  return { pts, width: 0, color, fill: true }
}
const disc = (x: number, y: number, r: number, color: string): Line =>
  ({ pts: Array.from({ length: 72 }, (_, i) => [x + r * Math.cos(i * Math.PI / 36), y + r * Math.sin(i * Math.PI / 36)]).flat(), width: 0, color, fill: true })
/** `share` of a colour on white. */
const tint = (hex: string, share: number) =>
  `#${[1, 3, 5].map(i => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * share).toString(16).padStart(2, '0')).join('')}`

/** The route's shape in the middle of a strip. */
function art(line: readonly Pt[], top: number, w: number, h: number, color: string, width: number): Line {
  const a = fitted(line, w, h), down = top + (h - a.height) / 2
  return { pts: a.pts.map((v, i) => (i % 2 ? v + down : v)), color, width }
}
const scene = (fill: string, shapes: Line[], texts: Words[], brand: string = GREY): Scene =>
  ({ width: W, height: H, scale: 3, fill, map: null, lines: shapes, dots: [], texts: [...texts, words('Soleprint', MID, 612, 13, true, brand)] })
const third = (i: number) => 60 + 120 * i

const BASE = 556
/** Every full km (or mile) as a bar, the fastest darker. */
export function splitsScene(run: Pick<Run, 'name' | 'distanceKm' | 'timeSec' | 'splits' | 'splitsMi'>, line: readonly Pt[] | null, color: string, u: DistUnit): Scene | null {
  const unit: DistUnit = u === 'mi' && run.splitsMi?.length ? 'mi' : 'km'
  let from = 0
  const all = splitsIn(run, u).map(x => { const km = x.km - from; from = x.km; return { km, pace: km > 0 ? x.timeSec / km : 0 } })
    .filter(x => x.pace > 0 && distIn(x.km, unit) >= 0.99)   // the rest at the end is no full one
  const best = fastestSplit(run, u)
  if (all.length < 2 || !best) return null
  const slowest = Math.max(...all.map(x => x.pace)), each = ROOM / all.length, gap = Math.min(4, each * 0.2)
  const tall = line ? 210 : 300, wordy = each >= 24, step = all.length <= 14 ? 1 : all.length <= 30 ? 5 : 10
  const [distance, time, pace] = numbersOf(run, u), top = all.findIndex(x => x.pace === Math.min(...all.map(y => y.pace)))
  const shapes: Line[] = line ? [art(line, 168, 150, 110, color, 4)] : []
  const texts = [words(run.name, MID, 52, 17, false, GREY), words(distance, MID, 94, 46, true, INK), words(`${time} · ${pace}`, MID, 138, 22, true, INK)]
  all.forEach((x, i) => {
    const h = paceShare(x.pace, best.pace, slowest) * tall, left = 24 + each * i, mid = left + each / 2
    shapes.push(box(left + gap / 2, BASE - h, each - gap, h, 5, i === top ? splitBlue.fast : splitBlue.rest, 'top'))
    if (wordy || i === top) texts.push(words(fmtMMSS(x.pace / distIn(1, u)), Math.max(40, Math.min(W - 40, mid)), BASE - h - 11, wordy ? Math.min(13, each * 0.42) : 13, i === top, INK, wordy ? each : 60))
    if ((i + 1) % step === 0) texts.push(words(String(i + 1), mid, BASE + 14, 12, false, GREY, 30))
  })
  return scene(WHITE, shapes, texts)
}

const ORD = ['', '2nd ', '3rd '] as const
/** The best badge the run holds: its podium place, or the badge it earned. */
export function badgeScene(won: readonly RunBadge[], run: Pick<Run, 'distanceKm' | 'date'>, u: DistUnit): Scene | null {
  const b = won[0]
  if (!b) return null
  const { family, mark, name } = b.badge, timed = family === 'distance', long = family === 'longest'
  const color = b.place ? [badgeColors.gold, badgeColors.silver, badgeColors.bronze][b.place - 1]
    : timed ? badgeColors.distance : long ? badgeColors.longest : family === 'week' ? badgeColors.week : family === 'month' ? badgeColors.month : badgeColors.total
  const what = long ? name.toLowerCase() : timed ? `fastest ${name}` : name   // "longest distance"
  const title = b.place ? `My ${ORD[b.place - 1]}${what}` : timed ? `My first ${name}` : name
  const value = timed || long ? fmtValue(b.badge, b.value, u) : null
  const pace = timed ? fmtPace(b.value / b.badge.n, u) : null
  return scene(tint(color, 0.14), [disc(MID, 210, 108, color), disc(MID, 210, 94, WHITE), disc(MID, 210, 86, tint(color, 0.5))], [
    words(mark || (b.place ? ['1st', '2nd', '3rd'][b.place - 1] : 'PB'), MID, 210, 62, true, INK, 150),
    words(title, MID, 372, 28, true, INK),
    ...(value ? [words(value, MID, 428, 54, true, INK)] : []),
    ...(pace ? [words(pace, MID, 476, 20, false, GREY)] : []),
    words(`${fmtDistance(run.distanceKm, u)} run, ${fmtDateFull(run.date)}`, MID, 524, 15, false, GREY),
  ])
}

const MOST = 16   // reps that are drawn
/** What was planned (or found) and the pace of every work step. */
export function workoutScene(run: Pick<Run, 'distanceKm' | 'timeSec' | 'segments'>, typeName: string | null, blocks: readonly WorkoutRow[], u: DistUnit): Scene | null {
  const work = (run.segments ?? []).filter((x: Segment) => kindOf(x) === 'work' && x.distanceKm > 0 && shownPace(x) > 0)
  if (!blocks.length || work.length < 2) return null
  const reps = work.slice(0, MOST).map(shownPace), fast = Math.min(...work.map(shownPace)), slow = Math.max(...work.map(shownPace))
  const texts: Words[] = []
  let y = 50
  if (typeName) { texts.push(words(typeName, MID, y, 17, false, GREY)); y += 14 }
  const shown = blocks.slice(0, 3), size = shown.length > 1 ? 26 : 42
  for (const b of shown) {
    texts.push(words(b.work, MID, y += size * 0.75, size, true, INK)); y += size * 0.5
    if (b.rest) { texts.push(words(`${b.rest} rest`, MID, y += 10, 16, false, GREY)); y += 10 }
  }
  if (blocks.length > shown.length) { texts.push(words(`+ ${blocks.length - shown.length} more`, MID, y += 10, 15, false, GREY)); y += 10 }
  texts.push(words(u === 'mi' ? 'Pace per mile' : 'Pace per km', MID, y += 20, 13, false, GREY))
  const from = y + 16, end = work.length > MOST ? 484 : 500, each = Math.min(52, (end - from) / reps.length), h = Math.min(34, each * 0.72)
  const shapes = reps.map((p, i) => box(58, from + each * i + (each - h) / 2, 206 * paceShare(p, fast, slow), h, 7, p === fast ? splitBlue.fast : splitBlue.rest))
  reps.forEach((p, i) => {
    const at = from + each * (i + 0.5), t = Math.min(19, each * 0.62)
    texts.push(words(String(i + 1), 38, at, t * 0.9, false, GREY, 34), words(fmtMMSS(p / distIn(1, u)), 304, at, t, true, INK, 74))
  })
  if (work.length > MOST) texts.push(words(`+ ${work.length - MOST} more`, MID, 496, 13, false, GREY))
  const names = ['Distance', 'Time', 'Avg pace']
  numbersOf(run, u).forEach((v, i) => texts.push(words(names[i], third(i), 528, 13, false, GREY, 112), words(v, third(i), 554, 20, true, INK, 112)))
  return scene(WHITE, shapes, texts)
}

/** The run is the result of a race in the calendar. */
export function raceScene(race: Pick<Mine, 'name'> | undefined, run: Pick<Run, 'distanceKm' | 'timeSec' | 'date'>, line: readonly Pt[] | null, u: DistUnit): Scene | null {
  if (!race) return null
  const [distance, time, pace] = numbersOf(run, u), name = lines(race.name, 29), low = line ? 0 : -110
  const texts = name.map((t, i) => words(t, MID, (name.length > 1 ? 64 : 80) + 36 * i, 29, true, WHITE))
  texts.push(words(fmtDateFull(run.date), MID, name.length > 1 ? 136 : 116, 16, false, WHITE), words(time, MID, 436 + low, 64, true, WHITE))
  for (const [i, [k, v]] of [['Distance', distance], ['Avg pace', pace]].entries()) texts.push(words(k, 105 + 150 * i, 502 + low, 14, false, WHITE, 140), words(v, 105 + 150 * i, 530 + low, 22, true, WHITE, 140))
  return scene(palette.runningStrong, line ? [art(line, 164, 230, 210, WHITE, 6)] : [], texts, WHITE)
}
