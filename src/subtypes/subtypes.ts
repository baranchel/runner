// Pure sub-type logic (RA-42). No React Native imports: `node src/subtypes/subtypes.check.ts` runs it.
// Label and match key are computed, never stored. Detected sub-types are shown but never saved
// (saved = Confirm on the New run card or Save in the sheet).
import type { Effort, PlannedDist, Run, Segment, SubBlock, SubStep, SubType } from '../types/index.ts'
import { distIn, type DistUnit } from '../utils/units.ts'
import { shownPace } from '../utils/step.ts'

export type Amount = { km: number } | { sec: number }
export type Tab = 'reps' | 'single' | 'builder'
export const NONE: SubType = { blocks: [] }
export const EFFORTS: Effort[] = ['work', 'fast', 'steady', 'easy', 'rest']  // the sheet's chips, Work first
export const EFFORT_LABEL: Record<Effort, string> = { work: 'Work', fast: 'Fast', steady: 'Steady', easy: 'Easy', rest: 'Rest' }
const INITIAL: Record<Effort, string> = { work: '', fast: 'F', steady: 'S', easy: 'E', rest: '' }

// ─── Builders ────────────────────────────────────────────────────────────────

export const singleSub = (amt: Amount): SubType => ({ blocks: [{ reps: 1, steps: [{ ...amt, effort: 'work' }] }] })

export const repsSub = (reps: number, amt: Amount, recoverySec?: number): SubType => ({
  blocks: [{
    reps,
    steps: [
      { ...amt, effort: 'work' },
      ...(recoverySec ? [{ sec: recoverySec, effort: 'rest' as const }] : []),
    ],
  }],
})

const fartlek = (reps: number, ...steps: [number, Effort][]): SubType =>
  ({ blocks: [{ reps, steps: steps.map(([sec, effort]) => ({ sec, effort })) }] })

/** Built-in presets (code, not data), per run type (Bar, 2026-12-18). */
export const PRESETS = {
  Intervals: [
    repsSub(10, { km: 0.2 }, 60),
    repsSub(8, { km: 0.4 }, 90),
    repsSub(6, { km: 0.8 }, 90),
    repsSub(5, { km: 1 }, 120),
    { blocks: [{ reps: 1, steps: [0.4, 0.8, 1.2, 0.8, 0.4].flatMap((km, i): SubStep[] =>
      [...(i ? [{ sec: 90, effort: 'rest' as const }] : []), { km, effort: 'work' }]) }] },  // pyramid
  ],
  Fartlek: [
    fartlek(6, [60, 'fast'], [60, 'easy']),
    fartlek(4, [180, 'fast'], [120, 'steady'], [60, 'easy']),
    fartlek(10, [30, 'fast'], [90, 'easy']),
  ],
  Race: [singleSub({ km: 5 }), singleSub({ km: 10 }), singleSub({ km: 21.1 }), singleSub({ km: 42.2 })],
  Hills: [repsSub(8, { sec: 30 }, 90), repsSub(6, { sec: 60 }, 120), repsSub(5, { sec: 120 }, 180)],
} satisfies Record<string, SubType[]>
export type PresetGroup = keyof typeof PRESETS

const PRESET_GROUP: Record<string, PresetGroup | null> = {
  interval: 'Intervals', intervals: 'Intervals', fartlek: 'Fartlek', race: 'Race', hill: 'Hills', hills: 'Hills',
  long: null, 'long run': null, tempo: null, easy: null, recovery: null,  // one distance or time: nothing to pick
}
/** The preset group the sheet opens on, by the run type's name: its own, null for Long / Tempo / Easy, Intervals for a
 *  type the user named. The sheet can switch to any other group. */
export function presetGroup(typeName: string | undefined): PresetGroup | null {
  const name = typeName?.trim().toLowerCase() ?? ''
  return Object.hasOwn(PRESET_GROUP, name) ? PRESET_GROUP[name] : 'Intervals'
}

// ─── Label + key ─────────────────────────────────────────────────────────────

const fmtPlanned = (p: PlannedDist) => `${+p.value.toFixed(2)} ${p.unit}`
/** No planned unit: km mode as before ("800 m" under 1 km), mi mode always miles. */
const fmtKm = (km: number, u: DistUnit) =>
  u === 'mi' ? `${+distIn(km, 'mi').toFixed(2)} mi` : km < 1 ? `${Math.round(km * 1000)} m` : `${+km.toFixed(2)} km`
// Unit rule (Bar, 2026-12-18): sub-types and buttons write m, km, min, sec; tables write the whole word (amountWords).
// One unit per time: under a minute seconds, else minutes. 45 → 45 sec, 60 → 1 min, 150 → 2:30 min
const clock = (sec: number) => (sec < 60 ? String(sec) : sec % 60 === 0 ? String(sec / 60) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`)
export const fmtSec = (sec: number) => `${clock(sec)} ${sec < 60 ? 'sec' : 'min'}`
/** A step's name: its planned unit if the Watch plan / user set one, else the user's distance unit. */
export const amount = (s: SubStep, u: DistUnit = 'km') =>
  s.planned ? fmtPlanned(s.planned) : s.km != null ? fmtKm(s.km, u) : fmtSec(s.sec ?? 0)
const WORDS: Record<string, [one: string, many: string]> = {
  m: ['meter', 'meters'], km: ['kilometer', 'kilometers'], mi: ['mile', 'miles'], yd: ['yard', 'yards'], ft: ['foot', 'feet'],
  min: ['minute', 'minutes'], sec: ['second', 'seconds'],
}
/** amount() for a table, with the unit as a word: "800 meters", "3:30 minutes". */
export const amountWords = (s: SubStep, u: DistUnit = 'km') => {
  const [n, unit] = amount(s, u).split(' ')
  return `${n} ${WORDS[unit][n === '1' ? 0 : 1]}`
}
// any step under 1 km → all in metres ("400–800–1200 m"), else km ("1–2–3 km")
function joinKm(steps: SubStep[], u: DistUnit): string {
  const unit = steps[0].planned?.unit
  if (unit && steps.every(s => s.planned?.unit === unit)) return `${steps.map(s => +s.planned!.value.toFixed(2)).join('–')} ${unit}`
  if (u === 'mi') return `${steps.map(s => +distIn(s.km!, 'mi').toFixed(2)).join('–')} mi`
  return steps.some(s => s.km! < 1) ? `${steps.map(s => Math.round(s.km! * 1000)).join('–')} m` : `${steps.map(s => +s.km!.toFixed(2)).join('–')} km`
}

/** Every step in running order. Rests at the two ends don't count, and one effort all through = plain Work
 *  (Fast / Steady / Easy only say something next to each other). */
function flat(sub: SubType): SubStep[] {
  const one = new Set(sub.blocks.flatMap(b => b.steps).filter(s => s.effort !== 'rest').map(s => s.effort)).size === 1
  return stripSlow((one ? plain(sub) : sub).blocks.flatMap(b => Array.from({ length: b.reps }, () => b.steps).flat()))
}
const stepKey = (s: SubStep) => JSON.stringify([s.km ?? null, s.sec ?? null, s.effort])

/** Pace splits a session only where the same step was entered at different paces: 4 × 400 m at 5:00 + 4 × 400 m at 4:40
 *  (Bar, 2026-12-18). One mark per step: '' = its pace says nothing, else '@0', '@1'… in the order the paces appear.
 *  The figure itself never counts, so the same session a bit quicker stays the same sub-type. */
function paceMarks(steps: SubStep[]): string[] {
  const seen = new Map<string, (number | undefined)[]>()
  for (const s of steps) {
    const ps = seen.get(stepKey(s)) ?? []
    if (!ps.includes(s.paceSec)) seen.set(stepKey(s), [...ps, s.paceSec])
  }
  return steps.map(s => { const ps = seen.get(stepKey(s))!; return ps.length > 1 ? `@${ps.indexOf(s.paceSec)}` : '' })
}

/** The shortest way to write it: 8 steps typed one by one, or 7 × 400 m + 400 m → 8 × 400 m.
 *  ponytail: only when the whole session is one repeat; a mix (4 × 400 + 4 × 200) keeps the blocks it was entered with,
 *  except that equal blocks right after each other are joined. A block in between (rest or work) keeps them apart,
 *  and so does another pace. */
export function short(sub: SubType): SubType {
  const steps = flat(sub)
  if (steps.length === 0) return sub
  if (steps.length === 1) return { blocks: [{ reps: 1, steps }] }
  const marks = paceMarks(steps)
  const split = marks.some(m => m !== '')
  if (split && sub.blocks.length === 1 && sub.blocks[0].reps > 1) return sub  // 3 × (400 quick / 400 slow): one set, as entered
  const keys = steps.map(stepKey)
  for (let len = 1; len <= Math.ceil(steps.length / 2); len++) {
    // the last rest is trimmed, so a repeat that ends in a rest is one step short
    const reps = (steps.length + (steps[len - 1].effort === 'rest' ? 1 : 0)) / len
    if (!Number.isInteger(reps) || !keys.every((k, i) => k === keys[i % len])) continue
    if (reps > 50) break  // subProblem's limit
    if (!split) return { blocks: [{ reps, steps: steps.slice(0, len) }] }
    // one repeat at several paces: a new block wherever the pace changes
    const blocks: SubBlock[] = []
    let before = ''
    for (let r = 0; r < reps; r++) {
      const rep = steps.slice(0, len).map((u, i) => steps[r * len + i] ?? u)  // the last rep gets its trimmed rest back
      const mark = rep.map((_, i) => marks[r * len + i] ?? '').join()
      if (r > 0 && mark === before) blocks[blocks.length - 1].reps++
      else blocks.push({ reps: 1, steps: rep })
      before = mark
    }
    return { blocks }
  }
  const one = new Set(steps.filter(s => s.effort !== 'rest').map(s => s.effort)).size === 1
  const blocks: SubBlock[] = []
  for (const b of (one ? plain(sub) : sub).blocks) {
    const last = blocks[blocks.length - 1]
    if (last && last.reps + b.reps <= 50 && sameBlock(last, b)) blocks[blocks.length - 1] = { ...last, reps: last.reps + b.reps }
    else blocks.push(b)
  }
  return { blocks }
}
const sameBlock = (a: SubBlock, b: SubBlock) => {
  const k = (x: SubBlock) => x.steps.map(s => `${stepKey(s)}${s.paceSec ?? ''}`).join()
  return k(a) === k(b)
}
/** Two equal blocks in a row, same pace or none: they count as one (the Builder says so). */
export const hasTwins = (sub: SubType): boolean => sub.blocks.some((b, i) => i > 0 && sameBlock(sub.blocks[i - 1], b))

/** A sub-type picked for another run: its blocks, without the paces (they belong to the run they were entered for). */
export const reuse = (sub: SubType): SubType => ({
  blocks: (paceMarks(flat(sub)).some(m => m !== '') ? short(sub) : sub).blocks
    .map(b => ({ ...b, steps: b.steps.map(({ paceSec: _, ...s }) => s) })),
})

/** One effort, equal rests between the work steps: "6 × 800 m" and its rest can be told apart. */
function simpleParts(b: SubBlock, u: DistUnit): { work: string; rest: string | null } | null {
  const works = b.steps.filter(s => s.effort !== 'rest')
  const rests = b.steps.filter(s => s.effort === 'rest')
  const alternating = b.steps.every((s, i) => (s.effort !== 'rest') === (i % 2 === 0))
  // "6 × 800 m / 90 s", "400–800–1200 m / 90 s", "10 km": one effort, equal rests between work steps
  const simple = works.length > 0
    && new Set(works.map(s => s.effort)).size === 1
    && new Set(rests.map(s => amount(s, u))).size <= 1
    && (works.length === 1 || works.every(s => s.km != null))
    && (rests.length === 0 || alternating)
  if (!simple) return null
  return { work: works.length === 1 ? amount(works[0], u) : joinKm(works, u), rest: rests.length ? amount(rests[0], u) : null }
}

function blockLabel(b: SubBlock, u: DistUnit): string {
  const n = b.reps > 1 ? `${b.reps} × ` : '', p = simpleParts(b, u)
  if (p) {
    const body = p.rest ? `${p.work} / ${p.rest}` : p.work
    return b.steps.filter(s => s.effort !== 'rest').length > 1 && b.reps > 1 ? `${n}(${body})` : n + body
  }
  const body = b.steps.map(s => (s.effort === 'rest' ? amount(s, u) : [amount(s, u), INITIAL[s.effort]].filter(Boolean).join(' '))).join(' / ')
  return b.reps > 1 ? `${n}(${body})` : body
}

/** Short label; null for no sub-type or "None". */
export const label = (sub: SubType | null, u: DistUnit = 'km'): string | null =>
  blockLabels(sub, u).join(' + ') || null

/** One label per block (the New run card lists them line by line); [] for no sub-type or "None". */
export const blockLabels = (sub: SubType | null, u: DistUnit = 'km'): string[] => (sub ? short(sub).blocks.map(b => blockLabel(b, u)) : [])

/** The label with every block on its own row, for screens that have room (Bar, 2026-12-18); null like label(). */
export const labelRows = (sub: SubType | null, u: DistUnit = 'km'): string | null => blockLabels(sub, u).join('\n') || null

/** One row per block for the run screen: what was run, and the rest on its own. rest null = none, or it is written in `work`. */
export interface WorkoutRow { work: string; rest: string | null }
export const workoutRows = (sub: SubType | null, u: DistUnit = 'km'): WorkoutRow[] => (sub ? short(sub).blocks.map(b => {
  const n = b.reps > 1 ? `${b.reps} × ` : '', p = simpleParts(b, u)
  if (p) return { work: n + p.work, rest: p.rest }
  const steps = b.steps.map(s => [amount(s, u), s.effort === 'work' ? '' : s.effort].filter(Boolean).join(' ')).join(', ')
  return { work: n && b.steps.length > 1 ? `${n}(${steps})` : n + steps, rest: null }
}) : [])
/** It fits a third of the screen: one block with a short name ("10 × 400 m"). Everything else gets the whole width. */
export const fitsTile = (rows: readonly WorkoutRow[]): boolean => rows.length === 1 && rows[0].work.length <= 10

/** "Same sub-type" key (filters, Recent): the steps in running order, however they were entered (blocks, reps, one by one).
 *  Blocks at different paces are another sub-type than one block; the pace figures themselves don't count. */
export const key = (sub: SubType | null): string | null => {
  if (!sub || sub.blocks.length === 0) return null
  const steps = flat(sub), marks = paceMarks(steps)
  return steps.map((s, i) => stepKey(s) + marks[i]).join() || null
}
/** "Same workout" key (Compare): key() without any pace, so 4 + 4 at two paces = 8 × 400 m. */
export const workoutKey = (sub: SubType | null): string | null => (!sub ? null : flat(sub).map(stepKey).join() || null)

/** F / S / E → plain Work (Rest stays): what a non-Fartlek run shows and saves unless the user sets efforts. */
export const plain = (sub: SubType): SubType => ({
  blocks: sub.blocks.map(b => ({ ...b, steps: b.steps.map(s => (s.effort === 'rest' || s.effort === 'work' ? s : { ...s, effort: 'work' as const })) })),
})

// ponytail: Fartlek by type name (like RA-15's byName); a renamed type stops getting guesses — add a type flag if that matters
export const isFartlek = (name: string | undefined) => name?.trim().toLowerCase() === 'fartlek'
export const fartlekIds = (types: readonly { id: string; name: string }[]) => new Set(types.filter(t => isFartlek(t.name)).map(t => t.id))

// ─── Detection ───────────────────────────────────────────────────────────────

const RACES = [5, 10, 21.1, 42.2]
/** 10.2 → 10, 21.3 → 21.1 (race distance within 3 %), else the nearest 0.5 km (13.4 → 13.5, ≥ 1). */
export const roundKm = (km: number) => RACES.find(r => Math.abs(km - r) / r <= 0.03) ?? Math.max(1, Math.round(km * 2) / 2)
const round100 = (km: number) => Math.max(0.1, Math.round(km * 10) / 10)
const round15 = (sec: number) => Math.max(15, Math.round(sec / 15) * 15)

/** A Watch step before rounding; t = a work step's duration (for time-based reps). */
type Raw = SubStep & { t?: number }
const slow = (g: Segment) => g.type !== 'rep' && g.type !== 'main'  // rest, warmup, cooldown
const stripSlow = (steps: Raw[]) => {
  let a = 0, z = steps.length
  while (a < z && steps[a].effort === 'rest') a++
  while (z > a && steps[z - 1].effort === 'rest') z--
  return steps.slice(a, z)
}
function rawSteps(segs: Segment[]): Raw[] {
  // a work step without distance can't be placed (and would round up to 100 m): dropped
  return stripSlow(segs.filter(g => slow(g) || g.distanceKm > 0).map(g => (slow(g)
    ? { sec: g.timeSec, effort: 'rest' as const }
    : { km: g.distanceKm, t: g.timeSec, effort: g.type === 'main' ? 'steady' as const : 'fast' as const })))
}
// Watch goals end on the number, so the goal's metric is the round one: a time within 2 s of a 15 s mark,
// a distance within 15 m of a 100 m mark. Distance wins a tie (it was the default before).
const roundT = (t: number) => Math.abs(t - round15(t)) <= 2
const roundK = (km: number) => Math.abs(km - round100(km)) <= 0.015
const tidy = (s: Raw): SubStep => (s.km == null ? { sec: round15(s.sec!), effort: s.effort }
  : s.t != null && roundT(s.t) && !roundK(s.km) ? { sec: round15(s.t), effort: s.effort }
  : { km: round100(s.km), effort: s.effort })
/** Reps of one unit position: by time if their time is round and steady (≤ 3 s apart) and their distance isn't. */
function byTime(kms: number[], ts: number[]): boolean {
  const kSteady = roundK(median(kms)) && Math.max(...kms) - Math.min(...kms) <= 0.03
  const tSteady = Math.min(...ts) > 0 && roundT(median(ts)) && Math.max(...ts) - Math.min(...ts) <= 3
  if (tSteady !== kSteady) return tSteady
  if (kSteady) return false
  // neither looks like a goal: km all over the place but the time steady → timed
  return Math.max(...kms) / Math.min(...kms) > 1.1 && Math.min(...ts) > 0 && Math.max(...ts) - Math.min(...ts) <= 3
}

/** Watch steps → sub-type steps. Leading/trailing slow steps (warm-up, cool-down, last rest) are dropped. */
export const stepsFromSegments = (segs: Segment[]): SubStep[] => rawSteps(segs).map(tidy)

// a step matches a unit step: same effort, km within 10 % or sec within 20 s
const matches = (s: Raw, u: Raw) => s.effort === u.effort && (u.km != null
  ? s.km != null && (Math.abs(s.km - u.km) / u.km < 0.1 || (s.t != null && u.t != null && Math.abs(s.t - u.t) <= 3))
  : s.sec != null && Math.abs(s.sec - u.sec!) <= 20)
function repsOf(steps: Raw[], len: number): { reps: number; full: Raw[] } | null {
  const unit = steps.slice(0, len)
  // the last rep's rest was dropped with the cool-down: add it back before comparing
  const full = unit[len - 1].effort === 'rest' && steps.length % len === len - 1 ? [...steps, unit[len - 1]] : steps
  if (full.length % len) return null
  return full.every((s, i) => matches(s, unit[i % len])) ? { reps: full.length / len, full } : null
}
const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }

/** Warm-up / cool-down recorded as work: is the first / last work step > 15 s/km slower than the main set?
 *  Main set = the steps between them (3+ steps), else the other step. */
function slowEdges(work: { km?: number; t?: number }[]): [boolean, boolean] {
  const pace = (x: { km?: number; t?: number }) => x.t! / x.km!
  const slowAt = (i: number) => {
    const mid = work.length >= 3 ? work.slice(1, -1) : work.filter((_, j) => j !== i)
    const others = mid.filter(x => x.km != null).map(pace)
    return others.length > 0 && pace(work[i]) - median(others) > 15
  }
  return [slowAt(0), slowAt(work.length - 1)]
}

/** Shortest repeating unit (tolerant: real rests vary) → N × unit with median steps; no repeat → one block with every step. */
export function compress(steps: Raw[]): SubBlock {
  for (let len = 1; len < steps.length; len++) {
    const r = repsOf(steps, len)
    if (!r || r.reps < 2) continue
    const unit = steps.slice(0, len).map((u, p) => {
      const got = steps.filter((_, i) => i % len === p)  // real steps only
      if (u.km != null && got.every(g => g.km != null)) {
        const kms = got.map(g => g.km!)
        const ts = got.map(g => g.t ?? 0)
        if (byTime(kms, ts)) return { sec: round15(median(ts)), effort: u.effort }
        return { km: round100(median(kms)), effort: u.effort }
      }
      return { sec: round15(median(got.map(g => g.sec ?? 0))), effort: u.effort }
    })
    return { reps: r.reps, steps: unit }
  }
  return { reps: 1, steps: steps.map(tidy) }
}

const stepCount = (sub: SubType) => sub.blocks.reduce((n, b) => n + b.reps * b.steps.length, 0)

/** One distance or time: race distance (±3 %), else a time goal (≥ 20 min, within 10 s of a 5-minute mark,
 *  distance not round) → "45 min", else the nearest 0.5 km. */
function singleOf(km: number, t: number): SubType {
  const race = RACES.some(r => Math.abs(km - r) / r <= 0.03)
  if (!race && t >= 1200 && Math.abs(t - Math.round(t / 300) * 300) <= 10 && Math.abs(km - Math.round(km * 2) / 2) > 0.05)
    return singleSub({ sec: Math.round(t / 300) * 300 })
  return singleSub({ km: roundKm(km) })
}

/** RA-40: segments carrying plan goals → the planned sub-type, exact (no rounding). One block per plan block,
 *  steps = its first iteration, reps = the planned iterations (a run stopped early still groups with its workout).
 *  fartlek = false: a step the plan calls recovery is Rest, also when its target pace made plan.ts call it easy; plain()
 *  would turn it into Work, and 5 × (500 m + 500 m recovery) into 10 × 500 m.
 *  null = no goals, or the first iteration is incomplete → detect() guesses.
 *  ponytail: a run stopped before a later block starts loses that block; store the whole plan if that matters. */
export function fromGoals(segs: Segment[] | null, fartlek = true): SubType | null {
  const gs = (segs ?? []).flatMap(({ goal: g }) => (!g ? [] : !fartlek && g.kind === 'recovery' ? [{ ...g, effort: 'rest' as const, paceSec: undefined }] : [g]))
  if (gs.length === 0) return null
  const blocks: SubBlock[] = []
  for (const b of [...new Set(gs.map(g => g.block[0]))]) {
    const first = gs.filter(g => g.block[0] === b && g.block[1] === 0)
    if (first.length === 0 || first.length !== first[0].block[3] || first[0].block[2] > 50) return null  // subProblem allows 1–50 reps
    blocks.push({
      reps: first[0].block[2],
      steps: first.map(g => ({ ...(g.km != null ? { km: g.km } : { sec: g.sec }), effort: g.effort, ...(g.paceSec ? { paceSec: g.paceSec } : {}), ...(g.planned ? { planned: g.planned } : {}) })),
    })
  }
  // A walk between the warm-up and the first rep isn't part of the session (Bar): drop rest steps before the
  // first work / easy step, only in one-off blocks — a rest inside repeats belongs to them.
  while (blocks.length > 0 && blocks[0].reps === 1 && blocks[0].steps[0]?.effort === 'rest') {
    blocks[0].steps.shift()
    if (blocks[0].steps.length === 0) blocks.shift()
  }
  return blocks.length > 0 ? { blocks } : null
}

/** What the app guesses for a run (never saved by itself). typeDefault = defaultFor(runs, run.typeId).
 *  fartlek = the run's type is Fartlek: only then are Fast / Steady / Easy guessed; else work steps are plain Work. */
export function detect(run: Run, typeDefault: SubType | null, fartlek = false): SubType | null {
  const sub = guess(run, typeDefault, fartlek)
  return sub && !fartlek ? plain(sub) : sub
}

function guess(run: Run, typeDefault: SubType | null, fartlek: boolean): SubType | null {
  if (!run.typeId || run.distanceKm < 1) return null
  const planned = fromGoals(run.segments, fartlek)
  if (planned) return planned
  const steps = run.segments ? rawSteps(run.segments) : []
  // the main set: warm-up / cool-down never count. Slow end steps are already gone (rawSteps); a first / last
  // work step much slower than the main set (> 15 s/km) is a warm-up / cool-down recorded as work.
  const [dropFirst, dropLast] = steps.filter(s => s.effort !== 'rest').length >= 2 ? slowEdges(steps) : [false, false]
  const main = dropFirst || dropLast ? stripSlow(steps.slice(dropFirst ? 1 : 0, steps.length - (dropLast ? 1 : 0))) : steps
  const mainWork = main.filter(s => s.effort !== 'rest')
  // all steady with no rest says nothing about reps
  const block = steps.length >= 2 && !steps.every(s => s.effort === 'steady') ? compress(steps) : null
  if (block && block.reps >= 2) return { blocks: [block] }
  // one work step left = the main set of a tempo / long run → its own distance or time
  if (mainWork.length === 1) return singleOf(mainWork[0].km!, mainWork[0].t!)
  if (block) {
    const b = main !== steps && main.length >= 2 ? compress(main) : null
    return { blocks: [b && b.reps >= 2 ? b : block] }
  }
  // an Intervals run done without a Watch workout shouldn't become "8 km"
  if (typeDefault && stepCount(typeDefault) > 1) return typeDefault
  return singleOf(run.distanceKm, run.timeSec)
}

/** A type's most-used saved sub-type (ties → newest; runs are newest first). */
export function defaultFor(runs: Run[], typeId: string): SubType | null {
  const count = new Map<string, { sub: SubType; n: number }>()
  for (const r of runs) {
    const k = r.typeId === typeId ? key(r.subType) : null
    if (!k) continue
    const c = count.get(k) ?? { sub: r.subType!, n: 0 }
    c.n++
    count.set(k, c)
  }
  let best: { sub: SubType; n: number } | null = null
  for (const c of count.values()) if (!best || c.n > best.n) best = c
  return best?.sub ?? null
}

/** Effective sub-type of every run (saved ?? detected), by id. Unclassified runs → null. fartlek = Fartlek type ids. */
/** RA-6: a sub-type saved before steps carried a planned unit (or from Confirm) names its steps in the user's unit,
 *  while the run's Watch plan says "800 m". Display only: a saved step without `planned` borrows the plan goal's unit
 *  when their km match. Nothing is written; key() ignores `planned`. */
export function withPlanned(sub: SubType, segs: Segment[] | null): SubType {
  const byKm = new Map<number, PlannedDist>()
  for (const s of segs ?? []) if (s.goal?.km != null && s.goal.planned) byKm.set(Math.round(s.goal.km * 100), s.goal.planned)
  if (byKm.size === 0) return sub
  return {
    blocks: sub.blocks.map(b => ({
      ...b,
      steps: b.steps.map(st => {
        const p = st.km != null && !st.planned ? byKm.get(Math.round(st.km * 100)) : undefined
        return p ? { ...st, planned: p } : st
      }),
    })),
  }
}

export function effectiveAll(runs: Run[], fartlek: ReadonlySet<string> = new Set()): Record<string, SubType | null> {
  const defaults: Record<string, SubType | null> = {}
  const out: Record<string, SubType | null> = {}
  for (const r of runs) {
    if (!r.typeId) { out[r.id] = null; continue }
    if (!(r.typeId in defaults)) defaults[r.typeId] = defaultFor(runs, r.typeId)
    out[r.id] = r.subType ? withPlanned(r.subType, r.segments) : detect(r, defaults[r.typeId], fartlek.has(r.typeId))
  }
  return out
}

/** Distinct effective sub-types (by key) of a type's runs, newest first; "None" skipped. Same steps entered in
 *  several ways → one entry, written the shortest way. */
export function inUse(runs: Run[], eff: Record<string, SubType | null>, typeId: string): SubType[] {
  const out = new Map<string, SubType>()
  const size = (s: SubType) => short(s).blocks.reduce((n, b) => n + b.steps.length, 0)
  for (const r of runs) {
    const sub = r.typeId === typeId ? eff[r.id] ?? null : null
    const k = key(sub)
    const had = k && out.get(k)
    if (k && (!had || size(sub!) < size(had))) out.set(k, sub!)  // a Map keeps the first position
  }
  return [...out.values()]
}

// ─── Sheet helpers ───────────────────────────────────────────────────────────

/** Which sheet tab fits a sub-type. Reps / Single have no effort field and save plain Work, so a step with
 *  Fast / Steady / Easy (set by hand, or a Fartlek guess) opens in Builder, which keeps it. */
export function tabFor(sub: SubType | null): Tab {
  const b = sub?.blocks
  const one = b?.length === 1 && b[0].reps === 1 && b[0].steps.length === 1 ? b[0].steps[0] : null
  if (!b || b.length === 0 || one?.effort === 'work') return 'single'
  const st = b[0].steps
  if (b.length === 1 && st[0].effort === 'work' && (st.length === 1 || (st.length === 2 && st[1].effort === 'rest' && st[1].sec != null))) return 'reps'
  return 'builder'
}

/** The store refuses a bad sub-type: a rejected push would be marked failed for good. */
export function subProblem(sub: SubType): string | null {
  for (const b of sub.blocks) {
    if (!Number.isInteger(b.reps) || b.reps < 1 || b.reps > 50) return 'Reps must be 1–50'
    if (b.steps.length === 0) return 'Every block needs a step'
    for (const s of b.steps) {
      if ((s.km != null) === (s.sec != null)) return 'Each step needs a distance or a time'
      if (!((s.km ?? s.sec)! > 0)) return 'Distance and time must be above 0'
      if (s.sec != null && !Number.isInteger(s.sec)) return 'Time must be whole seconds'
      if (s.paceSec != null && !(Number.isInteger(s.paceSec) && s.paceSec > 0)) return 'Pace must be min:sec'
      if (s.km != null && Math.abs(s.km * 100 - Math.round(s.km * 100)) > 1e-9) return 'Distance: up to 2 decimals'
    }
  }
  return null
}

/** The Watch plan's target pace vs what was run, per work step that has a target. Paces typed in the Builder only split blocks, they are no target (Bar, 2026-12-18).
 *  name = the step's planned amount ("800 meters", "4 minutes"), so a mixed session shows which rep is which; '' if unknown. */
export function targetVsActual(segs: Segment[] | null, u: DistUnit = 'km'): { n: number; name: string; target: number; actual: number }[] {
  const plan = (segs ?? []).filter(g => g.goal?.paceSec && g.type !== 'rest' && g.distanceKm > 0)
  return plan.map((g, i) => ({
    n: i + 1, name: g.goal!.km != null || g.goal!.sec != null ? amountWords(g.goal!, u) : '',
    target: g.goal!.paceSec!, actual: Math.round(shownPace(g)),  // on the planned distance, like Fitness
  }))
}
