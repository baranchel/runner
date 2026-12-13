# RA-43 Cadence + Stride Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Never run git commands** (project rule): "Commit point" steps only list the files for Bar.

**Goal:** Show average cadence + stride length on the run screen and per split, with stride from Apple's `RunningStrideLength` samples, and backfill saved runs once.

**Architecture:** Pure maths in `src/healthkit/mapWorkout.ts` (per-split window → cadence from step samples, duration-weighted stride mean). Split values live in the `splits` JSON; the run's stride gets a new `stride_m` column (cloud + SQLite v11). The import reads stride samples; a one-time backfill (flag `stride_backfill_1`) rebuilds `splits` + `stride_m` for saved runs. Screens only read.

**Tech Stack:** Expo / React Native, TypeScript, `@kingstinct/react-native-healthkit` v16, expo-sqlite, Supabase.

Spec: `docs/superpowers/specs/2026-12-13-cadence-stride-design.md`.

---

## File map

| File | Change |
|---|---|
| `src/types/index.ts` | `Split.cadence?`, `Split.strideM?`, `Run.strideM` |
| `src/db/merge.ts` | `stride_m` ↔ `strideM` |
| `src/db/queries.ts` | `stride_m` in the runs column list |
| `src/db/schema.ts` | SQLite v11: `stride_m REAL` |
| `supabase/schema.sql`, `supabase/migrations/2026-12-13-stride.sql` | cloud column |
| 7 `*.check.ts` fixtures | `strideM: null` |
| `src/db/sync.check.ts` | stride round-trip case |
| `src/healthkit/mapWorkout.ts` | `sumIn`, `strideIn`, `form`; splits + `strideM` |
| `src/healthkit/import.check.ts` | new cases |
| `src/healthkit/permissions.ts` | stride read type |
| `src/healthkit/importRuns.ts` | `readWorkout()` shared by import + backfill; `backfillStride()` |
| `app/run/[id].tsx` | two stat cards |
| `app/run/[id]/splits.tsx` | two columns |
| `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md` | docs |

---

### Task 1: Types + storage (`strideM`, `stride_m`)

**Files:**
- Modify: `src/types/index.ts:20-24` (Split), `src/types/index.ts:49` (Run, after `cadence`)
- Modify: `src/db/merge.ts`, `src/db/queries.ts:14-15`, `src/db/schema.ts`
- Modify: `supabase/schema.sql:67`; Create: `supabase/migrations/2026-12-13-stride.sql`
- Modify fixtures: `src/autotype/suggest.check.ts`, `src/facts/facts.check.ts`, `src/runinsights/runinsights.check.ts`, `src/subtypes/subtypes.check.ts`, `src/search/search.check.ts`, `src/utils/compare.check.ts`, `src/db/sync.check.ts`
- Test: `src/db/sync.check.ts`

- [ ] **Step 1: Failing round-trip case.** In `src/db/sync.check.ts`, right after the line `eq(rowToRun(runToRow(raw)).subType, null, 'missing sub_type → null')`, add:

```ts
// RA-43: the run's stride round-trips; an old row without the column reads as null
eq(rowToRun(runToRow({ ...raw, strideM: 1.12 })).strideM, 1.12, 'stride_m → strideM')
eq(rowToRun({ ...runToRow(raw), stride_m: undefined as unknown as null }).strideM, null, 'missing stride_m → null')
```

- [ ] **Step 2: Run it, expect failure.** `node src/db/sync.check.ts` → throws `stride_m → strideM: expected 1.12, got undefined`.

- [ ] **Step 3: Types.** In `src/types/index.ts`, `Split` becomes:

```ts
export interface Split {
  km: number       // 1, 2, … or partial endpoint e.g. 5.5
  timeSec: number  // time for that km (or partial km)
  avgHr: number | null
  cadence?: number | null  // RA-43: steps/min in this split; absent on splits saved before RA-43 (backfill fills them)
  strideM?: number | null  // RA-43: Apple's stride length (m), duration-weighted; null = not measured
}
```

and in `Run`, after `cadence: number | null`:

```ts
  strideM: number | null        // RA-43: Apple's stride length (m) for the run; null = not measured (pre-watchOS 9, no Watch)
```

- [ ] **Step 4: merge.ts.** In `RunRow` after `cadence: number | null` add `stride_m: number | null`. In `rowToRun` change `cadence: r.cadence,` to `cadence: r.cadence, strideM: r.stride_m ?? null,`. In `runToRow` change `cadence: r.cadence,` to `cadence: r.cadence, stride_m: r.strideM,`.

- [ ] **Step 5: queries.ts.** In `COLS.runs` change `'cadence',` to `'cadence', 'stride_m',`.

- [ ] **Step 6: SQLite v11.** In `src/db/schema.ts`:
  - `const VERSION = 10` → `const VERSION = 11`
  - in the fresh `CREATE TABLE IF NOT EXISTS runs`, `elev_gain INTEGER, cadence INTEGER,` → `elev_gain INTEGER, cadence INTEGER, stride_m REAL,`
  - after the RA-42 `sub_type` line add:

```ts
// RA-43: the run's stride length (m).
if (!hasColumn('runs', 'stride_m')) db.execSync('ALTER TABLE runs ADD COLUMN stride_m REAL;')
```

  - last line `if (v < 10) db.execSync(…)` → `if (v < 11) db.execSync(\`PRAGMA user_version = ${VERSION};\`)`

- [ ] **Step 7: Cloud.** `supabase/schema.sql`: after `  cadence        double precision,` add `  stride_m       double precision,`. Create `supabase/migrations/2026-12-13-stride.sql`:

```sql
-- RA-43: the run's stride length (m) from Apple's RunningStrideLength samples. Run once in the SQL Editor
-- BEFORE opening the app version that sends stride_m.
alter table public.runs add column if not exists stride_m double precision;
```

- [ ] **Step 8: Fixtures.** Each listed check file has exactly one `cadence: <value>,` in its base Run fixture. Add `strideM: null` after it (Git Bash, GNU sed, first match only):

```bash
for f in src/autotype/suggest.check.ts src/facts/facts.check.ts src/runinsights/runinsights.check.ts src/subtypes/subtypes.check.ts src/search/search.check.ts src/utils/compare.check.ts src/db/sync.check.ts; do
  sed -i '0,/cadence: [0-9a-z]*,/s//& strideM: null,/' "$f"
done
grep -n "strideM: null" src/*/*.check.ts
```

Expected: 7 lines.

- [ ] **Step 9: Verify.** `node src/db/sync.check.ts` → `sync.check: all passed`. `npx tsc --noEmit` → only errors in `src/healthkit/mapWorkout.ts` (missing `strideM` in the returned Run; fixed in Task 2). Any other error = a missed fixture.

- [ ] **Commit point (Bar):** `src/types/index.ts src/db/merge.ts src/db/queries.ts src/db/schema.ts supabase/schema.sql supabase/migrations/2026-12-13-stride.sql` + the 7 check files — "Runs: stride_m column, split cadence + stride fields (RA-43)".

---

### Task 2: Per-split cadence + stride in `mapWorkout` (pure)

**Files:**
- Modify: `src/healthkit/mapWorkout.ts` (`appleSplits` ~L123, `sampleSplits` ~L143, `distIn` ~L166, `stepSegments` callers of `distIn`, `mapWorkout` ~L227)
- Test: `src/healthkit/import.check.ts`

- [ ] **Step 1: Failing tests.** In `src/healthkit/import.check.ts`:

Replace the `splits incl. partial` assertion with:

```ts
eq(run.splits, [
  { km: 1, timeSec: 300, avgHr: 140, cadence: 170, strideM: null },
  { km: 2, timeSec: 300, avgHr: 160, cadence: 170, strideM: null },
  { km: 2.5, timeSec: 150, avgHr: 160, cadence: 170, strideM: null },
], 'splits incl. partial, cadence from the one step sample split by overlap')
eq(run.strideM, null, 'no stride samples → null')
```

Before `console.log('import.check OK')` add:

```ts
// RA-43: stride = Apple's samples, weighted by duration; 1.0 m for the first 300 s, 1.2 m after
const stride: Sample[] = [{ start: at(0), end: at(300), value: 1.0 }, { start: at(300), end: at(750), value: 1.2 }]
const strode = mapWorkout(w, hr, dist, steps, stride)
eq(strode.strideM, 1.12, 'run stride: (300 × 1.0 + 450 × 1.2) / 750')
eq(strode.splits.map(s => s.strideM), [1, 1.2, 1.2], 'sample splits: stride per km')
const appleSeg = (a: number, b: number) => ({ type: 7, start: at(a), end: at(b) })
const ap = mapWorkout({ ...w, events: [appleSeg(0, 300), appleSeg(300, 600), appleSeg(600, 750)] }, [], dist, steps, stride)
eq(ap.splits.map(s => [s.km, s.cadence, s.strideM]), [[1, 170, 1], [2, 170, 1.2], [2.5, 170, 1.2]], 'Apple splits: cadence + stride per km')
eq(mapWorkout(w, [], dist, steps, [{ start: at(10), end: at(10), value: 1.5 }]).strideM, 1.5, 'zero-length stride sample still counts')
eq(mapWorkout(w, [], dist, []).splits.map(s => s.cadence), [null, null, null], 'no steps → split cadence null')
```

- [ ] **Step 2: Run, expect failure.** `node src/healthkit/import.check.ts` → `splits incl. partial…: expected [{"km":1,…,"cadence":170,"strideM":null}…], got [{"km":1,"timeSec":300,"avgHr":140}…]`.

- [ ] **Step 3: Implement.** In `src/healthkit/mapWorkout.ts`:

Rename `distIn` → `sumIn` (definition and every call in `stepSegments`), doc comment `/** Sum of sample values inside [from, to); a sample crossing an edge counts by its overlap. */`. Move it (unchanged body) above `appleSplits` so the split builders can use it, and add below it:

```ts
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

/** RA-43: one split's cadence (steps ÷ its active minutes, like the run's) and stride. */
function form(steps: Sample[], stride: Sample[], from: number, to: number, timeSec: number) {
  const n = sumIn(steps, from, to)
  return { cadence: n > 0 && timeSec > 0 ? Math.round(n / (timeSec / 60)) : null, strideM: strideIn(stride, from, to) }
}
```

`appleSplits` signature → `function appleSplits(w: WorkoutInput, distanceKm: number, hr: Sample[], steps: Sample[], stride: Sample[]): Split[] | null` and its return becomes:

```ts
    return chain.map((e, i) => {
      const from = ms(e.start), to = ms(e.end)
      const timeSec = Math.round((to - from - pausedIn(p, from, to)) / 1000)
      return {
        km: i < chain.length - 1 ? i + 1 : round2(distanceKm),
        timeSec, avgHr: meanHr(hr, from, to), ...form(steps, stride, from, to, timeSec),
      }
    })
```

`sampleSplits` signature → `function sampleSplits(dist: Sample[], hr: Sample[], steps: Sample[], stride: Sample[]): Split[]`; the in-loop push becomes:

```ts
      const timeSec = Math.round(tActive - lastActive)
      out.push({ km: nextKm, timeSec, avgHr: meanHr(hr, lastWall, wall), ...form(steps, stride, lastWall, wall, timeSec) })
```

and the partial push:

```ts
    const end = ms(dist[dist.length - 1].end) + 1
    const timeSec = Math.round(active - lastActive)
    out.push({ km: round2(cum / 1000), timeSec, avgHr: meanHr(hr, lastWall, end), ...form(steps, stride, lastWall, end, timeSec) })
```

`mapWorkout`: doc → `/** hr in bpm, dist in meters, steps in count, stride in m; all sorted by start, all from this workout's time range. */`, signature → `export function mapWorkout(w: WorkoutInput, hr: Sample[], dist: Sample[], steps: Sample[], stride: Sample[] = []): Run`; after the `cadence:` line add `    strideM: strideIn(stride, ms(w.start), ms(w.end) + 1),`; splits line → `    splits: appleSplits(w, distanceKm, hr, steps, stride) ?? sampleSplits(dist, hr, steps, stride),`.

- [ ] **Step 4: Verify.** `node src/healthkit/import.check.ts` → `import.check OK`. `npx tsc --noEmit` → clean. Also run every other self-check listed in `CLAUDE.md` (they use Run fixtures): `node src/db/sync.check.ts`, `node src/facts/facts.check.ts`, `node src/runinsights/runinsights.check.ts`, `node src/autotype/suggest.check.ts`, `node src/subtypes/subtypes.check.ts`, `node src/search/search.check.ts` → all pass.

- [ ] **Commit point (Bar):** `src/healthkit/mapWorkout.ts src/healthkit/import.check.ts` — "Import: cadence and stride per split, run stride from Apple samples (pure, RA-43)".

---

### Task 3: Read stride on import + permission

**Files:**
- Modify: `src/healthkit/permissions.ts` (`BASE`)
- Modify: `src/healthkit/importRuns.ts` (per-workout block ~L78-109)

- [ ] **Step 1: Permission.** In `BASE` after `'HKQuantityTypeIdentifierStepCount',` add `'HKQuantityTypeIdentifierRunningStrideLength',  // RA-43`.

- [ ] **Step 2: Extract `readWorkout`.** In `importRuns.ts`, add near the bottom (next to `toSamples`):

```ts
type HK = NonNullable<Awaited<ReturnType<typeof hk>>>
type Workout = Awaited<ReturnType<HK['queryWorkoutSamples']>>[number]

/** One workout + its samples → Run (import and the RA-43 stride backfill). */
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
    { /* the same WorkoutInput object literal as today: uuid … metadata, moved here unchanged */ },
    toSamples(hr), toSamples(own(dist)), toSamples(own(steps)), toSamples(own(stride)),
  )
}
```

The `{ … }` is the existing WorkoutInput literal from the loop (`uuid: w.uuid, start: w.startDate, …, metadata: { … }`), cut and pasted verbatim — do not retype it.

In the loop, replace everything from `const range = …` through the `mapWorkout(…)` call with:

```ts
    const mapped = await readWorkout(m, w)
    if (stale()) return 0
```

Both `queryWorkoutSamples` and `queryWorkoutSamplesWithAnchor` return `WorkoutProxy` in v16, so the anchored workouts fit `Workout`. If tsc disagrees, define `type Workout = Awaited<ReturnType<HK['queryWorkoutSamplesWithAnchor']>>['workouts'][number]` instead (Task 4 uses the same alias).

- [ ] **Step 3: Verify.** `npx tsc --noEmit` clean. `node src/db/sync.check.ts` passes (its tripwire still finds `writeChange('runs', 'insert'`). `node src/healthkit/import.check.ts` passes.

- [ ] **Commit point (Bar):** `src/healthkit/permissions.ts src/healthkit/importRuns.ts` — "Import: read Apple stride samples, ask for the permission (RA-43)".

---

### Task 4: One-time stride backfill

**Files:**
- Modify: `src/healthkit/importRuns.ts` (constants at top, end of `run()`, new function after `backfillPlans`)

- [ ] **Step 1: Flag.** Under `PLAN_BACKFILL` add:

```ts
const STRIDE_BACKFILL = 'stride_backfill_1'  // RA-43: saved runs got cadence + stride per split and the run's stride once
```

- [ ] **Step 2: Start it.** After the `if (!getMeta(PLAN_BACKFILL)) …` line in `run()` add:

```ts
  if (!getMeta(STRIDE_BACKFILL)) backfillStride(stale).catch(e => console.warn('[healthkit] stride backfill failed', e))
```

- [ ] **Step 3: Function.** After `backfillPlans`, add:

```ts
/** RA-43, once per login: rebuild splits (now with cadence + stride) and the run's stride for runs saved before.
 *  Writes only splits + stride_m (HealthKit-derived); type, notes, shoe, edits, sub-type and segments aren't touched.
 *  Done only once some run had stride samples: Expo Go, or stride access not granted yet → runs again next start.
 *  ponytail: if stride access is denied it re-reads every run on each start; add a tries cap if that shows as slow. */
let strideFilling = false
async function backfillStride(stale: () => boolean) {
  const m = await hk()
  if (strideFilling || !m) return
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
      if (canon(mapped.splits) !== canon(r.splits) || mapped.strideM !== r.strideM) {
        writeChange('runs', 'update', { id: r.id, splits: mapped.splits, stride_m: mapped.strideM })
        changed++
      }
    }
    if (todo.length === 0 || gotStride) setMeta(STRIDE_BACKFILL, '1')
    if (changed > 0) { useRunStore.getState().load(); syncNow() }
  } finally { strideFilling = false }
}
```

Note: splits are rebuilt with today's split code, so a run imported under older split rules also gets today's splits (HealthKit-derived, never user data).

- [ ] **Step 4: Verify.** `npx tsc --noEmit` clean; `node src/db/sync.check.ts` passes.

- [ ] **Commit point (Bar):** `src/healthkit/importRuns.ts` — "Import: one-time backfill of cadence + stride for saved runs (RA-43)".

---

### Task 5: Screens

**Files:**
- Modify: `app/run/[id].tsx` (`StatGrid` ~L120-151)
- Modify: `app/run/[id]/splits.tsx` (`COL` L14, header L68-71, rows L75-78, total L82-85)

- [ ] **Step 1: Stat cards.** In `StatGrid`, after the closing `]` of the `cards` array (before `return`), add:

```ts
  // RA-43: left out when the run has no value (not "—")
  if (run.cadence != null) cards.push({ icon: ICONS.pace, label: 'CADENCE', value: `${Math.round(run.cadence)}`, sub: 'spm' })
  if (run.strideM != null) cards.push({ icon: ICONS.distance, label: 'STRIDE', value: run.strideM.toFixed(2), sub: 'm' })
```

(Existing icons reused; no new image assets — Bar can supply `cadence.png` / `stride.png` later.)

- [ ] **Step 2: Split columns.** In `splits.tsx`:
  - `const COL = { dist: 100, time: 84, pace: 108, hr: 112 }` → `const COL = { dist: 100, time: 84, pace: 108, hr: 112, cad: 84, stride: 84 }`
  - header, after `Heart Rate`: 

```tsx
                <Text style={[s.hdr, { width: COL.cad }]}>Cadence</Text>
                <Text style={[s.hdr, { width: COL.stride }]}>Stride</Text>
```

  - row, after the HR cell:

```tsx
                  <Text style={[s.val, { width: COL.cad, color: colors.textPrimary }]}>{split.cadence != null ? `${split.cadence} spm` : '—'}</Text>
                  <Text style={[s.val, { width: COL.stride, color: colors.textPrimary }]}>{split.strideM != null ? `${split.strideM.toFixed(2)} m` : '—'}</Text>
```

  - total row, after the HR cell:

```tsx
                <Text style={[s.val, s.totalVal, { width: COL.cad, color: colors.textPrimary }]}>{run.cadence != null ? `${Math.round(run.cadence)} spm` : '—'}</Text>
                <Text style={[s.val, s.totalVal, { width: COL.stride, color: colors.textPrimary }]}>{run.strideM != null ? `${run.strideM.toFixed(2)} m` : '—'}</Text>
```

The table already sits in a horizontal `ScrollView`, so the wider table scrolls.

- [ ] **Step 3: Verify.** `npx tsc --noEmit` clean.

- [ ] **Commit point (Bar):** `app/run/[id].tsx app/run/[id]/splits.tsx` — "Run screen: cadence + stride cards, Splits columns (RA-43)".

---

### Task 6: Docs, Jira draft, device test

**Files:** `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`

- [ ] **Step 1: architecture.md.** Add a short "Cadence + stride (RA-43)" section: stride from `RunningStrideLength` (Watch S6+/SE2+, watchOS 9+), duration-weighted per split window and per run; cadence per split = steps in window ÷ split minutes; `runs.stride_m` + split fields in JSON; backfill `stride_backfill_1`; SQLite v11.
- [ ] **Step 2: CLAUDE.md.** Stack list: one bullet "Cadence + stride (RA-43)" pointing at `mapWorkout.ts` (`form`, `strideIn`), self-check `node src/healthkit/import.check.ts`, backfill flag.
- [ ] **Step 3: HANDOFF.md.** "Current task: RA-43" section: decisions, state, what Bar must do.
- [ ] **Step 4: Jira draft.** Draft the RA-43 description update (stride from Apple samples, per split on Splits screen, backfill, cards hidden without data) and show Bar; post only after his OK.
- [ ] **Step 5: Device test (Bar).** First run `supabase/migrations/2026-12-13-stride.sql`. Then `npx expo start --dev-client`:
  1. iOS asks for Health access again (stride) → allow. If no prompt and stride never shows, the dev build needs rebuilding: `eas build --profile development --platform ios`.
  2. A recent Watch run: CADENCE + STRIDE cards; Splits screen has both columns filled, Total row matches the cards. Compare with Fitness (stride and cadence in the workout's details).
  3. An old run (before watchOS 9 / Series 6): CADENCE card, no STRIDE card, Stride column "—".
  4. After the first start, past runs have per-split values (backfill); a run with manual edits keeps them; type / notes / shoe unchanged.
  5. Pull to refresh on a second start: nothing re-imports (backfill flag set).
