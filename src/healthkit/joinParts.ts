// RA-66: several workouts → one Run. A break between two of them is a pause. Pure. Check: node src/healthkit/joinParts.check.ts
import type { Run, Segment, Split } from '../types/index.ts'
import { BEST_KEYS, bestsOf, SAME_RUN, secAt, type Bests, type Pt } from './bests.ts'
import { form, KM_PER_MI, kmLine, mapWorkout, meanHr, PAUSE, pauses, RESUME, round2, SEGMENT, type Sample, type WorkoutInput } from './mapWorkout.ts'

/** One workout as read from Health, and what the import makes of it (steps and plan included). */
export interface Part { w: WorkoutInput; hr: Sample[]; dist: Sample[]; steps: Sample[]; stride: Sample[]; run: Run }

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
/** null only when no part has it */
const total = (v: (number | null)[]) => (v.some(x => x != null) ? sum(v.map(x => x ?? 0)) : null)
const have = (v: (number | null)[]) => v.filter((x): x is number => x != null)

export const breakSec = (a: Part, b: Part) => (b.w.start.getTime() - a.w.end.getTime()) / 1000

/** Seconds stood still between two parts: the break, and a pause that the first one ended with. */
export function restSec(a: Part, b: Part): number {
  const end = a.w.end.getTime(), last = pauses(a.w.events ?? [], end).pop()
  return Math.round((b.w.start.getTime() - (last && last[1] >= end ? last[0] : end)) / 1000)
}

/** parts: two or more, oldest first, not overlapping. */
export function joinParts(parts: Part[]): Run {
  const runs = parts.map(p => p.run), first = parts[0].w, last = parts[parts.length - 1].w
  const distanceKm = round2(sum(runs.map(r => r.distanceKm))), timeSec = sum(runs.map(r => r.timeSec))
  const all = (k: 'hr' | 'dist' | 'steps' | 'stride') => parts.flatMap(p => p[k])
  const events = parts.flatMap((p, i) => [
    ...(p.w.events ?? []).filter(e => e.type !== SEGMENT),
    ...(i < parts.length - 1 ? [{ type: PAUSE, start: p.w.end, end: p.w.end }, { type: RESUME, start: parts[i + 1].w.start, end: parts[i + 1].w.start }] : []),
  ])
  const w: WorkoutInput = {
    uuid: first.uuid, start: first.start, end: last.end, duration: { unit: 's', quantity: timeSec },
    totalDistance: { unit: 'km', quantity: distanceKm }, events, metadata: first.metadata,
  }
  const base = mapWorkout(w, all('hr'), all('dist'), all('steps'), all('stride'))
  const walked = runs.filter(r => r.cadence != null)   // a part without step samples says nothing about cadence
  const withHr = runs.filter(r => r.avgHr != null), mins = have(runs.map(r => r.minHr)), maxs = have(runs.map(r => r.maxHr))

  // each part's own line, one after the other
  const lines = parts.map(p => kmLine(p.w, p.dist, p.run.distanceKm, pauses(p.w.events ?? [], p.w.end.getTime())))
  const paused = pauses(events, last.end.getTime())
  const line = lines.every(l => l != null) ? chain(lines as Pt[][], runs) : null
  const splits = (link: number): Split[] => (line ? splitsOf(line, link, distanceKm, timeSec, first.start.getTime(), paused, all('hr'), all('steps'), all('stride')) : [])

  return {
    ...base, distanceKm, timeSec,
    avgHr: withHr.length ? Math.round(sum(withHr.map(r => r.avgHr! * r.timeSec)) / sum(withHr.map(r => r.timeSec))) : null,
    minHr: mins.length ? Math.min(...mins) : null,
    maxHr: maxs.length ? Math.max(...maxs) : null,
    cadence: walked.length ? Math.round(sum(walked.map(r => r.cadence! * r.timeSec)) / sum(walked.map(r => r.timeSec))) : null,
    elevGain: total(runs.map(r => r.elevGain)),
    calories: total(runs.map(r => r.calories)),
    weather: runs.find(r => r.weather)?.weather ?? null,
    indoor: runs.every(r => r.indoor === true) ? true : runs.some(r => r.indoor === false) ? false : null,
    splits: splits(1),
    splitsMi: line ? splits(KM_PER_MI) : null,
    bests: bestsAcross(parts, lines),
    segments: segmentsOf(runs),
  }
}

function chain(lines: Pt[][], runs: Run[]): Pt[] {
  const out: Pt[] = []
  let km = 0, sec = 0
  lines.forEach((l, i) => {
    const { distanceKm: d, timeSec: t } = runs[i]
    for (const [k, s] of l) out.push([km + Math.min(k, d), sec + Math.min(s, t)])
    km += d; sec += t
    out.push([km, sec])   // the line may end a second early
  })
  return out
}

function splitsOf(line: Pt[], link: number, distanceKm: number, timeSec: number, start: number, paused: [number, number][], hr: Sample[], steps: Sample[], stride: Sample[]): Split[] {
  /** Active second → clock time; on the edge of a pause: before it, or after it. */
  const clock = (sec: number, after: boolean) => paused.reduce((t, [a, b]) => (t > a || (after && t >= a) ? t + b - a : t), start + sec * 1000)
  const n = Math.ceil(distanceKm / link - 0.005)   // as in appleChain()
  const out: Split[] = []
  let before = 0
  for (let i = 1; i <= n; i++) {
    const sec = i < n ? secAt(line, i * link, 'first') : timeSec
    const from = clock(before, true), to = clock(sec, false), time = Math.round(sec) - Math.round(before)
    out.push({ km: i < n ? round2(i * link) : distanceKm, timeSec: time, avgHr: meanHr(hr, from, to), ...form(steps, stride, paused, from, to, time) })
    before = sec
  }
  return out
}

/** Parts with less than a minute between them count as one stretch. */
function bestsAcross(parts: Part[], lines: (Pt[] | null)[]): Bests {
  const out: Bests = {}
  for (let i = 0; i < parts.length;) {
    let j = i + 1
    while (j < parts.length && restSec(parts[j - 1], parts[j]) < SAME_RUN) j++
    const ls = lines.slice(i, j), runs = parts.slice(i, j).map(p => p.run)
    if (ls.every(l => l != null)) {
      const got = bestsOf(chain(ls as Pt[][], runs), round2(sum(runs.map(r => r.distanceKm))), sum(runs.map(r => r.timeSec)))
      for (const k of BEST_KEYS) if (got[k] != null) out[k] = Math.min(out[k] ?? Infinity, got[k])
    }
    i = j
  }
  return out   // never null: null would make the app take a best time from the splits
}

function segmentsOf(runs: Run[]): Segment[] {
  let blocks = 0
  return runs.flatMap((r, i): Segment[] => {
    if (!r.segments?.length) return [{ type: 'main', label: `Run ${i + 1}`, distanceKm: r.distanceKm, timeSec: r.timeSec, avgHr: r.avgHr, part: i + 1 }]
    const from = blocks
    blocks += 1 + Math.max(-1, ...r.segments.map(s => s.goal?.block[0] ?? -1))
    return r.segments.map(s => (s.goal ? { ...s, goal: { ...s.goal, block: [s.goal.block[0] + from, s.goal.block[1], s.goal.block[2], s.goal.block[3]] } } : s))
  })
}
