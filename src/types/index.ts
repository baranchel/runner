import type { Bests } from '../healthkit/bests.ts'

export interface RunType {
  id: string
  name: string
  hue: number
  defaultShoeId: string | null  // RA-8: shoe new runs of this type get
}

/** RA-6: a distance as the Watch plan (or the user, in the Builder) set it — names use this, figures use km. */
export type PlanUnit = 'm' | 'km' | 'mi' | 'yd' | 'ft'
export interface PlannedDist { value: number; unit: PlanUnit }

export interface Segment {
  type: 'warmup' | 'rep' | 'rest' | 'main' | 'cooldown'
  label: string
  distanceKm: number
  timeSec: number
  avgHr: number | null
  /** RA-40: the planned goal of a Watch workout step (from its WorkoutKit plan); absent = no plan / open goal.
   *  block = [blockIndex, iteration, iterations, stepsPerIteration]; kind = the plan step's purpose
   *  (absent on runs saved before effort levels, until the plan backfill rewrites them). */
  goal?: { km?: number; sec?: number; paceSec?: number; effort: Effort; kind?: 'work' | 'recovery'; block: [number, number, number, number]; planned?: PlannedDist }
  part?: number   // RA-66: this step is a whole run of a merged one (its place, from 1); the user can label it
}

export interface Split {
  km: number       // 1, 2, … or partial endpoint e.g. 5.5
  timeSec: number  // time for that km (or partial km)
  avgHr: number | null
  cadence?: number | null  // RA-43: steps/min in this split; absent on splits saved before RA-43 (backfill fills them)
  strideM?: number | null  // RA-43: Apple's stride length (m), duration-weighted; null = not measured
}

/** RA-42: run structure. A sub-type is blocks; a block is reps × steps. Label + match key are computed. */
export type Effort = 'work' | 'fast' | 'steady' | 'easy' | 'rest'  // work = a work step with no intensity (default; F/S/E only on Fartlek or set by hand)
export interface SubStep { km?: number; sec?: number; effort: Effort; paceSec?: number; planned?: PlannedDist }  // exactly one of km / sec; paceSec (s/km) only tells equal blocks apart, never shown in the name
export interface SubBlock { reps: number; steps: SubStep[] }
export interface SubType { blocks: SubBlock[] }  // blocks: [] = the user chose "None"

/** Fields the Edit Run modal can change. Stored in runs.edits, applied on top of HealthKit values. */
export type EditFields = 'name' | 'distanceKm' | 'timeSec' | 'avgHr' | 'minHr' | 'maxHr' | 'elevGain'
export type RunEdits = Partial<Pick<Run, EditFields>>

/** RA-66: what a merged run was made from, oldest first (the first one is the run itself), and its own row from before.
 *  rest = seconds stood still before this part. A coach gets only km, sec and rest. */
export interface Merge { parts: { id: string; uuid: string; km: number; sec: number; rest: number }[]; before: Record<string, unknown> }

export interface Run {
  id: string
  healthkitUuid: string
  typeId: string | null
  name: string            // default "<TypeName>: <Distance>km", user-editable
  date: string            // 'YYYY-MM-DD'
  startedAt: string | null  // ISO start time; null for runs saved before RA-3
  distanceKm: number
  timeSec: number
  avgHr: number | null
  maxHr: number | null
  minHr: number | null          // lowest HR recorded
  elevGain: number | null
  cadence: number | null
  strideM: number | null        // RA-43: Apple's stride length (m) for the run; null = not measured (pre-watchOS 9, no Watch)
  calories: number | null       // active kcal from HealthKit (RA-3); null for older rows
  source: 'apple_health' | 'strava' | 'garmin'
  notes: string | null
  segments: Segment[] | null
  splits: Split[]
  bests?: Bests | null      // RA-37: fastest seconds per badge distance anywhere in the run; null / absent = not measured (splits are used)
  splitsMi: Split[] | null  // RA-6: Apple's mile splits (km = endpoint in km); null = not read yet
  weather: { tempC: number; humidity: number } | null
  hrHist: Record<string, number> | null  // seconds at each bpm (rounded); zones are computed from it (RA-9)
  hrCurve: [number, number][] | null    // HR chart: [min, max] bpm per 1/80 of active time; null = no HR recorded
  needsType: boolean      // RA-39: new run (started after signup) still waiting for the user's type answer
  shoeId: string | null   // RA-8: shoe worn on this run; null = none
  subType: SubType | null // RA-42: saved sub-type; null = not set (screens show the detected one)
  rpe?: number | null       // RA-79: how hard it felt, 1–10, set by the user; null / absent = not rated
  indoor?: boolean | null   // RA-77: Apple Health's indoor flag; null / absent = unknown, treated as outdoor
  photo?: string | null     // RA-70: path in the bucket run-photos
  merge?: Merge | null      // RA-66: this run was made from several; null / absent = a normal run
  edits?: RunEdits        // manual edits; the other fields already include them
}

export interface MonthStats {
  year: number
  month: number           // 1–12
  cutoffDay: number | null // null = full month; set to today's day for mid-month comparison
  runCount: number
  totalDistanceKm: number
  totalTimeSec: number
  avgPaceSecPerKm: number
  avgHr: number | null
}

export interface PeriodStats {
  totalDistanceKm: number
  totalTimeSec: number
  runCount: number
  avgDistanceKm: number
  avgTimeSec: number
  avgPaceSecPerKm: number
}

export interface User {
  name: string
  email: string
  unit: 'km' | 'mi'
}
