// Pure: one HealthKit workout + its samples → Run. No React Native imports (node self-check runs it).
import type { Run, Segment, Split } from '../types/index.ts'
import { bestsOf, throughMarks, type Bests, type Pt } from './bests.ts'

export interface Q { unit: string; quantity: number }
export interface Sample { start: Date; end: Date; value: number }
export interface WorkoutEvent { type: number; start: Date; end: Date }
export interface WorkoutInput {
  uuid: string
  start: Date
  end: Date
  duration: Q
  totalDistance?: Q
  totalEnergyBurned?: Q                                // active calories
  events?: WorkoutEvent[]                              // pauses + Apple's split segments
  activities?: { start: Date; end: Date; durationSec: number }[]  // custom-workout steps (no names in HealthKit API)
  hrSummary?: { avg: number; min: number; max: number } // Apple's own workout HR statistics, if available
  metadata: { HKElevationAscended?: Q; HKWeatherTemperature?: Q; HKWeatherHumidity?: Q; HKTimeZone?: string; HKIndoorWorkout?: unknown }
}

// HKWorkoutEventType values
export const PAUSE = 1, RESUME = 2, MOTION_PAUSED = 5, MOTION_RESUMED = 6, SEGMENT = 7

const HR_GAP_CAP = 10  // s: a longer gap between HR samples (pause, lost contact) counts as 10 s
const LAST_HR_SEC = 5  // s: weight of the final HR sample

const M_PER: Record<string, number> = { m: 1, meters: 1, cm: 0.01, km: 1000, ft: 0.3048, mi: 1609.344, yd: 0.9144 }
const SEC_PER: Record<string, number> = { s: 1, ms: 0.001, min: 60, hr: 3600, h: 3600 }
const KCAL_PER: Record<string, number> = { kcal: 1, Cal: 1, cal: 0.001, kJ: 0.239006, J: 0.000239006 }
export const meters = (q: Q) => q.quantity * (M_PER[q.unit] ?? 1)
export const seconds = (q: Q) => q.quantity * (SEC_PER[q.unit] ?? 1)

/** RA-39: a run that started after the account was created must get a type answer from the user. */
// Supabase sends microseconds (.123456); trim to ms so Hermes' Date.parse can't return NaN (as in api/sync.ts)
export const parseIso = (s: string) => Date.parse(s.replace(/(\.\d{3})\d+/, '$1'))
export const needsType = (startedAt: string | null, accountCreatedAt: string | null): boolean =>
  !!startedAt && !!accountCreatedAt && parseIso(startedAt) > parseIso(accountCreatedAt)
export const round2 = (n: number) => Math.round(n * 100) / 100
const ms = (d: Date) => d.getTime()

/** 'YYYY-MM-DD' in the run's own time zone (HKTimeZone), else the phone's. */
function localDay(d: Date, timeZone?: string) {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
    } catch { /* unknown zone → phone's zone */ }
  }
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function meanHr(hr: Sample[], from: number, to: number): number | null {
  const v = hr.filter(s => ms(s.start) >= from && ms(s.start) < to).map(s => s.value)
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null
}

/** Time-weighted HR stats + seconds at each bpm. Each sample counts until the next one (capped),
 *  minus paused time: the Watch keeps measuring HR while paused, Fitness's zone times leave it out. */
function hrStats(hr: Sample[], paused: [number, number][]) {
  if (hr.length === 0) return null
  const hist: Record<string, number> = {}
  let sum = 0, weight = 0
  hr.forEach((s, i) => {
    const next = hr[i + 1]
    const t = ms(s.start)
    const span = next ? Math.min((ms(next.start) - t) / 1000, HR_GAP_CAP) : LAST_HR_SEC
    const w = span - pausedIn(paused, t, t + span * 1000) / 1000
    if (w <= 0) return
    sum += s.value * w; weight += w
    // Floor, not round: zone starts are whole bpm, so floor(v) >= start exactly when v >= start (156.6 stays below 157, as in Fitness).
    const bpm = String(Math.floor(s.value))
    hist[bpm] = (hist[bpm] ?? 0) + w
  })
  for (const k of Object.keys(hist)) {
    hist[k] = Math.round(hist[k])
    if (hist[k] === 0) delete hist[k]
  }
  const values = hr.map(s => s.value)
  return {
    avg: weight ? Math.round(sum / weight) : null,
    min: Math.round(Math.min(...values)),
    max: Math.round(Math.max(...values)),
    hist,
  }
}

const CURVE_BUCKETS = 80

/** HR line for the chart: [min, max] bpm per slice of active time. HR while paused is left out, so the
 *  x axis is the run's (active) time, like the splits. An empty slice copies the one before it. */
function hrCurve(hr: Sample[], start: number, activeSec: number, paused: [number, number][]): [number, number][] | null {
  if (activeSec <= 0) return null
  const lo = Array<number>(CURVE_BUCKETS).fill(Infinity), hi = Array<number>(CURVE_BUCKETS).fill(-Infinity)
  for (const s of hr) {
    const t = ms(s.start)
    if (paused.some(([a, b]) => t >= a && t < b)) continue
    const active = (t - start - pausedIn(paused, start, t)) / 1000
    const i = Math.min(CURVE_BUCKETS - 1, Math.max(0, Math.floor((active / activeSec) * CURVE_BUCKETS)))
    lo[i] = Math.min(lo[i], s.value); hi[i] = Math.max(hi[i], s.value)
  }
  const first = lo.findIndex(Number.isFinite)
  if (first < 0) return null
  let prev: [number, number] = [Math.round(lo[first]), Math.round(hi[first])]
  return lo.map((l, i) => (Number.isFinite(l) ? (prev = [Math.round(l), Math.round(hi[i])]) : prev))
}

/** Paused time ranges (pause/resume, auto-pause). A pause with no resume runs to the end. */
export function pauses(events: WorkoutEvent[], end: number): [number, number][] {
  const out: [number, number][] = []
  let from: number | null = null
  for (const e of [...events].sort((a, b) => ms(a.start) - ms(b.start))) {
    if ((e.type === PAUSE || e.type === MOTION_PAUSED) && from == null) from = ms(e.start)
    else if ((e.type === RESUME || e.type === MOTION_RESUMED) && from != null) { out.push([from, ms(e.start)]); from = null }
  }
  if (from != null) out.push([from, end])
  return out
}

export const pausedIn = (p: [number, number][], from: number, to: number) =>
  p.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0)

/** Sum of sample values inside [from, to); a sample crossing an edge counts by its overlap. */
function sumIn(dist: Sample[], from: number, to: number) {
  return dist.reduce((sum, s) => {
    const a = ms(s.start), b = ms(s.end)
    if (b <= a) return sum + (a >= from && a < to ? s.value : 0)
    return sum + s.value * Math.max(0, Math.min(b, to) - Math.max(a, from)) / (b - a)
  }, 0)
}

/** RA-43: mean of stride samples (m) inside [from, to), weighted by overlap; a zero-length sample weighs 1 s. */
function strideIn(stride: Sample[], from: number, to: number): number | null {
  let sum = 0, weight = 0
  for (const s of stride) {
    const a = ms(s.start), b = ms(s.end)
    const o = b <= a ? (a >= from && a < to ? 1000 : 0) : Math.max(0, Math.min(b, to) - Math.max(a, from))
    sum += s.value * o; weight += o
  }
  return weight > 0 ? round2(sum / weight) : null
}

/** RA-43: steps inside [from, to) minus those taken while paused (the Watch keeps counting steps during a pause). */
const activeSteps = (steps: Sample[], paused: [number, number][], from: number, to: number) =>
  sumIn(steps, from, to) - paused.reduce((n, [a, b]) => n + (Math.min(b, to) > Math.max(a, from) ? sumIn(steps, Math.max(a, from), Math.min(b, to)) : 0), 0)

/** RA-43: one split's cadence (active steps ÷ its active minutes, like the run's) and stride. */
export function form(steps: Sample[], stride: Sample[], paused: [number, number][], from: number, to: number, timeSec: number) {
  const n = activeSteps(steps, paused, from, to)
  return { cadence: n > 0 && timeSec > 0 ? Math.round(n / (timeSec / 60)) : null, strideM: strideIn(stride, from, to) }
}

export const KM_PER_MI = 1.609344
/** Apple's own splits: the Watch stores km and mile splits as two chains of segment events from the workout start.
 *  link = 1 (km chain, ceil(km) links) or KM_PER_MI (mile chain). Time excludes pauses (as in Fitness).
 *  Split.km is always the endpoint in km (mile rows end at 1.61, 3.22, …, run distance). */
function appleChain(w: WorkoutInput, distanceKm: number, link = 1): WorkoutEvent[] | null {
  const segs = (w.events ?? []).filter(e => e.type === SEGMENT)
  if (segs.length === 0 || distanceKm <= 0) return null
  const want = Math.ceil(distanceKm / link - 0.005)
  // the km chain has the shorter first link; with both chains the same length (1.61–2 km) only this tells them apart
  const firsts = segs.filter(e => ms(e.start) === ms(w.start)).sort((a, b) => (ms(a.end) - ms(b.end)) * (link === 1 ? 1 : -1))
  for (const first of firsts) {
    const chain = [first]
    let next: WorkoutEvent | undefined
    while ((next = segs.find(e => ms(e.start) === ms(chain[chain.length - 1].end))) && chain.length <= want) chain.push(next)
    if (chain.length === want) return chain
  }
  return null
}

function appleSplits(w: WorkoutInput, distanceKm: number, hr: Sample[], steps: Sample[], stride: Sample[], link = 1): Split[] | null {
  const chain = appleChain(w, distanceKm, link)
  if (!chain) return null
  const p = pauses(w.events ?? [], ms(w.end))
  return chain.map((e, i) => {
    const from = ms(e.start), to = ms(e.end)
    const timeSec = Math.round((to - from - pausedIn(p, from, to)) / 1000)
    return {
      km: i < chain.length - 1 ? round2((i + 1) * link) : round2(distanceKm),
      timeSec, avgHr: meanHr(hr, from, to), ...form(steps, stride, p, from, to, timeSec),
    }
  })
}

/** RA-37 / RA-66: distance over active time, bent through Apple's km marks (without them: through the run's total). null = no distance samples. */
export function kmLine(w: WorkoutInput, dist: Sample[], distanceKm: number, paused: [number, number][]): Pt[] | null {
  if (dist.length === 0 || distanceKm <= 0) return null
  const start = ms(w.start)
  const active = (t: number) => Math.max(0, (t - start - pausedIn(paused, start, t)) / 1000)
  const line: Pt[] = [[0, 0]]
  let km = 0, sec = 0
  for (const s of dist) {
    sec = Math.max(sec, active(ms(s.start))); line.push([km, sec])   // a gap between samples = standing still
    km += s.value / 1000
    sec = Math.max(sec, active(ms(s.end))); line.push([km, sec])
  }
  const chain = appleChain(w, distanceKm)
  const marks: Pt[] = chain
    ? chain.map((e, i) => [i < chain.length - 1 ? i + 1 : distanceKm, active(ms(e.end))])
    : [[distanceKm, sec]]
  return throughMarks(line, marks)
}

/** RA-37: fastest stretch per badge distance. null = nothing was measured. */
function bests(w: WorkoutInput, dist: Sample[], distanceKm: number, timeSec: number, paused: [number, number][]): Bests | null {
  const line = kmLine(w, dist, distanceKm, paused)
  return line && bestsOf(line, distanceKm, timeSec)
}

/** Fallback splits from distance samples (m). Time = sum of sample durations, so pauses don't count. */
function sampleSplits(dist: Sample[], hr: Sample[], steps: Sample[], stride: Sample[], paused: [number, number][]): Split[] {
  const out: Split[] = []
  if (dist.length === 0) return out
  let cum = 0, active = 0, lastActive = 0, lastWall = ms(dist[0].start), nextKm = 1
  for (const s of dist) {
    const dur = (ms(s.end) - ms(s.start)) / 1000
    while (s.value > 0 && cum + s.value >= nextKm * 1000) {
      const f = (nextKm * 1000 - cum) / s.value
      const tActive = active + f * dur
      const wall = ms(s.start) + f * dur * 1000
      const timeSec = Math.round(tActive - lastActive)
      out.push({ km: nextKm, timeSec, avgHr: meanHr(hr, lastWall, wall), ...form(steps, stride, paused, lastWall, wall, timeSec) })
      lastActive = tActive; lastWall = wall; nextKm++
    }
    cum += s.value; active += dur
  }
  if (cum / 1000 - (nextKm - 1) >= 0.05) {
    const end = ms(dist[dist.length - 1].end) + 1
    const timeSec = Math.round(active - lastActive)
    out.push({ km: round2(cum / 1000), timeSec, avgHr: meanHr(hr, lastWall, end), ...form(steps, stride, paused, lastWall, end, timeSec) })
  }
  return out
}

const STEP_GAP = 30  // s/km: paces closer than this are one group (all "work")

/** Custom-workout steps → segments. HealthKit gives no step names, so they're "Step N" (+ "Open" for the
 *  time after the last step). Type only drives the colour: the faster pace group = rep, slower = rest. */
function stepSegments(w: WorkoutInput, dist: Sample[], hr: Sample[]): Segment[] | null {
  const acts = [...(w.activities ?? [])].sort((a, b) => ms(a.start) - ms(b.start))
  if (acts.length < 2) return null  // one activity = an ordinary run
  const p = pauses(w.events ?? [], ms(w.end))
  const rows = acts.map((a, i) => ({ label: `Step ${i + 1}`, from: ms(a.start), to: ms(a.end), timeSec: Math.round(a.durationSec) }))
  const lastEnd = ms(acts[acts.length - 1].end)
  const openSec = Math.round((ms(w.end) - lastEnd - pausedIn(p, lastEnd, ms(w.end))) / 1000)
  if (openSec >= 1) rows.push({ label: 'Open', from: lastEnd, to: ms(w.end), timeSec: openSec })

  const segs = rows.map(r => ({
    label: r.label, timeSec: r.timeSec,
    distanceKm: Math.round(sumIn(dist, r.from, r.to)) / 1000,
    avgHr: meanHr(hr, r.from, r.to),
  }))
  return typeByPace(segs.map(s => ({ type: 'main' as const, ...s })))
}

/** Colour steps by pace: split the paces at the biggest jump, everything at or below it is the fast group. */
function typeByPace(segs: Segment[]): Segment[] {
  const paces = segs.filter(s => s.label !== 'Open' && s.distanceKm > 0).map(s => s.timeSec / s.distanceKm).sort((a, b) => a - b)
  let cut = Infinity, gap = STEP_GAP
  for (let i = 1; i < paces.length; i++) if (paces[i] - paces[i - 1] > gap) { gap = paces[i] - paces[i - 1]; cut = paces[i - 1] }
  return segs.map(s => {
    const pace = s.distanceKm > 0 ? s.timeSec / s.distanceKm : Infinity
    const type: Segment['type'] = s.label === 'Open' || pace > cut ? 'rest' : cut === Infinity ? 'main' : 'rep'
    return { ...s, type }
  })
}

/** The Watch's own distance per step (getStepKm, in step order) replaces the sample-based one. Sample distance
 *  smears across steps (a 400 m rep read 0.26 km, the jog after it 0.41 km), the Watch's is what Fitness shows.
 *  The "Open" tail keeps its sample distance. Wrong count / no data → unchanged. Types are re-done by pace. */
export function withStepKm(segs: Segment[] | null, kms: number[] | null): Segment[] | null {
  if (!segs || !kms) return segs
  const steps = segs.length - (segs[segs.length - 1]?.label === 'Open' ? 1 : 0)
  if (kms.length !== steps) return segs
  return typeByPace(segs.map((s, i) => i < steps ? { ...s, distanceKm: Math.round(kms[i] * 1000) / 1000 } : s))
}

// Fitness truncates whole numbers (14.65 m → 14 m, 19.6° → 19°, 1:04:06.7 → 1:04:06); we do the same.
function weather(m: WorkoutInput['metadata']): Run['weather'] {
  const t = m.HKWeatherTemperature, h = m.HKWeatherHumidity
  if (!t || !h) return null
  const c = /F/i.test(t.unit) ? (t.quantity - 32) * 5 / 9 : t.quantity
  const pct = h.quantity <= 1 ? h.quantity * 100 : h.quantity  // HealthKit may give 0–1 or 0–100
  return { tempC: Math.trunc(c), humidity: Math.round(pct) }
}

/** RA-77: null = the app that recorded the run didn't say. */
export const indoor = (v: unknown): boolean | null => (v === true || v === 1 ? true : v === false || v === 0 ? false : null)

/** hr in bpm, dist in meters, steps in count, stride in m; all sorted by start, all from this workout's time range. */
export function mapWorkout(w: WorkoutInput, hr: Sample[], dist: Sample[], steps: Sample[], stride: Sample[] = []): Run {
  const distM = w.totalDistance ? meters(w.totalDistance) : dist.reduce((a, s) => a + s.value, 0)
  const distanceKm = round2(distM / 1000)
  const timeSec = Math.floor(seconds(w.duration))
  const paused = pauses(w.events ?? [], ms(w.end))
  const stats = hrStats(hr, paused)
  const sum = w.hrSummary
  const stepTotal = activeSteps(steps, paused, ms(w.start), ms(w.end) + 1)  // RA-43: steps while paused left out
  const elev = w.metadata.HKElevationAscended
  const kcal = w.totalEnergyBurned ? w.totalEnergyBurned.quantity * (KCAL_PER[w.totalEnergyBurned.unit] ?? 1) : null
  return {
    id: w.uuid.toLowerCase(),             // HealthKit gives uppercase; Postgres uuids come back lowercase
    healthkitUuid: w.uuid.toLowerCase(),
    typeId: null,
    needsType: false,       // importRuns decides (needsType() above)
    shoeId: null,           // RA-8: the user picks it (or the type's default when the type is set)
    subType: null,          // RA-42: the user confirms it
    name: `Run: ${distanceKm.toFixed(1)}km`,
    date: localDay(w.start, w.metadata.HKTimeZone),
    startedAt: w.start.toISOString(),
    distanceKm,
    timeSec,
    avgHr: sum ? Math.round(sum.avg) : stats?.avg ?? null,
    maxHr: sum ? Math.round(sum.max) : stats?.max ?? null,
    minHr: sum ? Math.round(sum.min) : stats?.min ?? null,
    elevGain: elev ? Math.floor(meters(elev)) : null,
    cadence: stepTotal > 0 && timeSec > 0 ? Math.round(stepTotal / (timeSec / 60)) : null,
    strideM: strideIn(stride, ms(w.start), ms(w.end) + 1),
    calories: kcal != null ? Math.floor(kcal) : null,
    source: 'apple_health',
    notes: null,
    segments: stepSegments(w, dist, hr),
    splits: appleSplits(w, distanceKm, hr, steps, stride) ?? sampleSplits(dist, hr, steps, stride, paused),
    bests: bests(w, dist, distanceKm, timeSec, paused),
    splitsMi: appleSplits(w, distanceKm, hr, steps, stride, KM_PER_MI),
    weather: weather(w.metadata),
    indoor: indoor(w.metadata.HKIndoorWorkout),
    hrHist: stats?.hist ?? null,
    hrCurve: hrCurve(hr, ms(w.start), timeSec, paused),
  }
}
