// HealthKit → local DB. Read-only on the Health side. Rows are insert-if-missing,
// so a re-import never touches the user's type, needs_type, notes or edits.
import { AppState } from 'react-native'
import { rowToRun, runToRow } from '../db/merge'
import { newsNow, useNews } from '../achievements/useAchievements'
import { getEpoch, getMeta, loadRuns, setMeta, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { useRunStore } from '../store/useRunStore'
import { unitsNow, useProfileStore } from '../store/useProfileStore'
import { useAuthStore } from '../store/useAuthStore'
import { BEST_KM, reaches } from './bests'
import { pickNew, type Candidate } from './dedupe'
import { indoor, mapWorkout, meters, needsType, parseIso, seconds, withStepKm, type Q, type Sample } from './mapWorkout'
import { isoDate } from '../utils/profile'
import { watchWorkouts } from './background'
import { canon, isLate, latePatch, waitsForWatch, type Late } from './late'
import { getPlan, getStepKm, hasPlanModule, hk } from './native'
import { applyPlan, historyFor } from './plan'
import { needsHealthPrompt } from './permissions'
import { readRoutes } from '../routes/readRoutes'
import { uploadRoutes } from '../routes/uploadRoutes'
import { scheduleRecap, show } from '../notify/native'
import { bestTitle, runMessage } from '../notify/notify'

const ANCHOR = 'healthkit_anchor'
const PLAN_BACKFILL = 'plan_backfill_6'  // RA-40: saved runs got plans + Watch step distances once (_4: goals kept beside open steps; _5: Fast / Steady / Easy levels + goal.kind; _6: planned unit kept on goals, RA-6)
const STRIDE_BACKFILL = 'stride_backfill_1'  // RA-43: saved runs got cadence + stride per split and the run's stride once
const STRIDE_TRIES_KEY = 'stride_backfill_tries', STRIDE_TRIES = 3
const MILE_BACKFILL = 'splits_mi_backfill_1'  // RA-6: saved runs got Apple's mile splits once
const MILE_TRIES_KEY = 'splits_mi_backfill_tries', MILE_TRIES = 3
const BESTS_BACKFILL = 'bests_backfill_1'  // RA-37: saved runs got their fastest stretches once
const BESTS_TRIES_KEY = 'bests_backfill_tries', BESTS_TRIES = 3
const INDOOR_BACKFILL = 'indoor_backfill_1'  // RA-77: saved indoor runs were marked once
const INDOOR_TRIES_KEY = 'indoor_backfill_tries', INDOOR_TRIES = 3
const LATE = 'late_runs'          // RA-59: runs to read again, Late[]
const LOADED = 'load_times'       // RA-59: when the last 20 runs ended and loaded (preview builds show it)
const DAY = 86_400_000
const SYNC_WAIT = 5000            // in the background iOS gives about 25 s for everything
const PROGRESS_EVERY = 20
const MIN_KM = 0.1, MIN_SEC = 60  // accidental starts

type Progress = (done: number, total: number) => void
const listeners = new Set<Progress>()
/** background: that pass is the short one. queried: it has asked Health, so a run added now would be missed → one more pass (again). */
type Flight = { epoch: number; promise: Promise<number>; background: boolean; queried: boolean; again: boolean }
let running: Flight | null = null
/** iOS woke us, nobody is looking. */
export const inBackground = () => AppState.currentState === 'background'

/** Syncs, then imports running workouts added to Health since last time. Returns how many were saved.
 *  Single-flight per login: a call while one runs gets the same promise (and its progress). */
export function importNewRuns(onProgress?: Progress): Promise<number> {
  if (onProgress) listeners.add(onProgress)
  // After a logout the old import stops at its next epoch check; this login gets its own.
  if (!running || running.epoch !== getEpoch()) {
    const mine: Flight = { epoch: getEpoch(), promise: Promise.resolve(0), background: false, queried: false, again: false }
    running = mine
    mine.promise = passes(mine).finally(() => { if (running === mine) running = null })
  } else if (running.queried || (running.background && !inBackground())) running.again = true
  const p = running.promise
  if (onProgress) p.finally(() => listeners.delete(onProgress))
  return p
}

async function passes(f: Flight): Promise<number> {
  let saved = 0
  do {
    Object.assign(f, { again: false, queried: false, background: inBackground() })
    saved += await run(f).catch(e => { console.warn('[healthkit] import failed', e); return 0 })
  } while (f.again && getEpoch() === f.epoch)
  return saved
}

/** Save the first day to use runs from (null = all). An earlier day reads Apple Health again for the runs skipped so far. */
export async function changeRunsFrom(userId: string, from: string | null): Promise<void> {
  const old = useProfileStore.getState().profile?.runs_from ?? ''
  useProfileStore.getState().save(userId, { runs_from: from })
  useRunStore.getState().load()
  if ((from ?? '') >= old) return
  const epoch = getEpoch()
  setMeta(BESTS_BACKFILL, ''); setMeta(BESTS_TRIES_KEY, '')  // runs hidden until now were left out of it
  setMeta(INDOOR_BACKFILL, ''); setMeta(INDOOR_TRIES_KEY, '')
  await importNewRuns()  // one may be running with the old date; it would save its anchor over the reset below
  if (getEpoch() !== epoch) return
  setMeta(ANCHOR, '')
  await importNewRuns()
}

async function run(f: Flight): Promise<number> {
  const stale = () => getEpoch() !== f.epoch  // logged out meanwhile: write nothing into the next user's data
  const m = await hk()
  const asked = !(await needsHealthPrompt())
  if (stale()) return 0
  if (asked) await watchWorkouts().catch(e => console.warn('[healthkit] no background loading', e))  // first, so the wake that started us joins this pass
  // Pull first, so runs already in the cloud (possibly stored under another app's copy) are known.
  await (f.background ? Promise.race([syncNow(), new Promise<void>(r => setTimeout(r, SYNC_WAIT))]) : syncNow())
  if (stale()) return 0
  if (!m) { useNews.getState().check(); return 0 }  // Expo Go: no Health, so no exact times to wait for
  if (!asked) return 0  // not asked yet: an anchor saved now would skip history
  // Supabase account creation time. useAuthStore imports this file (cycle): only read it here, at call time, never at module top level.
  const createdAt = useAuthStore.getState().session?.user.created_at ?? null

  const anchor = getMeta(ANCHOR) || undefined  // '' = read everything again (changeRunsFrom)
  if (f.background && (!anchor || !getMeta('synced'))) return 0  // the whole history waits for the app to be open
  f.queried = true
  const res = await m.queryWorkoutSamplesWithAnchor({
    filter: { workoutActivityType: m.WorkoutActivityType.running }, limit: 0, anchor,
  })
  if (stale()) return 0

  // HealthKit UUIDs are uppercase; Postgres returns uuids lowercase → compare and store lowercase.
  const from = useProfileStore.getState().profile?.runs_from ?? ''
  const workouts = res.workouts.filter(w => isoDate(w.startDate) >= from &&
    (w.totalDistance ? meters(w.totalDistance) / 1000 >= MIN_KM : true) && seconds(w.duration) >= MIN_SEC)
  const byUuid = new Map(workouts.map(w => [w.uuid.toLowerCase(), w]))
  const cands: Candidate[] = workouts.map(w => ({
    uuid: w.uuid.toLowerCase(), start: w.startDate.getTime(), end: w.endDate.getTime(),
    isWatch: w.sourceRevision.productType?.startsWith('Watch') ?? false,
  }))
  const saved = useRunStore.getState().runs.map(r => ({
    id: r.id.toLowerCase(),
    start: r.startedAt ? Date.parse(r.startedAt) : null,
    end: r.startedAt ? Date.parse(r.startedAt) + r.timeSec * 1000 : null,
  }))
  const todo = pickNew(cands, saved)  // oldest first: each run's effort history holds the runs before it
  if (f.background && waitsForWatch(todo, useRunStore.getState().runs.slice(0, 10).some(r => r.avgHr != null), Date.now())) return 0  // anchor not moved
  // effort levels: every saved run + each run imported below (a first import still judges a run by its own 8 weeks)
  const past = useRunStore.getState().runs.map(r => ({ startedAt: r.startedAt, segments: r.segments }))
  const again = lateRuns(), late: Late[] = [], loaded: LoadTime[] = []
  const progress = (done: number) => listeners.forEach(cb => cb(done, todo.length))

  for (let i = 0; i < todo.length; i++) {
    const w = byUuid.get(todo[i].uuid)!
    const mapped = await readWithPlan(m, w, past)
    if (stale()) return 0
    past.push({ startedAt: mapped.startedAt, segments: mapped.segments })
    writeChange('runs', 'insert', { ...runToRow({ ...mapped, needsType: needsType(mapped.startedAt, createdAt) }) })
    const end = w.endDate.getTime(), now = Date.now()
    if (isLate(end, now)) late.push({ id: mapped.id, end })
    if (anchor && now - end < DAY) loaded.push({ end, at: now, background: inBackground() })
    if ((i + 1) % PROGRESS_EVERY === 0) progress(i + 1)
  }
  progress(todo.length)

  // Save the anchor only once something has ever been imported: if access was refused, the query
  // returns nothing, and an anchor saved then would hide the whole history after access is turned on.
  if (anchor || res.workouts.length > 0) setMeta(ANCHOR, res.newAnchor)
  if (todo.length > 0) {
    useRunStore.getState().load()
    useProfileStore.getState().bumpAutoHrMax(useRunStore.getState().runs)
    if (late.length) setMeta(LATE, JSON.stringify([...again, ...late]))
    if (loaded.length) setMeta(LOADED, JSON.stringify([...loadTimes(), ...loaded].slice(-20)))
    if (anchor) await announce(todo.map(c => c.uuid))
    if (stale()) return 0
    const sent = syncNow()
    if (f.background) await sent
  }
  if (f.background) return todo.length  // the rest waits for the app to be open
  if (again.length) await readAgain(m, again, stale)
  if (stale()) return 0
  scheduleRecap()
  if (!getMeta(PLAN_BACKFILL)) backfillPlans(stale).catch(e => console.warn('[healthkit] plan backfill failed', e))
  if (!getMeta(STRIDE_BACKFILL)) backfillStride(stale).catch(e => console.warn('[healthkit] stride backfill failed', e))
  if (!getMeta(MILE_BACKFILL)) backfillMiles(stale).catch(e => console.warn('[healthkit] mile backfill failed', e))
  if (!getMeta(INDOOR_BACKFILL)) backfillIndoor(stale).catch(e => console.warn('[healthkit] indoor backfill failed', e))
  // then send them where someone may see them; new runs must be in the cloud first
  readRoutes(stale).catch(e => console.warn('[routes] failed', e)).then(() => syncNow()).then(() => uploadRoutes())
  // RA-37: look for new achievements only once every run has its exact times; split times would be "beaten" by the same run.
  const bests = getMeta(BESTS_BACKFILL) ? Promise.resolve() : backfillBests(stale)
  bests.then(() => { if (!stale() && getMeta(BESTS_BACKFILL)) useNews.getState().check() })
    .catch(e => console.warn('[healthkit] bests backfill / achievements failed', e))
  return todo.length
}

/** RA-59: a message per new run, only while nobody is looking at the app. */
async function announce(ids: string[]) {
  if (!inBackground()) return
  const exact = !!getMeta(BESTS_BACKFILL), items = exact ? newsNow() : []   // RA-37: no achievements before every run has its exact times
  if (exact) useNews.getState().check()   // the full-screen moment waits for the app to be opened
  const { targets } = useNews.getState(), notify = useProfileStore.getState().profile?.notify
  for (const r of useRunStore.getState().runs) {
    if (!ids.includes(r.id.toLowerCase()) || !r.startedAt || Date.now() - Date.parse(r.startedAt) > DAY) continue
    const message = runMessage(r, bestTitle(r.id, items, targets), notify, unitsNow().dist)
    if (message && inBackground()) await show(`run-${r.id}`, message, { kind: 'run' })
  }
}

type LoadTime = { end: number; at: number; background: boolean }
export const loadTimes = (): LoadTime[] => JSON.parse(getMeta(LOADED) || '[]')
const lateRuns = (): Late[] => JSON.parse(getMeta(LATE) || '[]')

/** RA-59: runs that loaded right after they ended get what the Watch sent since. Read at every opening until one read came an hour after the run. */
async function readAgain(m: HK, list: Late[], stale: () => boolean) {
  const started = Date.now(), all = loadRuns()
  const failed = new Set<string>()  // locked phone: next time
  let changed = false
  for (const { id } of list) {
    const row = all.find(r => r.id === id)
    if (!row) continue  // deleted
    try {
      const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [id.toUpperCase()] } })
      const patch = w ? latePatch(row, runToRow(await readWithPlan(m, w, all.map(rowToRun)))) : {}
      if (stale()) return
      if (Object.keys(patch).length === 0) continue
      writeChange('runs', 'update', { id, ...patch })
      changed = true
    } catch (e) { failed.add(id); console.warn('[healthkit] second read failed', e) }
    if (stale()) return
  }
  setMeta(LATE, JSON.stringify(lateRuns().filter(x => isLate(x.end, started) || (failed.has(x.id) && started - x.end < 7 * DAY))))
  if (!changed) return
  useRunStore.getState().load()
  useProfileStore.getState().bumpAutoHrMax(useRunStore.getState().runs)
  syncNow()
}

/** RA-40, once per login: Watch step distances and plans for runs saved before this feature. Only segments change (HealthKit-derived);
 *  type, notes, shoe, edits and the saved sub-type aren't written. Interrupted → runs again next start.
 *  The flag lives in sync_state, which clearAll() wipes on logout, so it is per login (the next login runs it again).
 *  Not awaited by run(); `backfilling` keeps a second one from starting. */
let backfilling = false
async function backfillPlans(stale: () => boolean) {
  // Expo Go / a build without getStepKm: nothing to read. Don't set the flag, so the new build still runs it.
  if (backfilling || !hasPlanModule()) return
  backfilling = true
  try {
    const all = loadRuns().map(rowToRun)
    // oldest first, so each run's effort history (the runs before it) already has its new levels
    const todo = all.filter(r => r.source === 'apple_health' && (r.segments?.length ?? 0) >= 2)
      .sort((a, b) => (a.startedAt ? parseIso(a.startedAt) : 0) - (b.startedAt ? parseIso(b.startedAt) : 0))
    let changed = 0, gotData = false, noUnit = false
    for (const r of todo) {
      const [plan, kms] = await Promise.all([getPlan(r.healthkitUuid), getStepKm(r.healthkitUuid)])
      if (stale()) return
      if (plan || kms) gotData = true
      if (plan && [plan.warmup, plan.cooldown, ...plan.blocks.flatMap(x => x.steps)].some(s => s && 'km' in s.goal && s.goal.unit == null)) noUnit = true
      const real = withStepKm(r.segments, kms)
      const segments = applyPlan(real, plan, historyFor(all, r.startedAt))
      if (canon(segments) !== canon(r.segments)) { writeChange('runs', 'update', { id: r.id, segments }); changed++ }
      r.segments = segments  // the later runs' history sees the new levels
    }
    // nothing came back (iOS 16, failed queries) → try again next start. RA-6 (_6): also while a distance goal comes back
    // without its `unit` (an older module build): the flag would be set with nothing learned and never run on the new build.
    // Time-only / open-only plans have no such goal, so they finish after one pass.
    if (todo.length === 0 || (gotData && !noUnit)) setMeta(PLAN_BACKFILL, '1')
    if (changed > 0) { useRunStore.getState().load(); syncNow() }
  } finally { backfilling = false }
}

/** RA-43, once per login: rebuild splits (now with cadence + stride) and the run's stride for runs saved before.
 *  Writes only splits + stride_m (HealthKit-derived); type, notes, shoe, edits, sub-type and segments aren't touched.
 *  Done once some run had stride samples, or after STRIDE_TRIES starts without any (no Watch, stride access denied,
 *  only pre-watchOS 9 runs) so it doesn't re-read every run on every start. Expo Go doesn't count as a try. */
let strideFilling = false
async function backfillStride(stale: () => boolean) {
  const m = await hk()
  if (strideFilling || !m || stale()) return  // stale: logged out meanwhile, loadRuns() would see the next login's table
  strideFilling = true
  try {
    const todo = loadRuns().map(rowToRun).filter(r => r.source === 'apple_health' && r.healthkitUuid)
    let changed = 0, gotStride = false
    for (const r of todo) {
      const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [r.healthkitUuid.toUpperCase()] } })
      if (stale()) return
      if (!w) continue  // deleted from Health
      const mapped = await readWorkout(m, w)
      if (stale()) return
      if (mapped.strideM != null) gotStride = true
      // Fewer splits now (distance access off, samples missing on this phone) → keep the saved ones
      const splits = mapped.splits.length >= r.splits.length ? mapped.splits : r.splits
      if (canon(splits) !== canon(r.splits) || mapped.strideM !== r.strideM || mapped.cadence !== r.cadence) {
        writeChange('runs', 'update', { id: r.id, splits, stride_m: mapped.strideM, cadence: mapped.cadence })
        changed++
      }
    }
    const tries = Number(getMeta(STRIDE_TRIES_KEY) ?? 0) + 1
    if (todo.length === 0 || gotStride || tries >= STRIDE_TRIES) setMeta(STRIDE_BACKFILL, '1')
    else setMeta(STRIDE_TRIES_KEY, String(tries))
    if (changed > 0) { useRunStore.getState().load(); syncNow() }
  } finally { strideFilling = false }
}

/** RA-6, once per login: Apple's mile splits for runs saved before. Writes only splits_mi (HealthKit-derived);
 *  type, notes, shoe, edits, sub-type, splits and segments aren't touched. Done once some run had a mile chain,
 *  or after MILE_TRIES starts without any (no Watch runs) so it doesn't re-read every run on every start. */
let milesFilling = false
async function backfillMiles(stale: () => boolean) {
  const m = await hk()
  if (milesFilling || !m || stale()) return
  milesFilling = true
  try {
    const todo = loadRuns().map(rowToRun).filter(r => r.source === 'apple_health' && r.healthkitUuid && !r.splitsMi)
    let changed = 0, got = false
    for (const r of todo) {
      const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [r.healthkitUuid.toUpperCase()] } })
      if (stale()) return
      if (!w) continue
      const mapped = await readWorkout(m, w)
      if (stale()) return
      if (!mapped.splitsMi) continue
      got = true
      writeChange('runs', 'update', { id: r.id, splits_mi: mapped.splitsMi })
      changed++
    }
    const tries = Number(getMeta(MILE_TRIES_KEY) ?? 0) + 1
    if (todo.length === 0 || got || tries >= MILE_TRIES) setMeta(MILE_BACKFILL, '1')
    else setMeta(MILE_TRIES_KEY, String(tries))
    if (changed > 0) { useRunStore.getState().load(); syncNow() }
  } finally { milesFilling = false }
}

/** RA-37, once per login: the fastest 5K … 50K stretch of runs saved before. Writes only bests (HealthKit-derived).
 *  Done once some run was measured, or after BESTS_TRIES starts without any. Runs under 5 km have nothing to measure. */
let bestsFilling = false
async function backfillBests(stale: () => boolean) {
  const m = await hk()
  if (bestsFilling || !m || stale()) return
  bestsFilling = true
  try {
    const todo = loadRuns().map(rowToRun)
      .filter(r => r.source === 'apple_health' && r.healthkitUuid && !r.bests && reaches(r.distanceKm, BEST_KM['5']))
    let changed = 0, got = false
    for (const r of todo) {
      const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [r.healthkitUuid.toUpperCase()] } })
      if (stale()) return
      if (!w) continue
      const { bests } = await readWorkout(m, w)
      if (stale()) return
      if (!bests) continue
      got = true
      writeChange('runs', 'update', { id: r.id, bests })
      changed++
    }
    const tries = Number(getMeta(BESTS_TRIES_KEY) ?? 0) + 1
    if (todo.length === 0 || got || tries >= BESTS_TRIES) setMeta(BESTS_BACKFILL, '1')
    else setMeta(BESTS_TRIES_KEY, String(tries))
    if (changed > 0) { useRunStore.getState().load(); syncNow() }
  } finally { bestsFilling = false }
}

/** RA-77, once per login: marks indoor runs saved before. One query for the workouts, no samples. Only indoor runs are written,
 *  so an outdoor history causes no sync traffic. Done once Health gave any workout back, or after INDOOR_TRIES starts without. */
let indoorFilling = false
async function backfillIndoor(stale: () => boolean) {
  const m = await hk()
  if (indoorFilling || !m || stale()) return
  indoorFilling = true
  try {
    const todo = loadRuns().map(rowToRun).filter(r => r.source === 'apple_health' && r.healthkitUuid && r.indoor == null)
    const found = todo.length === 0 ? [] : await m.queryWorkoutSamples({ limit: 0, filter: { uuids: todo.map(r => r.healthkitUuid.toUpperCase()) } })
    if (stale()) return
    const inside = new Set(found.filter(w => indoor(w.metadata?.HKIndoorWorkout)).map(w => w.uuid.toLowerCase()))
    const mark = todo.filter(r => inside.has(r.healthkitUuid.toLowerCase()))
    for (const r of mark) writeChange('runs', 'update', { id: r.id, indoor: true })
    const tries = Number(getMeta(INDOOR_TRIES_KEY) ?? 0) + 1
    if (todo.length === 0 || found.length > 0 || tries >= INDOOR_TRIES) setMeta(INDOOR_BACKFILL, '1')
    else setMeta(INDOOR_TRIES_KEY, String(tries))
    if (mark.length > 0) { useRunStore.getState().load(); syncNow() }
  } finally { indoorFilling = false }
}

// Metadata is an untyped map on the native side: accept only a real { unit, quantity } (else no value, not NaN).
const quantity = (v: unknown): Q | undefined =>
  typeof v === 'object' && v !== null && typeof (v as Q).quantity === 'number' && typeof (v as Q).unit === 'string'
    ? (v as Q) : undefined

type HK = NonNullable<Awaited<ReturnType<typeof hk>>>
type Workout = Awaited<ReturnType<HK['queryWorkoutSamples']>>[number]

/** RA-40: readWorkout() + the Watch's own step distances, then real step names / goals from its plan (each unchanged when missing). */
async function readWithPlan(m: HK, w: Workout, past: Parameters<typeof historyFor>[0]) {
  const mapped = await readWorkout(m, w)
  const [plan, kms] = (w.activities?.length ?? 0) >= 2 ? await Promise.all([getPlan(w.uuid), getStepKm(w.uuid)]) : [null, null]
  return { ...mapped, segments: applyPlan(withStepKm(mapped.segments, kms), plan, historyFor(past, mapped.startedAt)) }
}

/** One workout + its samples → Run (import and the RA-43 / RA-6 backfills). */
async function readWorkout(m: HK, w: Workout) {
  const range = { filter: { date: { startDate: w.startDate, endDate: w.endDate } }, limit: 0, ascending: true }
  const src = w.sourceRevision.source.bundleIdentifier
  const [hr, dist, steps, stride, hrStat] = await Promise.all([
    m.queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', { ...range, unit: 'count/min' }),
    m.queryQuantitySamples('HKQuantityTypeIdentifierDistanceWalkingRunning', { ...range, unit: 'm' }),
    m.queryQuantitySamples('HKQuantityTypeIdentifierStepCount', { ...range, unit: 'count' }),
    m.queryQuantitySamples('HKQuantityTypeIdentifierRunningStrideLength', { ...range, unit: 'm' }).catch(() => []),
    // Apple's own HR summary for the workout (what Fitness shows); undefined for apps that don't record it
    w.getStatistic('HKQuantityTypeIdentifierHeartRate', 'count/min').catch(() => undefined),
  ])
  // iPhone and Watch both log distance/steps for the same run → keep only the workout's own source.
  // ponytail: a third-party workout whose app wrote no samples gets no splits/cadence; RA-12 may refine.
  const own = <T extends { sourceRevision: { source: { bundleIdentifier: string } } }>(ss: readonly T[]) =>
    ss.filter(s => s.sourceRevision.source.bundleIdentifier === src)
  return mapWorkout(
    {
      uuid: w.uuid, start: w.startDate, end: w.endDate, duration: w.duration, totalDistance: w.totalDistance,
      totalEnergyBurned: w.totalEnergyBurned,
      events: (w.events ?? []).map(e => ({ type: e.type, start: e.startDate, end: e.endDate })),
      activities: (w.activities ?? []).map(a => ({ start: a.startDate, end: a.endDate, durationSec: a.duration })),
      hrSummary: hrStat?.averageQuantity && hrStat.minimumQuantity && hrStat.maximumQuantity
        ? { avg: hrStat.averageQuantity.quantity, min: hrStat.minimumQuantity.quantity, max: hrStat.maximumQuantity.quantity }
        : undefined,
      metadata: {
        HKTimeZone: typeof w.metadata?.HKTimeZone === 'string' ? w.metadata.HKTimeZone : undefined,
        HKElevationAscended: quantity(w.metadata?.HKElevationAscended),
        HKWeatherTemperature: quantity(w.metadata?.HKWeatherTemperature),
        HKWeatherHumidity: quantity(w.metadata?.HKWeatherHumidity),
        HKIndoorWorkout: w.metadata?.HKIndoorWorkout,
      },
    },
    toSamples(hr), toSamples(own(dist)), toSamples(own(steps)), toSamples(own(stride)),
  )
}

const toSamples = (ss: readonly { startDate: Date; endDate: Date; quantity: number }[]): Sample[] =>
  ss.map(s => ({ start: s.startDate, end: s.endDate, value: s.quantity }))
