# RA-37 Achievements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Project rules:** check `.git/HEAD` = `refs/heads/feature/achievements` before writing code. Commits happen only in Task 8, after Bar has seen each commit's files and message. No `Co-Authored-By` or other AI attribution. Push only when Bar says so.

**Goal:** 28 badges computed from the saved runs, each with a gold / silver / bronze podium, plus a full-screen moment when a run earns something new.

**Architecture:** `src/healthkit/bests.ts` (pure) measures each run's fastest 5K … 50K stretch at import, stored in `runs.bests`. `src/achievements/` (pure) turns all runs into badges, podiums and "what is new" compared with `profiles.badges_seen`. One shared hook feeds the screens. The import triggers the check, and the tab layout opens the moment.

**Tech Stack:** TypeScript, Expo / React Native, expo-router, Zustand, expo-sqlite, Supabase. Self-checks run with plain `node` (v24; imports use `.ts` extensions).

**Spec:** `docs/superpowers/specs/2026-12-15-achievements-design.md`

**Already dry-run:** all code below was built in a scratch copy of the repo: `npx tsc --noEmit` was clean and the self-checks passed. `fastest()` was also compared with a brute-force search on 300 random lines. Nothing has run on a phone yet.

**Reading the diffs:** `-` lines are today's code, `+` lines replace them. Line numbers are from commit `6a37e8a`.

## Details the spec left open

- The moment is checked only after `bests_backfill_1` is done and every table has been pulled once this login (new meta flag `synced`). If Health access was never asked, there is no check.
- The Filters sheet is the only modal that can cover the tabs; it sets `hold`, and the moment waits 600 ms after it closes (iOS drops a modal opened while another is closing).
- Buttons on the moment **replace** it. expo-router draws a normal page opened above a full-screen modal behind that modal.
- Two achievements and the user taps **See the podium** on the first: the second is shown when the user is back on the tabs.
- The badge page of a lifetime total has no podium, so its button reads "See the badge".
- Runs under 5 km write nothing in the backfill (no badge distance inside).
- The spec's `forRun(id)` is `byRun[id]`, and texts live in their own file, `words.ts`.

## Files

| File | Job |
|---|---|
| `src/healthkit/bests.ts` (new) | Badge distances, `fastest()`, `throughMarks()`, `bestsOf()` |
| `src/achievements/badges.ts` (new) | The 28 badges, `achievements()` → standings, podiums, `byRun` |
| `src/achievements/news.ts` (new) | New since `badges_seen` → the moment |
| `src/achievements/words.ts` (new) | Every text under a badge, on a podium, on a run |
| `src/achievements/achievements.check.ts` (new) | Self-check for the three files above |
| `src/achievements/useAchievements.ts` (new) | `useAchievements()` (one shared result), `useNews` (waiting moment) |
| `src/components/Badge.tsx` (new) | Tinted icon + number |
| `app/achievements/index.tsx`, `[key].tsx`, `runs.tsx`, `new.tsx` (new) | Page, badge, period runs, moment |
| `supabase/migrations/2026-12-15-achievements.sql` (new) | `runs.bests`, `profiles.badges_seen` |
| `src/types/index.ts`, `src/healthkit/mapWorkout.ts`, `src/healthkit/importRuns.ts`, `src/db/*`, `src/utils/profile.ts`, `src/utils/tokens.ts`, `src/store/useAuthStore.ts`, `supabase/schema.sql` | Columns, import, backfill, colours, logout |
| `src/components/RunCard.tsx`, `app/run/[id].tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/more.tsx`, `app/(tabs)/runs.tsx`, `app/_layout.tsx` | Card slot, run section, moment trigger, More row, hold, routes |

---

### Task 1: Fastest stretches of a run

**Files:** Create `src/healthkit/bests.ts`. Modify `src/types/index.ts`, `src/healthkit/mapWorkout.ts`. Test `src/healthkit/import.check.ts`.

- [ ] **Step 1: Add the failing checks**

`src/healthkit/import.check.ts`:

```diff
@@ -1,3 +1,4 @@
 // Run: node src/healthkit/import.check.ts
+import { bestsOf, fastest, throughMarks, type Pt } from './bests.ts'
 import { mapWorkout, needsType, withStepKm, type Sample, type WorkoutInput } from './mapWorkout.ts'
 import { pickNew } from './dedupe.ts'
@@ -208,3 +209,30 @@ for (const [name, events] of [['km first', [...km18, ...mi18]], ['mile first', [
 }
 
+// RA-37: fastest stretch of each badge distance
+{
+  // 6 km: 0.5 km at 6:00/km, 5 km at 5:00/km, 0.5 km at 6:00/km → the best 5 km is 0.5 → 5.5
+  const line: Pt[] = [[0, 0], [0.5, 180], [5.5, 1680], [6, 1860]]
+  eq(fastest(line, 5), 1500, 'best 5 km starts mid-kilometre')
+  eq(fastest(line, 6), 1860, 'the whole line')
+  eq(fastest(line, 6.1), null, 'line too short')
+  eq(fastest([[0, 0], [1, 300], [1, 400], [2, 700]], 1), 300, 'standing at the edge of a stretch is not counted')
+  eq(fastest([[0, 0], [1, 300], [1, 400], [2, 700]], 2), 700, 'standing inside a stretch is counted')
+  // blurred samples: even 500 s over 2 km, but Apple says 200 s + 300 s
+  eq(fastest(throughMarks([[0, 0], [1, 250], [2, 500]], [[1, 200], [2, 500]]), 1), 200, 'line follows Apple\'s km marks')
+  eq(bestsOf([[0, 0], [4.998, 1500]], 5, 1500), { '5': 1500 }, '5.00 km run, line 2 m short → whole run')
+  eq(bestsOf([[0, 0], [4.99, 1500]], 4.99, 1500), {}, '4.99 km is no 5K')
+
+  // from a workout
+  const smp = (a: number, b: number, value: number): Sample => ({ start: at(a), end: at(b), value })
+  const wo = (sec: number, m: number, events: WorkoutInput['events'] = []): WorkoutInput => ({
+    uuid: 'A', start: at(0), end: at(sec), duration: { unit: 's', quantity: sec }, totalDistance: { unit: 'm', quantity: m }, events, metadata: {},
+  })
+  eq(mapWorkout(wo(1860, 6000), [], [smp(0, 180, 500), smp(180, 1680, 5000), smp(1680, 1860, 500)], []).bests, { '5': 1500 }, 'bests from samples')
+  eq(mapWorkout(wo(1860, 6000), [], [], []).bests, null, 'no samples → not measured')
+  eq(mapWorkout(wo(900, 3000), [], [smp(0, 900, 3000)], []).bests, {}, 'measured, no badge distance inside')
+  // 100 s pause after 3 km: active time only (duration is already pause-free)
+  const pausedRun = { ...wo(1600, 5000, [{ type: 1, start: at(900), end: at(900) }, { type: 2, start: at(1000), end: at(1000) }]), duration: { unit: 's', quantity: 1500 } }
+  eq(mapWorkout(pausedRun, [], [smp(0, 900, 3000), smp(1000, 1600, 2000)], []).bests, { '5': 1500 }, 'pause left out')
+}
+
 console.log('import.check OK')
```

- [ ] **Step 2: Run it**

Run: `node src/healthkit/import.check.ts`
Expected: FAIL, `Cannot find module … bests.ts`

- [ ] **Step 3: Write the maths**

`src/healthkit/bests.ts` (new file):

```ts
// RA-37: the fastest stretch of each badge distance anywhere in a run. Pure — checked in src/achievements/achievements.check.ts.
// Spec: docs/superpowers/specs/2026-12-15-achievements-design.md → Data.

/** Badge distances (km) by key. The key is what `runs.bests` stores. */
export const BEST_KM = { '5': 5, '10': 10, '15': 15, '21': 21.0975, '42': 42.195, '50': 50 } as const
export type BestKey = keyof typeof BEST_KM
export const BEST_KEYS = ['5', '10', '15', '21', '42', '50'] as const satisfies readonly BestKey[]
export type Bests = Partial<Record<BestKey, number>>   // seconds

/** A point of the distance-over-time line: km and active seconds since the start, both never decreasing. */
export type Pt = readonly [km: number, sec: number]

const round2 = (n: number) => Math.round(n * 100) / 100
/** The run is long enough for D, at the two decimals we store. */
export const reaches = (distanceKm: number, d: number) => distanceKm >= round2(d) - 1e-9

/** Seconds at a distance. Standing still gives several times for one km: 'first' = on arrival, 'last' = when leaving. */
function secAt(p: readonly Pt[], km: number, side: 'first' | 'last'): number {
  let lo = 0, hi = p.length               // first index with p.km >= km ('first') or > km ('last')
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (side === 'first' ? p[m][0] >= km : p[m][0] > km) hi = m; else lo = m + 1
  }
  const i = side === 'first' ? lo : lo - 1
  if (p[i] && p[i][0] === km) return p[i][1]
  const a = p[lo - 1], b = p[lo]
  return a[1] + ((b[1] - a[1]) * (km - a[0])) / (b[0] - a[0])
}

/** Fastest `d` km in a row. On a line of straight pieces the best stretch starts or ends on a point, so only those are tried. */
export function fastest(p: readonly Pt[], d: number): number | null {
  if (p.length < 2 || p[p.length - 1][0] - p[0][0] < d) return null
  const from = p[0][0], to = p[p.length - 1][0]
  let best = Infinity
  for (const [km] of p) {
    if (km + d <= to) best = Math.min(best, secAt(p, km + d, 'first') - secAt(p, km, 'last'))
    if (km - d >= from) best = Math.min(best, secAt(p, km, 'first') - secAt(p, km - d, 'last'))
  }
  return Number.isFinite(best) ? best : null
}

const kmAt = (p: readonly Pt[], sec: number): number => {
  const i = p.findIndex(x => x[1] >= sec)
  if (i < 0) return p[p.length - 1][0]
  if (i === 0 || p[i][1] === sec) return p[i][0]
  const a = p[i - 1], b = p[i]
  return a[0] + ((b[0] - a[0]) * (sec - a[1])) / (b[1] - a[1])
}

/** Bend the sample line so it passes through the marks (Apple's km times): samples alone are blurred (RA-40). */
export function throughMarks(p: readonly Pt[], marks: readonly Pt[]): Pt[] {
  const out: Pt[] = [[0, 0]]
  let a: Pt = [0, 0]
  for (const b of marks) {
    if (b[0] <= a[0] || b[1] <= a[1]) continue
    const ra = kmAt(p, a[1]), rb = kmAt(p, b[1])
    if (rb > ra) for (const [km, sec] of p) {
      if (sec > a[1] && sec < b[1]) out.push([a[0] + ((km - ra) / (rb - ra)) * (b[0] - a[0]), sec])
    }
    out.push(b)
    a = b
  }
  return out
}

/** Every badge distance the run contains → seconds. A line a few metres short of D → the whole run's time. */
export function bestsOf(p: readonly Pt[], distanceKm: number, timeSec: number): Bests {
  const out: Bests = {}
  for (const k of BEST_KEYS) {
    if (!reaches(distanceKm, BEST_KM[k])) continue
    out[k] = Math.min(timeSec, Math.round(fastest(p, BEST_KM[k]) ?? timeSec))
  }
  return out
}
```

- [ ] **Step 4: Add the field and compute it at import**

`appleSplits()` is split in two: `appleChain()` finds Apple's km (or mile) chain, so `bests()` can reuse it.

`src/types/index.ts`:

```diff
@@ -1,2 +1,4 @@
+import type { Bests } from '../healthkit/bests.ts'
+
 export interface RunType {
   id: string
@@ -60,4 +62,5 @@ export interface Run {
   segments: Segment[] | null
   splits: Split[]
+  bests?: Bests | null      // RA-37: fastest seconds per badge distance anywhere in the run; null / absent = not measured (splits are used)
   splitsMi: Split[] | null  // RA-6: Apple's mile splits (km = endpoint in km); null = not read yet
   weather: { tempC: number; humidity: number } | null
```

`src/healthkit/mapWorkout.ts`:

```diff
@@ -1,4 +1,5 @@
 // Pure: one HealthKit workout + its samples → Run. No React Native imports (node self-check runs it).
 import type { Run, Segment, Split } from '../types/index.ts'
+import { bestsOf, throughMarks, type Bests, type Pt } from './bests.ts'
 
 export interface Q { unit: string; quantity: number }
@@ -153,5 +154,5 @@ const KM_PER_MI = 1.609344
  *  link = 1 (km chain, ceil(km) links) or KM_PER_MI (mile chain). Time excludes pauses (as in Fitness).
  *  Split.km is always the endpoint in km (mile rows end at 1.61, 3.22, …, run distance). */
-function appleSplits(w: WorkoutInput, distanceKm: number, hr: Sample[], steps: Sample[], stride: Sample[], link = 1): Split[] | null {
+function appleChain(w: WorkoutInput, distanceKm: number, link = 1): WorkoutEvent[] | null {
   const segs = (w.events ?? []).filter(e => e.type === SEGMENT)
   if (segs.length === 0 || distanceKm <= 0) return null
@@ -163,18 +164,43 @@ function appleSplits(w: WorkoutInput, distanceKm: number, hr: Sample[], steps: S
     let next: WorkoutEvent | undefined
     while ((next = segs.find(e => ms(e.start) === ms(chain[chain.length - 1].end))) && chain.length <= want) chain.push(next)
-    if (chain.length !== want) continue
-    const p = pauses(w.events ?? [], ms(w.end))
-    return chain.map((e, i) => {
-      const from = ms(e.start), to = ms(e.end)
-      const timeSec = Math.round((to - from - pausedIn(p, from, to)) / 1000)
-      return {
-        km: i < chain.length - 1 ? round2((i + 1) * link) : round2(distanceKm),
-        timeSec, avgHr: meanHr(hr, from, to), ...form(steps, stride, p, from, to, timeSec),
-      }
-    })
+    if (chain.length === want) return chain
   }
   return null
 }
 
+function appleSplits(w: WorkoutInput, distanceKm: number, hr: Sample[], steps: Sample[], stride: Sample[], link = 1): Split[] | null {
+  const chain = appleChain(w, distanceKm, link)
+  if (!chain) return null
+  const p = pauses(w.events ?? [], ms(w.end))
+  return chain.map((e, i) => {
+    const from = ms(e.start), to = ms(e.end)
+    const timeSec = Math.round((to - from - pausedIn(p, from, to)) / 1000)
+    return {
+      km: i < chain.length - 1 ? round2((i + 1) * link) : round2(distanceKm),
+      timeSec, avgHr: meanHr(hr, from, to), ...form(steps, stride, p, from, to, timeSec),
+    }
+  })
+}
+
+/** RA-37: fastest stretch per badge distance. Distance samples over active time, bent through Apple's km marks
+ *  (without them: through the run's total). null = no distance samples, so nothing was measured. */
+function bests(w: WorkoutInput, dist: Sample[], distanceKm: number, timeSec: number, paused: [number, number][]): Bests | null {
+  if (dist.length === 0 || distanceKm <= 0) return null
+  const start = ms(w.start)
+  const active = (t: number) => Math.max(0, (t - start - pausedIn(paused, start, t)) / 1000)
+  const line: Pt[] = [[0, 0]]
+  let km = 0, sec = 0
+  for (const s of dist) {
+    sec = Math.max(sec, active(ms(s.start))); line.push([km, sec])   // a gap between samples = standing still
+    km += s.value / 1000
+    sec = Math.max(sec, active(ms(s.end))); line.push([km, sec])
+  }
+  const chain = appleChain(w, distanceKm)
+  const marks: Pt[] = chain
+    ? chain.map((e, i) => [i < chain.length - 1 ? i + 1 : distanceKm, active(ms(e.end))])
+    : [[distanceKm, sec]]
+  return bestsOf(throughMarks(line, marks), distanceKm, timeSec)
+}
+
 /** Fallback splits from distance samples (m). Time = sum of sample durations, so pauses don't count. */
 function sampleSplits(dist: Sample[], hr: Sample[], steps: Sample[], stride: Sample[], paused: [number, number][]): Split[] {
@@ -288,4 +314,5 @@ export function mapWorkout(w: WorkoutInput, hr: Sample[], dist: Sample[], steps:
     segments: stepSegments(w, dist, hr),
     splits: appleSplits(w, distanceKm, hr, steps, stride) ?? sampleSplits(dist, hr, steps, stride, paused),
+    bests: bests(w, dist, distanceKm, timeSec, paused),
     splitsMi: appleSplits(w, distanceKm, hr, steps, stride, KM_PER_MI),
     weather: weather(w.metadata),
```

- [ ] **Step 5: Run the check**

Run: `node src/healthkit/import.check.ts`
Expected: `import.check OK`

---

### Task 2: Store `bests` and `badges_seen`

**Files:** Create `supabase/migrations/2026-12-15-achievements.sql`. Modify `supabase/schema.sql`, `src/db/schema.ts`, `src/db/merge.ts`, `src/db/queries.ts`, `src/db/sync.ts`, `src/utils/profile.ts`. Test `src/db/sync.check.ts`.

- [ ] **Step 1: Add the failing checks**

`src/db/sync.check.ts`:

```diff
@@ -71,4 +71,7 @@ eq(rowToRun({ ...runToRow(raw), stride_m: undefined as unknown as null }).stride
 eq(rowToRun(runToRow({ ...raw, splitsMi: [{ km: 1.61, timeSec: 580, avgHr: 150 }] })).splitsMi, [{ km: 1.61, timeSec: 580, avgHr: 150 }], 'splits_mi → splitsMi')
 eq(rowToRun({ ...runToRow(raw), splits_mi: undefined as unknown as null }).splitsMi, null, 'missing splits_mi → null')
+// RA-37: the fastest stretches round-trip; an old row reads as null = not measured
+eq(rowToRun(runToRow({ ...raw, bests: { '5': 1471 } })).bests, { '5': 1471 }, 'bests → bests')
+eq(rowToRun({ ...runToRow(raw), bests: undefined }).bests, null, 'missing bests → null')
 
 const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
@@ -77,4 +80,8 @@ eq(src('../healthkit/importRuns.ts').includes("writeChange('runs', 'insert'"), t
 eq(src('./queries.ts').includes('INSERT OR IGNORE INTO ${tbl}'), true, 'local insert ignores existing rows')
 eq(src('./queries.ts').includes('splits_mi'), true, 'splits_mi is a synced runs column')
+eq(src('./queries.ts').includes("'bests'"), true, 'bests is a synced runs column')
+eq(src('./queries.ts').includes("'badges_seen'"), true, 'badges_seen is a synced profile column')
+eq(src('./queries.ts').includes('JSON.parse(r.badges_seen'), true, 'badges_seen is parsed on load')
+eq(src('../healthkit/importRuns.ts').includes('badges_seen'), false, 'the import never writes badges_seen itself')
 eq(src('../api/sync.ts').includes('ignoreDuplicates: true'), true, 'cloud insert ignores existing rows')
 
```

- [ ] **Step 2: Run it**

Run: `node src/db/sync.check.ts`
Expected: FAIL, `bests → bests: expected {"5":1471}, got undefined`

- [ ] **Step 3: Cloud columns**

`supabase/migrations/2026-12-15-achievements.sql` (new file):

```sql
-- RA-37 achievements. Run once in Supabase → SQL Editor, BEFORE the new app code first syncs.
alter table public.runs     add column if not exists bests jsonb;        -- fastest seconds per badge distance, { "5": 1471, "10": 3068 }
alter table public.profiles add column if not exists badges_seen jsonb;  -- badge values already celebrated, { "d5": 1471, "w3": 1 }
```

`supabase/schema.sql`:

```diff
@@ -26,4 +26,5 @@ create table public.profiles (
   zone_bounds   jsonb,                                  -- Manual: 4 bpm where Z2..Z5 start
   insights_layout jsonb,                                  -- RA-29: { hidden: [...], order: [...] }; null = defaults
+  badges_seen   jsonb,                                  -- RA-37: { "d5": 1471, "w3": 1 } badge values already celebrated; null = never checked
   updated_at    timestamptz not null default now()
 );
@@ -76,4 +77,5 @@ create table public.runs (
   splits         jsonb not null,
   splits_mi      jsonb,                            -- RA-6: Apple's mile splits
+  bests          jsonb,                            -- RA-37: fastest seconds per badge distance, { "5": 1471 }; null = not measured
   segments       jsonb,
   hr_hist        jsonb,                          -- seconds at each bpm; zones computed from it (RA-9)
```

- [ ] **Step 4: Phone columns, row mapping, sync flag**

`src/db/schema.ts`:

```diff
@@ -4,5 +4,5 @@ import * as SQLite from 'expo-sqlite'
 export const db = SQLite.openDatabaseSync('chronodrom.db')
 
-const VERSION = 12 // bump + add an `if (v < N)` block to change the schema later
+const VERSION = 13 // bump + add an `if (v < N)` block to change the schema later
 
 const v = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0
@@ -79,3 +79,6 @@ for (const c of ['temp_unit TEXT', 'weight_unit TEXT', 'height_unit TEXT', 'week
   if (!hasColumn('profiles', c.split(' ')[0])) db.execSync(`ALTER TABLE profiles ADD COLUMN ${c};`)
 if (!hasColumn('runs', 'splits_mi')) db.execSync('ALTER TABLE runs ADD COLUMN splits_mi TEXT;')
-if (v < 12) db.execSync(`PRAGMA user_version = ${VERSION};`)
+// RA-37: fastest stretch per badge distance; the badge values already celebrated (JSON text).
+if (!hasColumn('runs', 'bests')) db.execSync('ALTER TABLE runs ADD COLUMN bests TEXT;')
+if (!hasColumn('profiles', 'badges_seen')) db.execSync('ALTER TABLE profiles ADD COLUMN badges_seen TEXT;')
+if (v < 13) db.execSync(`PRAGMA user_version = ${VERSION};`)
```

`src/db/merge.ts`:

```diff
@@ -3,5 +3,5 @@ import type { Run, RunEdits, SubType } from '../types/index.ts'
 
 /** Columns holding JSON: TEXT in SQLite, jsonb in Postgres. */
-export const JSON_COLS = ['splits', 'splits_mi', 'segments', 'hr_hist', 'hr_curve', 'weather', 'edits', 'sub_type'] as const
+export const JSON_COLS = ['splits', 'splits_mi', 'segments', 'hr_hist', 'hr_curve', 'weather', 'edits', 'sub_type', 'bests'] as const
 
 /** A run as stored (same snake_case columns locally and in the cloud), JSON columns parsed. */
@@ -26,4 +26,5 @@ export interface RunRow {
   splits: Run['splits']
   splits_mi?: Run['splits'] | null  // RA-6
+  bests?: Run['bests']  // RA-37: fastest stretch per badge distance (HealthKit-derived)
   segments: Run['segments']
   hr_hist: Run['hrHist']
@@ -43,5 +44,5 @@ export function rowToRun(r: RunRow): Run {
     distanceKm: r.distance_km, timeSec: r.time_sec, avgHr: r.avg_hr, maxHr: r.max_hr, minHr: r.min_hr,
     elevGain: r.elev_gain, cadence: r.cadence, strideM: r.stride_m ?? null, calories: r.calories ?? null, source: r.source, notes: r.notes,
-    splits: r.splits, splitsMi: r.splits_mi ?? null, segments: r.segments, hrHist: r.hr_hist ?? null, hrCurve: r.hr_curve ?? null,
+    splits: r.splits, splitsMi: r.splits_mi ?? null, bests: r.bests ?? null, segments: r.segments, hrHist: r.hr_hist ?? null, hrCurve: r.hr_curve ?? null,
     needsType: (r.needs_type as unknown) === 1 || r.needs_type === true, weather: r.weather,
     shoeId: r.shoe_id ?? null,
@@ -58,5 +59,5 @@ export function runToRow(r: Run): RunRow {
     distance_km: r.distanceKm, time_sec: r.timeSec, avg_hr: r.avgHr, max_hr: r.maxHr, min_hr: r.minHr,
     elev_gain: r.elevGain, cadence: r.cadence, stride_m: r.strideM, calories: r.calories, source: r.source, notes: r.notes,
-    splits: r.splits, splits_mi: r.splitsMi ?? null, segments: r.segments, hr_hist: r.hrHist, hr_curve: r.hrCurve, needs_type: r.needsType, ...(r.shoeId ? { shoe_id: r.shoeId } : {}), weather: r.weather,
+    splits: r.splits, splits_mi: r.splitsMi ?? null, bests: r.bests ?? null, segments: r.segments, hr_hist: r.hrHist, hr_curve: r.hrCurve, needs_type: r.needsType, ...(r.shoeId ? { shoe_id: r.shoeId } : {}), weather: r.weather,
     edits: {},
   }
```

`src/db/queries.ts`:

```diff
@@ -13,8 +13,8 @@ export type OpKind = 'insert' | 'update' | 'delete'
 const COLS: Record<Table, readonly string[]> = {
   runs: ['id', 'healthkit_uuid', 'type_id', 'name', 'date', 'started_at', 'distance_km', 'time_sec', 'avg_hr', 'max_hr',
-    'min_hr', 'elev_gain', 'cadence', 'stride_m', 'calories','source', 'notes', 'splits', 'splits_mi', 'segments', 'hr_hist', 'hr_curve', 'needs_type', 'shoe_id', 'sub_type', 'weather', 'edits', 'updated_at'],
+    'min_hr', 'elev_gain', 'cadence', 'stride_m', 'calories','source', 'notes', 'splits', 'splits_mi', 'bests', 'segments', 'hr_hist', 'hr_curve', 'needs_type', 'shoe_id', 'sub_type', 'weather', 'edits', 'updated_at'],
   run_types: ['id', 'name', 'hue', 'deleted', 'default_shoe_id', 'updated_at'],
   profiles: ['id', 'unit', 'temp_unit', 'weight_unit', 'height_unit', 'week_start', 'first_name', 'last_name', 'dob', 'sex', 'height_cm', 'weight_kg', 'resting_hr',
-    'vo2max', 'hr_max', 'hr_max_manual', 'zone_method', 'lthr', 'zone_bounds', 'insights_layout', 'updated_at'],
+    'vo2max', 'hr_max', 'hr_max_manual', 'zone_method', 'lthr', 'zone_bounds', 'insights_layout', 'badges_seen', 'updated_at'],
   shoes: ['id', 'brand', 'model', 'name', 'color', 'in_use_from', 'limit_km', 'extra_km', 'retired',
     'alert_level', 'card_dismissed', 'updated_at'],
@@ -46,4 +46,5 @@ export function loadProfile(): ProfileRow | null {
     zone_bounds: r.zone_bounds == null ? null : JSON.parse(r.zone_bounds as string),
     insights_layout: r.insights_layout == null ? null : JSON.parse(r.insights_layout as string),
+    badges_seen: r.badges_seen == null ? null : JSON.parse(r.badges_seen as string),
   } as unknown as ProfileRow
 }
```

`src/db/sync.ts`:

```diff
@@ -46,4 +46,5 @@ async function syncOnce() {
     changed = true
   }
+  setMeta('synced', '1')  // RA-37: every table was pulled once this login → the phone has the whole history
   if (changed) listeners.forEach(cb => cb())
 }
```

`src/utils/profile.ts`:

```diff
@@ -27,4 +27,5 @@ export interface ProfileRow {
   zone_bounds: number[] | null    // Manual: bpm where Z2..Z5 start
   insights_layout?: InsightsLayout | null  // RA-29: Insights hide/order; null/missing = defaults
+  badges_seen?: Record<string, number> | null  // RA-37: badge values already celebrated (src/achievements/news.ts)
   updated_at?: string | null
 }
```

- [ ] **Step 5: Run the check**

Run: `node src/db/sync.check.ts`
Expected: `sync.check: all passed`

---

### Task 3: Badges, podiums, news and texts

**Files:** Create `src/achievements/badges.ts`, `src/achievements/news.ts`, `src/achievements/words.ts`. Test `src/achievements/achievements.check.ts`.

- [ ] **Step 1: Write the failing check**

`src/achievements/achievements.check.ts` (new file):

```ts
// Run: node src/achievements/achievements.check.ts
import type { Run } from '../types/index.ts'
import { achievements, BADGES, timeFor } from './badges.ts'
import { momentOf, newsOf, sameSeen, seenNow } from './news.ts'
import { momentText, periodText, runBadgeText, underText } from './words.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

// ─── badges ──────────────────────────────────────────────────────────────────
let n = 0
const run = (date: string, distanceKm: number, timeSec: number, more: Partial<Run> = {}): Run => ({
  id: `r${++n}`, healthkitUuid: '', typeId: null, name: 'Run', date, startedAt: `${date}T06:00:00.000Z`, distanceKm, timeSec,
  avgHr: null, maxHr: null, minHr: null, elevGain: null, cadence: null, strideM: null, calories: null, source: 'apple_health', notes: null,
  segments: null, splits: [], splitsMi: null, weather: null, hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...more,
})
eq(BADGES.length, 28, '28 badges')
eq(new Set(BADGES.map(b => b.key)).size, 28, 'unique keys')

// timeFor: measured → splits → whole run; edited → average pace
eq(timeFor(run('2026-01-01', 12, 4000, { bests: { '5': 1500, '10': 3200 } }), '5'), 1500, 'measured')
eq(timeFor(run('2026-01-01', 6, 1860, { splits: [360, 300, 300, 300, 300, 300].map((s, i) => ({ km: i + 1, timeSec: s, avgHr: null })) }), '5'), 1500, 'from splits')
eq(timeFor(run('2026-01-01', 5.02, 1500), '5'), 1500, 'no data, 5K run → its time')
eq(timeFor(run('2026-01-01', 8, 2400), '5'), null, 'no data, longer run → unknown')
eq(timeFor(run('2026-01-01', 10, 3000, { bests: { '5': 1200 }, edits: { distanceKm: 10 } }), '5'), 1500, 'edited → average pace')
eq(timeFor(run('2026-01-01', 10, 3000, { bests: { '5': 1200 }, edits: { name: 'x' } }), '5'), 1200, 'renamed only → still measured')

const b5 = (s: number) => ({ bests: { '5': s } })
const a = run('2026-03-02', 6, 2000, b5(1600)), b = run('2026-03-10', 6, 2000, b5(1500)), c = run('2026-04-01', 6, 2000, b5(1500)), d = run('2026-05-01', 7, 2500, b5(1700))
const A = achievements([d, b, a, c], 1, '2026-05-02')
eq(A.byKey.d5.podium.map(p => 'runId' in p && p.runId), [b.id, c.id, a.id], 'podium: fastest first, a tie keeps the earlier run first')
eq(A.byKey.d5.earned, { date: '2026-03-02', runId: a.id }, 'earned by the first 5K')
eq(A.byKey.d10.earned, null, '10K locked')
eq(A.byKey.longKm.podium[0], { value: 7, runId: d.id }, 'longest')
eq(A.byRun[a.id].find(x => x.badge.key === 'd5'), { badge: A.byKey.d5.badge, place: 3, earned: true, value: 1600 }, 'a run knows its place')
eq(achievements([], 1, '2026-05-02').earnedCount, 0, 'no runs')

// streaks: 2 runs a week over New Year; Mon 28 Dec 2026, 4 Jan, 11 Jan 2027
const wk = ['2026-12-28', '2027-01-03', '2027-01-04', '2027-01-06', '2027-01-12', '2027-01-13'].map(x => run(x, 3, 1000))
const S = (runs: Run[], ws: 0 | 1, today: string, key: string) => achievements(runs, ws, today).byKey[key]
eq(S(wk, 1, '2027-01-13', 'w2').value, 3, 'streak across New Year')
eq(S(wk, 0, '2027-01-13', 'w2').value, 2, 'Sunday weeks split them differently')
eq(S(wk, 1, '2027-01-18', 'w2').current, 3, 'the unfinished week breaks nothing')
eq(S(wk, 1, '2027-01-25', 'w2').current, 0, 'a full week without 2 runs ends it')
eq(S(wk, 1, '2027-01-25', 'w2').value, 3, 'the longest stays')
eq(S(wk, 1, '2027-01-13', 'w2').earned?.runId, wk[1].id, 'earned by the second run of that week')
eq(S(wk, 1, '2027-01-13', 'w3').earned, null, 'level 3 locked')
const gap = ['2026-03-02', '2026-03-09', '2026-03-23', '2026-03-30', '2026-04-06'].map(x => run(x, 3, 1000))
eq(S(gap, 1, '2026-06-01', 'w1').podium, [{ value: 3, from: '2026-03-23', to: '2026-04-12' }, { value: 2, from: '2026-03-02', to: '2026-03-15' }], 'separate streaks on the podium')
const months = ['11', '12', '01'].flatMap((m, i) => Array.from({ length: 8 }, (_, k) => run(`${i < 2 ? 2026 : 2027}-${m}-${String(k + 1).padStart(2, '0')}`, 3, 1000)))
eq(S(months, 1, '2027-01-31', 'm8').podium, [{ value: 3, from: '2026-11-01', to: '2027-01-31' }], 'month streak')

// totals
const big = [run('2026-01-05', 60, 20000), run('2026-01-20', 45, 15000), run('2026-02-03', 30, 9000), run('2026-03-03', 101, 40000)]
const T = achievements(big, 1, '2026-03-04')
eq(T.byKey.t100.earned?.runId, big[1].id, 'the run that crossed 100 km')
eq([T.byKey.k100.value, T.byKey.k100.podium.map(p => Math.round(p.value))], [2, [105, 101]], '100 km months, biggest first')
eq(T.byKey.t250.earned, null, '236 km < 250')

// ─── news ────────────────────────────────────────────────────────────────────
const seen = seenNow(A)
eq(newsOf(A, seen), [], 'nothing new')
eq(sameSeen({ b: 1, a: 2 }, { a: 2, b: 1 }), true, 'key order does not matter')
const faster = run('2026-05-20', 5, 1400, b5(1400))
eq(newsOf(achievements([a, b, c, d, faster], 1, '2026-05-20'), seen), [{ key: 'd5', kind: 'best', runId: faster.id }], 'new 1st place')
const second = run('2026-05-20', 5, 1550, b5(1550))
eq(newsOf(achievements([a, b, c, d, second], 1, '2026-05-20'), seen), [], 'a lower place is no news')
eq(newsOf(achievements([a, c, d], 1, '2026-05-20'), { ...seen, d5: 1400 }), [], 'a value that got worse is no news')
eq(newsOf(achievements([a, b, c], 1, '2026-05-20'), seen), [], 'a deleted record is no news')
const ten = run('2026-05-20', 10, 3600, { bests: { '5': 1480, '10': 3100 } })
const items = newsOf(achievements([a, b, c, d, ten], 1, '2026-05-20'), seen)
eq(items.map(i => `${i.key} ${i.kind}`), ['d5 best', 'd10 new', 'longKm best', 'longSec best'], 'several at once; new + 1st counts once')
eq(momentOf(items), { kind: 'sum', count: 4, keys: ['d5', 'd10', 'longKm', 'longSec'], runId: ten.id }, 'more than 2 → one screen, one run')
eq(momentOf(items.slice(0, 2))?.kind, 'items', '2 → one by one')
eq(momentOf([]), null, 'no moment')
const first = momentOf(newsOf(A, null))
eq(first?.kind === 'sum' && first.runId, null, 'first time with past runs → several runs')

// ─── words ───────────────────────────────────────────────────────────────────
eq(underText(A.byKey.d5, 'km'), '25:00', 'best time')
eq(underText(A.byKey.d10, 'km'), 'locked', 'locked')
eq(underText(A.byKey.longKm, 'mi'), '4.35 mi', 'records follow the unit')
eq(underText(S(wk, 1, '2027-01-13', 'w2'), 'km'), '3 weeks', 'streak')
eq(underText(T.byKey.k100, 'km'), '2 times', 'months')
eq(periodText({ from: '2026-10-01', to: '2026-10-31' }), 'Oct 2026', 'one month')
eq(periodText({ from: '2026-09-28', to: '2026-10-11' }), 'Sep 28, 2026 – Oct 11, 2026', 'weeks')
eq(runBadgeText(A.byRun[a.id].find(x => x.badge.key === 'd5')!, 'km'), '3rd fastest · 26:40', '3rd place')
eq(momentText(A.byKey.w1, 'km'), '1 run in one week', 'moment line')

console.log('achievements.check: all passed')
```

- [ ] **Step 2: Run it**

Run: `node src/achievements/achievements.check.ts`
Expected: FAIL, `Cannot find module … badges.ts`

- [ ] **Step 3: Badges and podiums**

`src/achievements/badges.ts` (new file):

```ts
// RA-37: the 28 badges, when each was earned and its podium. Pure — `node src/achievements/achievements.check.ts`.
// Everything is computed from the runs; nothing here is stored. Spec: docs/superpowers/specs/2026-12-15-achievements-design.md
import { BEST_KEYS, BEST_KM, fastest, reaches, type BestKey, type Pt } from '../healthkit/bests.ts'
import { addDays, bucketKey } from '../insights/summary.ts'
import type { Run } from '../types/index.ts'
import type { WeekStart } from '../utils/units.ts'

export type Family = 'distance' | 'longest' | 'week' | 'month' | 'total' | 'monthKm'
export type Icon = 'medal' | 'road' | 'stopwatch' | 'flame' | 'trophy' | 'calendar'
export interface Badge {
  key: string
  family: Family
  icon: Icon
  n: number        // runs per week / month, km, or the distance
  mark: string     // written on the icon ('' = nothing); never changes
  name: string
  need: string     // locked badge: what to do
}

const DIST_NAME: Record<BestKey, [mark: string, name: string]> = {
  '5': ['5K', '5K'], '10': ['10K', '10K'], '15': ['15K', '15K'], '21': ['21.1', 'Half marathon'], '42': ['42.2', 'Marathon'], '50': ['50K', '50K'],
}
const km = (n: number) => n.toLocaleString('en-US')

/** In screen order; also the tie-break order on a run card. */
export const BADGES: readonly Badge[] = [
  ...BEST_KEYS.map((k): Badge => ({
    key: `d${k}`, family: 'distance', icon: 'medal', n: BEST_KM[k], mark: DIST_NAME[k][0], name: DIST_NAME[k][1],
    need: `Run ${Math.round(BEST_KM[k] * 10) / 10} km in one run`,
  })),
  { key: 'longKm', family: 'longest', icon: 'road', n: 0, mark: '', name: 'Longest distance', need: 'Finish your first run' },
  { key: 'longSec', family: 'longest', icon: 'stopwatch', n: 0, mark: '', name: 'Longest time', need: 'Finish your first run' },
  ...[1, 2, 3, 4, 5, 6, 7].map((n): Badge => ({
    key: `w${n}`, family: 'week', icon: 'flame', n, mark: `${n}+`, name: `${n}+ a week`, need: `Run ${n} ${n === 1 ? 'time' : 'times'} in one week`,
  })),
  ...[8, 10, 12, 16, 20].map((n): Badge => ({
    key: `m${n}`, family: 'month', icon: 'flame', n, mark: `${n}+`, name: `${n}+ a month`, need: `Run ${n} times in one month`,
  })),
  ...[100, 250, 500, 1000, 2500, 5000].map((n): Badge => ({
    key: `t${n}`, family: 'total', icon: 'trophy', n, mark: String(n), name: `Total ${km(n)} km`, need: `Run ${km(n)} km in total`,
  })),
  ...[100, 200].map((n): Badge => ({
    key: `k${n}`, family: 'monthKm', icon: 'calendar', n, mark: String(n), name: `${n} km month`, need: `Run ${n} km in one calendar month`,
  })),
]
export const badgeOf = (key: string): Badge | undefined => BADGES.find(b => b.key === key)

/** One podium place: a run, or a period (streak / month). value = seconds, km, or weeks / months. */
export type Place = { value: number } & ({ runId: string } | { from: string; to: string })
export interface Standing {
  badge: Badge
  earned: { date: string; runId: string } | null   // null = locked
  value: number          // best time / record / longest streak / months reached; 0 while locked
  podium: Place[]        // best first, at most 3; empty for totals
  current?: number       // streaks: the one still running (0 = none)
}
/** What one run holds: its podium place now (1–3) and whether it earned the badge. */
export interface RunBadge { badge: Badge; place: 1 | 2 | 3 | null; earned: boolean; value: number }
export interface Achievements { list: Standing[]; byKey: Record<string, Standing>; byRun: Record<string, RunBadge[]>; earnedCount: number }

/** A run's seconds for a badge distance; null = the run doesn't contain it (or we can't tell). */
export function timeFor(r: Run, k: BestKey): number | null {
  const d = BEST_KM[k]
  if (r.timeSec <= 0 || !reaches(r.distanceKm, d)) return null
  // edited distance / time: the measured stretches no longer fit → average pace
  if (r.edits?.distanceKm != null || r.edits?.timeSec != null) return Math.round((r.timeSec * d) / r.distanceKm)
  if (r.bests) return r.bests[k] ?? null
  if (r.splits.length === 0) return r.distanceKm <= d * 1.01 ? r.timeSec : null   // the whole run is that distance
  let sec = 0
  const line: Pt[] = [[0, 0], ...r.splits.map((s): Pt => [s.km, (sec += s.timeSec)])]
  return Math.min(r.timeSec, Math.round(fastest(line, d) ?? r.timeSec))
}

const startOf = (r: Run) => r.startedAt ?? r.date
const runPlaces = (xs: { r: Run; v: number }[], better: (a: number, b: number) => number): Place[] =>
  [...xs].sort((a, b) => better(a.v, b.v)).slice(0, 3).map(x => ({ value: x.v, runId: x.r.id }))   // stable sort: a tie keeps the earlier run first
const least = (a: number, b: number) => a - b, most = (a: number, b: number) => b - a

type Bucket = 'week' | 'month'
const nextKey = (k: string, b: Bucket) => (b === 'week' ? addDays(k, 7) : addDays(k, 31).slice(0, 8) + '01')

/** Runs in a row of weeks / months with ≥ n runs, oldest first. `by` = runs per bucket. */
function streaks(by: Map<string, Run[]>, n: number, b: Bucket): { value: number; from: string; to: string }[] {
  const out: { value: number; from: string; to: string; next: string }[] = []
  for (const k of [...by.keys()].filter(x => by.get(x)!.length >= n).sort()) {
    const next = nextKey(k, b), last = out[out.length - 1]
    if (last?.next === k) { last.value++; last.next = next; last.to = addDays(next, -1) }
    else out.push({ value: 1, from: k, to: addDays(next, -1), next })
  }
  return out.map(({ value, from, to }) => ({ value, from, to }))
}

export function achievements(all: readonly Run[], ws: WeekStart, today: string): Achievements {
  const runs = [...all].sort((a, b) => startOf(a).localeCompare(startOf(b)))   // oldest first
  const group = (b: Bucket) => {
    const m = new Map<string, Run[]>()
    for (const r of runs) { const k = bucketKey(r.date, b, ws); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]) }
    return m
  }
  const by = { week: group('week'), month: group('month') }
  const by_ = (r: Run) => ({ date: r.date, runId: r.id })

  const stand = (badge: Badge): Standing => {
    const locked: Standing = { badge, earned: null, value: 0, podium: [] }
    const { family, n } = badge

    if (family === 'distance' || family === 'longest') {
      const val = (r: Run) => family === 'distance' ? timeFor(r, badge.key.slice(1) as BestKey) : badge.key === 'longKm' ? r.distanceKm : r.timeSec
      const xs = runs.flatMap(r => { const v = val(r); return v ? [{ r, v }] : [] })
      if (!xs.length) return locked
      const podium = runPlaces(xs, family === 'distance' ? least : most)
      return { badge, earned: by_(xs[0].r), value: podium[0].value, podium }
    }

    if (family === 'week' || family === 'month') {
      const all = streaks(by[family], n, family)
      if (!all.length) return { ...locked, current: 0 }
      const podium = [...all].sort((a, b) => b.value - a.value).slice(0, 3)
      const last = all[all.length - 1]
      // the week / month in progress breaks nothing until it is over
      const alive = addDays(last.to, 1) >= bucketKey(today, family, ws)
      return { badge, earned: by_(by[family].get(all[0].from)![n - 1]), value: podium[0].value, podium, current: alive ? last.value : 0 }
    }

    const reach = (rs: readonly Run[]): Run | null => {
      let sum = 0
      for (const r of rs) if ((sum += r.distanceKm) >= n - 1e-6) return r
      return null
    }
    if (family === 'total') {
      const r = reach(runs)
      return r ? { badge, earned: by_(r), value: n, podium: [] } : locked
    }
    const months = [...by.month.keys()].sort().flatMap(k => {
      const rs = by.month.get(k)!, r = reach(rs)
      return r ? [{ r, value: rs.reduce((a, x) => a + x.distanceKm, 0), from: k, to: addDays(nextKey(k, 'month'), -1) }] : []
    })
    if (!months.length) return locked
    const podium = [...months].sort((a, b) => b.value - a.value).slice(0, 3).map(({ value, from, to }) => ({ value, from, to }))
    return { badge, earned: by_(months[0].r), value: months.length, podium }
  }

  const list = BADGES.map(stand)
  const byRun: Record<string, RunBadge[]> = {}
  for (const s of list) {
    if (!s.earned) continue
    const add = (id: string, b: RunBadge) => { (byRun[id] ??= []).push(b) }
    let earnerPlaced = false
    s.podium.forEach((p, i) => {
      if (!('runId' in p)) return
      const earned = p.runId === s.earned!.runId
      if (earned) earnerPlaced = true
      add(p.runId, { badge: s.badge, place: (i + 1) as 1 | 2 | 3, earned, value: p.value })
    })
    if (!earnerPlaced) add(s.earned.runId, { badge: s.badge, place: null, earned: true, value: 0 })
  }
  // best first: 1st place, newly earned, 2nd, 3rd (stable: then badge order)
  const rank = (b: RunBadge) => (b.place === 1 ? 0 : b.earned ? 1 : b.place!)
  for (const l of Object.values(byRun)) l.sort((a, b) => rank(a) - rank(b))
  return { list, byKey: Object.fromEntries(list.map(s => [s.badge.key, s])), byRun, earnedCount: list.filter(s => s.earned).length }
}
```

- [ ] **Step 4: What is new**

`src/achievements/news.ts` (new file):

```ts
// RA-37: what is new since the last look (profiles.badges_seen) → the full-screen moment. Pure.
import type { Achievements } from './badges.ts'

/** Earned badge → its best time / record (Distances, Longest run) or 1 (the others). */
export type Seen = Record<string, number>
export interface NewsItem { key: string; kind: 'new' | 'best'; runId: string }
/** items = shown one by one; sum = "You earned N achievements" (runId = the one run behind them, null = several). */
export type Moment = { kind: 'items'; items: NewsItem[] } | { kind: 'sum'; count: number; keys: string[]; runId: string | null }

export function seenNow(a: Achievements): Seen {
  const out: Seen = {}
  for (const s of a.list) if (s.earned) out[s.badge.key] = s.badge.family === 'distance' || s.badge.family === 'longest' ? s.value : 1
  return out
}

/** Newly earned badges and new 1st places. A value that got worse (deleted / corrected run) is no news. */
export function newsOf(a: Achievements, seen: Seen | null | undefined): NewsItem[] {
  const now = seenNow(a)
  return a.list.flatMap((s): NewsItem[] => {
    const key = s.badge.key, v = now[key], old = seen?.[key]
    if (!s.earned) return []
    // the run behind the value shown: the record's, else (streaks, totals) the one that earned the badge
    const first = s.podium[0], runId = first && 'runId' in first ? first.runId : s.earned.runId
    if (old == null) return [{ key, kind: 'new', runId }]
    const better = s.badge.family === 'distance' ? v < old : s.badge.family === 'longest' ? v > old : false
    return better ? [{ key, kind: 'best', runId }] : []
  })
}

export function momentOf(items: NewsItem[]): Moment | null {
  if (items.length === 0) return null
  if (items.length <= 2) return { kind: 'items', items }
  const runs = new Set(items.map(i => i.runId))
  return { kind: 'sum', count: items.length, keys: items.map(i => i.key), runId: runs.size === 1 ? items[0].runId : null }
}

/** Same badges, same values (Postgres reorders jsonb keys). */
export const sameSeen = (a: Seen | null | undefined, b: Seen): boolean =>
  !!a && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every(k => a[k] === b[k])
```

- [ ] **Step 5: Texts**

`src/achievements/words.ts` (new file):

```ts
// RA-37: the texts under badges and on podiums. Pure. Records follow the user's unit; badge names stay in km.
import { fmtDateFull, fmtDistance, fmtMMSS } from '../utils/format.ts'
import type { DistUnit } from '../utils/units.ts'
import type { Badge, RunBadge, Standing } from './badges.ts'

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** A value of this badge: "24:31", "32.10 km", "9 weeks", "112 km". */
export function fmtValue(b: Badge, v: number, u: DistUnit): string {
  switch (b.family) {
    case 'distance': return fmtMMSS(v)
    case 'longest': return b.key === 'longKm' ? fmtDistance(v, u) : fmtMMSS(v)
    case 'week': return count(v, 'week')
    case 'month': return count(v, 'month')
    case 'total': case 'monthKm': return fmtDistance(v, u)
  }
}

/** The line under a badge. */
export function underText(s: Standing, u: DistUnit): string {
  if (!s.earned) return 'locked'
  if (s.badge.family === 'total') return fmtDateFull(s.earned.date)
  if (s.badge.family === 'monthKm') return count(s.value, 'time')
  return fmtValue(s.badge, s.value, u)
}

const month = (iso: string) => { const [m, , y] = fmtDateFull(iso).split(/[ ,]+/); return `${m} ${y}` }
/** A podium period: "Oct 2026" for one month, else "Sep 28, 2026 – Nov 1, 2026". */
export function periodText(p: { from: string; to: string }): string {
  const oneMonth = p.from.slice(0, 7) === p.to.slice(0, 7) && p.from.endsWith('-01') && Number(p.to.slice(8)) >= 28
  return oneMonth ? month(p.from) : `${fmtDateFull(p.from)} – ${fmtDateFull(p.to)}`
}

const ORD = ['1st', '2nd', '3rd'] as const
/** A row of the run screen's Achievements section: "First and fastest · 24:31", "2nd longest · 18.20 km", "Earned with this run". */
export function runBadgeText(b: RunBadge, u: DistUnit): string {
  if (b.place == null) return b.badge.family === 'distance' ? `Your first ${b.badge.name}` : 'Earned with this run'
  const best = b.badge.family === 'distance' ? 'fastest' : 'longest'
  const what = b.place > 1 ? `${ORD[b.place - 1]} ${best}` : b.earned && b.badge.family === 'distance' ? `First and ${best}` : `Your ${best}`
  return `${what} · ${fmtValue(b.badge, b.value, u)}`
}

/** The line under "New badge: …" / "New best: …" on the full-screen moment. */
export function momentText(s: Standing, u: DistUnit): string {
  const b = s.badge
  switch (b.family) {
    case 'distance': return `Your best time: ${fmtValue(b, s.value, u)}`
    case 'longest': return fmtValue(b, s.value, u)
    case 'week': return `${count(b.n, 'run')} in one week`
    case 'month': return `${count(b.n, 'run')} in one month`
    case 'total': return `${b.n.toLocaleString('en-US')} km since your first run`
    case 'monthKm': return `${b.n} km in one calendar month`
  }
}
```

- [ ] **Step 6: Run the check**

Run: `node src/achievements/achievements.check.ts`
Expected: `achievements.check: all passed`

---

### Task 4: Shared hook, backfill and the check after an import

**Files:** Create `src/achievements/useAchievements.ts`. Modify `src/healthkit/importRuns.ts`, `src/store/useAuthStore.ts`, `app/(tabs)/runs.tsx`.

- [ ] **Step 1: The hook and the waiting moment**

`src/achievements/useAchievements.ts` (new file):

```ts
// RA-37: one shared result for every screen (run cards sit in long lists), and the waiting full-screen moment.
import { create } from 'zustand'
import { getMeta } from '../db/queries'
import { unitsNow, useProfileStore, useUnits } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import type { Run } from '../types'
import { isoDate } from '../utils/profile'
import type { WeekStart } from '../utils/units'
import { achievements, type Achievements } from './badges'
import { momentOf, newsOf, sameSeen, seenNow, type Moment, type Seen } from './news'

let cache: { runs: Run[]; ws: WeekStart; today: string; out: Achievements } | null = null
function compute(runs: Run[], ws: WeekStart): Achievements {
  const today = isoDate(new Date())
  if (cache?.runs !== runs || cache.ws !== ws || cache.today !== today) cache = { runs, ws, today, out: achievements(runs, ws, today) }
  return cache.out
}

export function useAchievements(): Achievements {
  const runs = useRunStore(s => s.runs)
  return compute(runs, useUnits().weekStart)
}

type News = {
  moment: Moment | null
  seen: Seen | null     // goes to the profile when the moment opens (null = already saved)
  hold: boolean         // a sheet is open over the tabs: wait
  /** After sync + import + bests backfill: queue a moment, or store changed values silently. */
  check: () => void
  /** The moment is on screen: remember it as seen and empty the queue. */
  opened: () => void
  reset: () => void
}

export const useNews = create<News>((set, get) => ({
  moment: null, seen: null, hold: false,

  check: () => {
    const profile = useProfileStore.getState().profile
    if (!profile || !getMeta('synced')) return   // before the first full pull the phone doesn't know the history
    const a = compute(useRunStore.getState().runs, unitsNow().weekStart)
    const seen = seenNow(a), moment = momentOf(newsOf(a, profile.badges_seen))
    if (moment) return set({ moment, seen })
    if (get().seen) set({ moment: null, seen: null })   // queued but no longer true (run deleted meanwhile)
    if (!sameSeen(profile.badges_seen, seen)) useProfileStore.getState().save(profile.id, { badges_seen: seen })
  },

  opened: () => {
    const { seen } = get(), profile = useProfileStore.getState().profile
    set({ moment: null, seen: null })
    if (seen && profile) useProfileStore.getState().save(profile.id, { badges_seen: seen })
  },

  reset: () => set({ moment: null, seen: null, hold: false }),
}))
```

- [ ] **Step 2: Backfill, then check**

`src/healthkit/importRuns.ts`:

```diff
@@ -2,4 +2,5 @@
 // so a re-import never touches the user's type, needs_type, notes or edits.
 import { rowToRun, runToRow } from '../db/merge'
+import { useNews } from '../achievements/useAchievements'
 import { getEpoch, getMeta, loadRuns, setMeta, writeChange } from '../db/queries'
 import { syncNow } from '../db/sync'
@@ -7,4 +8,5 @@ import { useRunStore } from '../store/useRunStore'
 import { useProfileStore } from '../store/useProfileStore'
 import { useAuthStore } from '../store/useAuthStore'
+import { BEST_KM, reaches } from './bests'
 import { pickNew, type Candidate } from './dedupe'
 import { mapWorkout, meters, needsType, parseIso, seconds, withStepKm, type Q, type Sample } from './mapWorkout'
@@ -19,4 +21,6 @@ const STRIDE_TRIES_KEY = 'stride_backfill_tries', STRIDE_TRIES = 3
 const MILE_BACKFILL = 'splits_mi_backfill_1'  // RA-6: saved runs got Apple's mile splits once
 const MILE_TRIES_KEY = 'splits_mi_backfill_tries', MILE_TRIES = 3
+const BESTS_BACKFILL = 'bests_backfill_1'  // RA-37: saved runs got their fastest stretches once
+const BESTS_TRIES_KEY = 'bests_backfill_tries', BESTS_TRIES = 3
 const PROGRESS_EVERY = 20
 const MIN_KM = 0.1, MIN_SEC = 60  // accidental starts
@@ -49,6 +53,7 @@ async function run(epoch: number): Promise<number> {
   await syncNow()
   const m = await hk()
-  if (!m || (await needsHealthPrompt())) return 0  // not asked yet: an anchor saved now would skip history
   const stale = () => getEpoch() !== epoch  // logged out meanwhile: write nothing into the next user's data
+  if (!m) { if (!stale()) useNews.getState().check(); return 0 }  // Expo Go: no Health, so no exact times to wait for
+  if (await needsHealthPrompt()) return 0  // not asked yet: an anchor saved now would skip history
   // Supabase account creation time. useAuthStore imports this file (cycle): only read it here, at call time, never at module top level.
   const createdAt = useAuthStore.getState().session?.user.created_at ?? null
@@ -104,4 +109,8 @@ async function run(epoch: number): Promise<number> {
   if (!getMeta(STRIDE_BACKFILL)) backfillStride(stale).catch(e => console.warn('[healthkit] stride backfill failed', e))
   if (!getMeta(MILE_BACKFILL)) backfillMiles(stale).catch(e => console.warn('[healthkit] mile backfill failed', e))
+  // RA-37: look for new achievements only once every run has its exact times; split times would be "beaten" by the same run.
+  const bests = getMeta(BESTS_BACKFILL) ? Promise.resolve() : backfillBests(stale)
+  bests.then(() => { if (!stale() && getMeta(BESTS_BACKFILL)) useNews.getState().check() })
+    .catch(e => console.warn('[healthkit] bests backfill / achievements failed', e))
   return todo.length
 }
@@ -202,4 +211,33 @@ async function backfillMiles(stale: () => boolean) {
 }
 
+/** RA-37, once per login: the fastest 5K … 50K stretch of runs saved before. Writes only bests (HealthKit-derived).
+ *  Done once some run was measured, or after BESTS_TRIES starts without any. Runs under 5 km have nothing to measure. */
+let bestsFilling = false
+async function backfillBests(stale: () => boolean) {
+  const m = await hk()
+  if (bestsFilling || !m || stale()) return
+  bestsFilling = true
+  try {
+    const todo = loadRuns().map(rowToRun)
+      .filter(r => r.source === 'apple_health' && r.healthkitUuid && !r.bests && reaches(r.distanceKm, BEST_KM['5']))
+    let changed = 0, got = false
+    for (const r of todo) {
+      const [w] = await m.queryWorkoutSamples({ limit: 1, filter: { uuids: [r.healthkitUuid.toUpperCase()] } })
+      if (stale()) return
+      if (!w) continue
+      const { bests } = await readWorkout(m, w)
+      if (stale()) return
+      if (!bests) continue
+      got = true
+      writeChange('runs', 'update', { id: r.id, bests })
+      changed++
+    }
+    const tries = Number(getMeta(BESTS_TRIES_KEY) ?? 0) + 1
+    if (todo.length === 0 || got || tries >= BESTS_TRIES) setMeta(BESTS_BACKFILL, '1')
+    else setMeta(BESTS_TRIES_KEY, String(tries))
+    if (changed > 0) { useRunStore.getState().load(); syncNow() }
+  } finally { bestsFilling = false }
+}
+
 // Postgres jsonb reorders object keys: compare with sorted keys, or every pulled run looks changed
 const canon = (v: unknown) => JSON.stringify(v, (_, x) =>
```

- [ ] **Step 3: Clear it on logout, and hold it while Filters is open**

`src/store/useAuthStore.ts`:

```diff
@@ -1,4 +1,5 @@
 import { AppState } from 'react-native'
 import { create } from 'zustand'
+import { useNews } from '../achievements/useAchievements'
 import { onSessionChange, type Session } from '../api/auth'
 import { clearAll, getMeta, setMeta } from '../db/queries'
@@ -47,4 +48,5 @@ onSessionChange(session => {
       useShoeStore.getState().reset()
       useProfileStore.getState().reset()
+      useNews.getState().reset()
     }
   }
```

`app/(tabs)/runs.tsx`:

```diff
@@ -7,4 +7,5 @@ import {
   FilterPill, MonthHeader, SORTS, buildSections, pick, pickRunType, type RunSection, type SortKey,
 } from '../../src/components/RunPickerList'
+import { useNews } from '../../src/achievements/useAchievements'
 import { FiltersSheet } from '../../src/components/FiltersSheet'
 import { activeCount, chips as filterChips, clearGroup, keep, NO_FILTERS, subOptions, UNCLASSIFIED, type RunFilters } from '../../src/runs/filters'
@@ -90,4 +91,6 @@ export default function Runs() {
   }, units.dist)
 
+  useEffect(() => useNews.setState({ hold: sheet }), [sheet])  // RA-37: no full-screen moment over the open sheet
+
   const [refreshing, setRefreshing] = useState(false)
   const refresh = async () => {
```

- [ ] **Step 4: Type-check and run the import checks again**

Run: `npx tsc --noEmit` → no output.
Run: `node src/db/sync.check.ts` → `sync.check: all passed` (the import is still insert-only).

---

### Task 5: Badge component and the achievements pages

**Files:** Create `src/components/Badge.tsx`, `app/achievements/index.tsx`, `app/achievements/[key].tsx`, `app/achievements/runs.tsx`. Modify `src/utils/tokens.ts`, `app/(tabs)/more.tsx`.

- [ ] **Step 1: Colours**

`src/utils/tokens.ts`:

```diff
@@ -106,4 +106,10 @@ export const groupLabelColors = {
 } as const
 
+// RA-37 badges. locked = not earned yet; gold / silver / bronze = podium places.
+export const badgeColors = {
+  distance: colors.accent, longest: colors.elevLine, week: '#ff8a2b', month: '#f0567a', total: '#2cc3d4', locked: '#5c4b7d',
+  gold: '#f0c040', silver: '#b9bfcc', bronze: '#cd7f45',
+} as const
+
 // Sleep stages on the Sleep card (sky shades).
 export const sleepColors = { awake: '#3a4a6b', core: '#4f86b8', deep: '#6db8e8', rem: '#a6d8f5' } as const
```

- [ ] **Step 2: The badge**

Icons are already in `assets/badges/`.

`src/components/Badge.tsx` (new file):

```tsx
// RA-37: one badge = a white icon (light fill baked in) tinted with one colour + its number as text.
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native'
import type { Badge as BadgeDef, Family, Icon } from '../achievements/badges'
import { badgeColors, fonts } from '../utils/tokens'

// Where the number sits, in the icons' 512 px: centre y and the room it has across.
const ICONS: Record<Icon, { src: ImageSourcePropType; y: number; w: number }> = {
  medal:     { src: require('../../assets/badges/medal.png'),     y: 312, w: 262 },
  flame:     { src: require('../../assets/badges/flame.png'),     y: 362, w: 225 },
  trophy:    { src: require('../../assets/badges/trophy.png'),    y: 160, w: 270 },
  calendar:  { src: require('../../assets/badges/calendar.png'),  y: 332, w: 380 },
  road:      { src: require('../../assets/badges/road.png'),      y: 0,   w: 0 },
  stopwatch: { src: require('../../assets/badges/stopwatch.png'), y: 0,   w: 0 },
}
const FAMILY: Record<Family, string> = {
  distance: badgeColors.distance, longest: badgeColors.longest, week: badgeColors.week, month: badgeColors.month,
  total: badgeColors.total, monthKm: badgeColors.total,
}
/** Podium colour of a place (1–3). */
export const placeColor = (place: 1 | 2 | 3): string => [badgeColors.gold, badgeColors.silver, badgeColors.bronze][place - 1]

// Inter Bold: rough glyph widths in em
const em = (t: string) => [...t].reduce((n, c) => n + (c === '.' ? 0.3 : c === '1' ? 0.5 : 0.68), 0)

export function Badge({ badge, size, locked, color }: { badge: BadgeDef; size: number; locked?: boolean; color?: string }) {
  const icon = ICONS[badge.icon], k = size / 512
  const tint = locked ? badgeColors.locked : color ?? FAMILY[badge.family]
  const font = badge.mark ? Math.min(190, icon.w / em(badge.mark)) * k : 0
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${badge.name}${locked ? ', locked' : ''}`}>
      <Image source={icon.src} style={{ width: size, height: size, tintColor: tint }} />
      {!!badge.mark && (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[s.mark, { top: icon.y * k - font * 0.6, fontSize: font, lineHeight: font * 1.2, color: tint }]}
        >
          {badge.mark}
        </Text>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  mark: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: fonts.body, fontWeight: '700' },
})
```

- [ ] **Step 3: The page with all badges**

`app/achievements/index.tsx` (new file):

```tsx
// RA-37: all badges, grouped by family. Spec: docs/superpowers/specs/2026-12-15-achievements-design.md
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Family } from '../../src/achievements/badges'
import { useAchievements } from '../../src/achievements/useAchievements'
import { underText } from '../../src/achievements/words'
import { Badge } from '../../src/components/Badge'
import { useUnits } from '../../src/store/useProfileStore'
import { colors, fonts } from '../../src/utils/tokens'

const GROUPS: readonly [title: string, family: Family][] = [
  ['Distances', 'distance'], ['Longest run', 'longest'], ['Week streaks', 'week'], ['Month streaks', 'month'],
  ['Lifetime total', 'total'], ['Month total', 'monthKm'],
]

export default function AchievementsPage() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { list, earnedCount } = useAchievements()
  const units = useUnits()

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
        <Text style={s.iconText}>‹</Text>
      </TouchableOpacity>
      <Text style={s.title}>Achievements</Text>
      <Text style={s.sub}>{earnedCount} of {list.length} earned</Text>
      {GROUPS.map(([title, family]) => (
        <View key={family}>
          <Text style={s.section}>{title}</Text>
          <View style={s.grid}>
            {list.filter(x => x.badge.family === family).map(x => (
              <TouchableOpacity key={x.badge.key} style={s.cell} activeOpacity={0.7} onPress={() => router.push(`/achievements/${x.badge.key}`)}>
                <Badge badge={x.badge} size={64} locked={!x.earned} />
                <Text style={[s.name, !x.earned && { color: colors.textGhost }]} numberOfLines={1}>{x.badge.name}</Text>
                <Text style={s.value} numberOfLines={1}>{underText(x, units.dist)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  title:    { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },
  sub:      { fontFamily: fonts.body, fontSize: 12, color: colors.textDim, marginTop: 4 },
  section:  { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginTop: 24, marginBottom: 12 },
  grid:     { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  cell:     { width: '33.33%', alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  name:     { fontFamily: fonts.body, fontSize: 12, fontWeight: '600', color: colors.textPrimary, marginTop: 6 },
  value:    { fontFamily: fonts.mono, fontSize: 11, color: colors.textDim },
})
```

- [ ] **Step 4: One badge with its podium**

`app/achievements/[key].tsx` (new file):

```tsx
// RA-37: one badge — its value and the gold / silver / bronze podium. Each place opens its run (or the runs of its period).
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Place, Standing } from '../../src/achievements/badges'
import { useAchievements } from '../../src/achievements/useAchievements'
import { fmtValue, periodText, underText } from '../../src/achievements/words'
import { Badge, placeColor } from '../../src/components/Badge'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { fmtDateFull } from '../../src/utils/format'
import { colors, fonts } from '../../src/utils/tokens'
import type { DistUnit } from '../../src/utils/units'

const COLUMNS = [2, 1, 3] as const            // silver, gold, bronze from left to right
const HEIGHT = { 1: 120, 2: 84, 3: 60 } as const

export default function BadgePage() {
  const { key } = useLocalSearchParams<{ key: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const units = useUnits()
  const runs = useRunStore(s => s.runs)
  const st = useAchievements().byKey[key]
  if (!st) return <Redirect href="/achievements" />
  const { badge, earned } = st
  const first = earned && runs.find(r => r.id === earned.runId)

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
        <Text style={s.iconText}>‹</Text>
      </TouchableOpacity>
      <View style={s.hero}>
        <Badge badge={badge} size={150} locked={!earned} />
        <Text style={s.name}>{badge.name}</Text>
        <Text style={s.value}>{earned ? underText(st, units.dist) : badge.need}</Text>
      </View>

      {earned && badge.family !== 'total' && <Podium st={st} unit={units.dist} />}
      {earned && st.current != null && (
        <Text style={s.current}>{st.current > 0 ? `Current streak: ${fmtValue(badge, st.current, units.dist)}` : 'No streak running now'}</Text>
      )}
      {earned && first && (badge.family === 'distance' || badge.family === 'total') && (
        <TouchableOpacity style={s.first} activeOpacity={0.7} onPress={() => router.push(`/run/${first.id}`)}>
          <View style={{ flex: 1 }}>
            <Text style={s.firstLabel}>{badge.family === 'total' ? 'Reached' : 'First earned'} {fmtDateFull(earned.date)}</Text>
            <Text style={s.firstName} numberOfLines={1}>{first.name}</Text>
          </View>
          <Text style={s.chevron}>›</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

function Podium({ st, unit }: { st: Standing; unit: DistUnit }) {
  const router = useRouter()
  const runs = useRunStore(s => s.runs)
  const open = (p: Place) => ('runId' in p
    ? router.push(`/run/${p.runId}`)
    : router.push({ pathname: '/achievements/runs', params: { from: p.from, to: p.to } }))

  return (
    <View style={s.podium}>
      {COLUMNS.map(n => {
        const p: Place | undefined = st.podium[n - 1]
        const run = p && 'runId' in p ? runs.find(r => r.id === p.runId) : undefined
        return (
          <TouchableOpacity key={n} style={[s.col, !p && { opacity: 0.45 }]} disabled={!p} activeOpacity={0.7} onPress={() => p && open(p)}>
            <View style={s.stand}>
              <Badge badge={st.badge} size={64} locked={!p} color={placeColor(n)} />
              <View style={[s.step, { height: HEIGHT[n] }]}>
                <Text style={[s.place, { color: p ? placeColor(n) : colors.textGhost }]}>{n}</Text>
              </View>
            </View>
            <Text style={s.time}>{p ? fmtValue(st.badge, p.value, unit) : '—'}</Text>
            {p && <Text style={s.run} numberOfLines={3}>{'runId' in p ? run?.name : periodText(p)}</Text>}
            {run && <Text style={s.date}>{fmtDateFull(run.date)}</Text>}
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  hero:     { alignItems: 'center', gap: 6, marginTop: 10, marginBottom: 28 },
  name:     { fontFamily: fonts.body, fontSize: 23, fontWeight: '700', color: colors.textPrimary, marginTop: 12 },
  value:    { fontFamily: fonts.mono, fontSize: 15, color: colors.textSecondary, textAlign: 'center' },
  podium:   { flexDirection: 'row', gap: 8 },
  col:      { flex: 1, alignItems: 'center', gap: 4 },
  stand:    { height: 190, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' },  // badge 64 + tallest step 120: all on one floor
  step:     { alignSelf: 'stretch', backgroundColor: colors.bgElevated, borderRadius: 14, alignItems: 'center', paddingTop: 8, marginTop: 6 },
  place:    { fontFamily: fonts.body, fontSize: 26, fontWeight: '700' },
  time:     { fontFamily: fonts.mono, fontSize: 13, fontWeight: '600', color: colors.textPrimary, marginTop: 6 },
  run:      { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
  date:     { fontFamily: fonts.body, fontSize: 11, color: colors.textDim, textAlign: 'center' },
  current:  { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: 24 },
  first:      { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.bgSurface, borderRadius: 16, padding: 14, marginTop: 28 },
  firstLabel: { fontFamily: fonts.body, fontSize: 11, color: colors.textDim },
  firstName:  { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary, marginTop: 3 },
  chevron:    { fontSize: 18, color: colors.textGhost },
})
```

- [ ] **Step 5: The runs of a streak or month**

`app/achievements/runs.tsx` (new file):

```tsx
// RA-37: the runs of a streak or a month (a podium place that isn't one run).
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { periodText } from '../../src/achievements/words'
import { RunCard } from '../../src/components/RunCard'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { colors, fonts } from '../../src/utils/tokens'

export default function PeriodRuns() {
  const { from, to } = useLocalSearchParams<{ from: string; to: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const units = useUnits()
  const all = useRunStore(s => s.runs)
  const runs = all.filter(r => r.date >= from && r.date <= to)   // store order = newest first

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      data={runs}
      keyExtractor={r => r.id}
      renderItem={({ item }) => <RunCard run={item} unit={units.dist} />}
      ListHeaderComponent={
        <View style={s.head}>
          <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
            <Text style={s.iconText}>‹</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{periodText({ from, to })}</Text>
            <Text style={s.sub}>{runs.length} {runs.length === 1 ? 'run' : 'runs'}</Text>
          </View>
        </View>
      }
    />
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, gap: 10 },
  head:     { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  title:    { fontFamily: fonts.body, fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  sub:      { fontFamily: fonts.body, fontSize: 12, color: colors.textDim, marginTop: 2 },
})
```

- [ ] **Step 6: The row in More**

`app/(tabs)/more.tsx`:

```diff
@@ -4,4 +4,5 @@ import { Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity
 import { useFocusEffect, useRouter } from 'expo-router'
 import { SafeAreaView } from 'react-native-safe-area-context'
+import { useAchievements } from '../../src/achievements/useAchievements'
 import { signOut, deleteAccount } from '../../src/api/auth'
 import { clearAll, pendingCount } from '../../src/db/queries'
@@ -15,4 +16,5 @@ export default function More() {
   const profile = useProfileStore(s => s.profile)
   const units = useUnits()
+  const { earnedCount, list } = useAchievements()
   const name = [profile?.first_name, profile?.last_name].map(n => n?.trim()).filter(Boolean).join(' ')
   const initials = [profile?.first_name, profile?.last_name].map(n => n?.trim()[0] ?? '').join('').toUpperCase()
@@ -80,4 +82,9 @@ export default function More() {
         </TouchableOpacity>
 
+        <Group label="Progress">
+          <Row label="Achievements" icon={require('../../assets/badges/trophy.png')} value={`${earnedCount} of ${list.length}`}
+            onPress={() => router.push('/achievements')} />
+        </Group>
+
         <Group label="Training">
           <Row label="Heart-rate zones" icon={require('../../assets/heart-rate.png')}
```

- [ ] **Step 7: Type-check**

Run: `npx tsc --noEmit`
Expected: no output

---

### Task 6: Run card and run screen

**Files:** Modify `src/components/RunCard.tsx`, `app/run/[id].tsx`.

- [ ] **Step 1: Fill the card's reserved slot**

`src/components/RunCard.tsx`:

```diff
@@ -1,4 +1,5 @@
 import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
 import { useRouter } from 'expo-router'
+import { useAchievements } from '../achievements/useAchievements'
 import { useTypeMap } from '../store/useRunTypeStore'
 import { useEffectiveSubTypes } from '../subtypes/useSubTypes'
@@ -7,4 +8,5 @@ import type { Run } from '../types'
 import { fmtDate, fmtDistance, fmtDuration, fmtPace } from '../utils/format'
 import { colors, fonts, runTypeColor } from '../utils/tokens'
+import { Badge, placeColor } from './Badge'
 
 // Run row from the Strides Figma: type tile · name / date · type / distance · time · pace · achievements slot
@@ -23,4 +25,5 @@ export function RunCard({ run, unit, checked, onPress, disabled, extra }: {
   const typeColor = type ? runTypeColor(type.hue) : colors.textGhost
   const sub = label(useEffectiveSubTypes()[run.id] ?? null, unit)  // RA-42
+  const won = useAchievements().byRun[run.id] ?? []  // RA-37: best first
 
   return (
@@ -42,6 +45,8 @@ export function RunCard({ run, unit, checked, onPress, disabled, extra }: {
         {extra ? <Text style={s.extra}>{extra}</Text> : null}
       </View>
-      {/* Reserved for achievement badges earned on this run — RA-37 */}
-      <View style={s.achievements} />
+      <View style={s.achievements}>
+        {won.length > 0 && <Badge badge={won[0].badge} size={34} color={won[0].place ? placeColor(won[0].place) : undefined} />}
+        {won.length > 1 && <Text style={s.more}>+{won.length - 1}</Text>}
+      </View>
       {checked !== undefined && (
         <View style={[s.check, checked && s.checkOn]}>
@@ -62,5 +67,6 @@ const s = StyleSheet.create({
   meta:   { fontFamily: fonts.mono, fontSize: 10, fontWeight: '500', color: colors.textSecondary },
   extra:  { fontFamily: fonts.mono, fontSize: 10, fontWeight: '500', color: colors.lime },
-  achievements: { width: 44, alignSelf: 'stretch' },
+  achievements: { width: 44, alignItems: 'center', gap: 2 },
+  more:   { fontFamily: fonts.mono, fontSize: 10, fontWeight: '600', color: colors.textDim },
   cardChecked: { borderWidth: 1.5, borderColor: colors.lime },
   check:     { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderFocus, alignItems: 'center', justifyContent: 'center' },
```

- [ ] **Step 2: The Achievements section**

`app/run/[id].tsx`:

```diff
@@ -23,4 +23,7 @@ import { shownPace, shownStep } from '../../src/utils/step'
 import { distIn, parseDist, splitsIn, type DistUnit } from '../../src/utils/units'
 import { runInsights } from '../../src/runinsights/index'
+import { useAchievements } from '../../src/achievements/useAchievements'
+import { runBadgeText } from '../../src/achievements/words'
+import { Badge, placeColor } from '../../src/components/Badge'
 
 const SOURCE_LABEL: Record<string, string> = {
@@ -452,5 +455,5 @@ function CompareSheet({ run, visible, onClose }: { run: Run; visible: boolean; o
 
 export default function RunDetail() {
-  const { id } = useLocalSearchParams<{ id: string }>()
+  const { id, to } = useLocalSearchParams<{ id: string; to?: string }>()  // to: 'achievements' = scroll there (RA-37)
   const router = useRouter()
   const insets = useSafeAreaInsets()
@@ -469,4 +472,6 @@ export default function RunDetail() {
   const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
   const hrY = useRef(0)
+  const won = useAchievements().byRun[id] ?? []  // RA-37
+  const jumped = useRef(false)
 
   if (!run) {
@@ -547,4 +552,30 @@ export default function RunDetail() {
         </View>
 
+        {/* RA-37: the podium places this run holds now + the badges it earned */}
+        {won.length > 0 && (
+          <View
+            onLayout={e => {
+              if (to !== 'achievements' || jumped.current) return
+              jumped.current = true
+              scroll.current?.scrollTo({ y: e.nativeEvent.layout.y - 64, animated: true })  // 64: clear of the floating buttons
+            }}
+          >
+            <SectionTitle title="Achievements" />
+            <View style={s.wonCard}>
+              {won.map((w, i) => (
+                <TouchableOpacity key={w.badge.key} style={[s.wonRow, i > 0 && s.wonLine]} activeOpacity={0.7}
+                  onPress={() => router.push(`/achievements/${w.badge.key}`)}>
+                  <Badge badge={w.badge} size={44} color={w.place ? placeColor(w.place) : undefined} />
+                  <View style={{ flex: 1, gap: 3 }}>
+                    <Text style={s.wonName}>{w.badge.name}</Text>
+                    <Text style={s.wonText}>{runBadgeText(w, units.dist)}</Text>
+                  </View>
+                  <Text style={s.wonName}>›</Text>
+                </TouchableOpacity>
+              ))}
+            </View>
+          </View>
+        )}
+
         {/* splits — tap to open the full splits screen */}
         <TouchableOpacity activeOpacity={0.7} onPress={() => router.push(`/run/${run.id}/splits`)}>
@@ -662,4 +693,9 @@ const s = StyleSheet.create({
   limeText: { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.ink },
   factRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
+  wonCard:   { backgroundColor: colors.bgSurface, borderRadius: 18, paddingHorizontal: 14 },
+  wonRow:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
+  wonLine:   { borderTopWidth: 1, borderTopColor: colors.borderSubtle },
+  wonName:   { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
+  wonText:   { fontFamily: fonts.body, fontSize: 12, color: colors.textDim },
   factPlain: { backgroundColor: colors.bgSurface, borderRadius: 17, paddingVertical: 15, paddingHorizontal: 17 },
   factText:  { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no output

---

### Task 7: The full-screen moment

**Files:** Create `app/achievements/new.tsx`. Modify `app/_layout.tsx`, `app/(tabs)/_layout.tsx`.

- [ ] **Step 1: The screen**

`app/achievements/new.tsx` (new file):

```tsx
// RA-37: the full-screen moment. 1–2 achievements = one screen each; more = one summary. Opened by app/(tabs)/_layout.tsx.
import { useEffect, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { badgeOf } from '../../src/achievements/badges'
import { useAchievements, useNews } from '../../src/achievements/useAchievements'
import { momentText } from '../../src/achievements/words'
import { Badge } from '../../src/components/Badge'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { fmtDate, fmtDistance } from '../../src/utils/format'
import { buttons, colors, fonts } from '../../src/utils/tokens'

export default function NewAchievements() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const win = useWindowDimensions()
  const units = useUnits()
  const runs = useRunStore(s => s.runs)
  const { byKey } = useAchievements()
  const [moment] = useState(() => useNews.getState().moment)
  const [i, setI] = useState(0)
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'))
  // saved as seen once it is on screen, so a killed app doesn't show it twice
  useEffect(() => { if (moment) useNews.getState().opened(); else close() }, [])
  if (!moment) return null

  const item = moment.kind === 'items' ? moment.items[i] : null
  const runId = moment.kind === 'items' ? moment.items[i].runId : moment.runId
  const keys = moment.kind === 'items' ? [moment.items[i].key] : moment.keys.slice(0, 3)
  const run = runs.find(r => r.id === runId)
  const badges = keys.flatMap(k => badgeOf(k) ?? [])
  const size = Math.min(win.width, win.height) * 0.5

  // replace, not push: a page opened above a full-screen modal stays hidden behind it
  const see = () => {
    if (moment.kind === 'items') {
      const rest = moment.items.slice(i + 1)
      if (rest.length) useNews.setState({ moment: { kind: 'items', items: rest } })   // shown when the user is back on the tabs
      router.replace(`/achievements/${moment.items[i].key}`)
    } else if (run) router.replace({ pathname: '/run/[id]', params: { id: run.id, to: 'achievements' } })
    else router.replace('/achievements')
  }
  const next = () => (moment.kind === 'items' && i + 1 < moment.items.length ? setI(i + 1) : close())

  const title = item ? `New ${item.kind === 'new' ? 'badge' : 'best'}: ${badges[0]?.name}` : `You earned ${moment.kind === 'sum' ? moment.count : 0} achievements`
  const button = item ? (badges[0]?.family === 'total' ? 'See the badge' : 'See the podium') : run ? 'See them on the run' : 'See all achievements'

  return (
    <View style={[s.screen, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 }]}>
      <View style={s.mid}>
        <View style={s.fan}>{badges.map(b => <Badge key={b.key} badge={b} size={item ? size : size * 0.55} />)}</View>
        <Text style={s.title}>{title}</Text>
        {item && byKey[item.key] && <Text style={s.value}>{momentText(byKey[item.key], units.dist)}</Text>}
        {run && <Text style={s.run}>{run.name} · {fmtDate(run.date)} · {fmtDistance(run.distanceKm, units.dist)}</Text>}
      </View>
      <TouchableOpacity style={[buttons.primary, s.btn]} activeOpacity={0.82} onPress={see}>
        <Text style={[buttons.primaryText, { fontSize: 15 }]}>{button}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={s.skip} activeOpacity={0.7} onPress={next}><Text style={s.skipText}>Continue</Text></TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp, paddingHorizontal: 24 },
  mid:      { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  fan:      { flexDirection: 'row', alignItems: 'center', marginBottom: 22 },
  title:    { fontFamily: fonts.body, fontSize: 23, fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  value:    { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary, textAlign: 'center' },
  run:      { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, textAlign: 'center' },
  btn:      { paddingVertical: 15, borderRadius: 14 },
  skip:     { alignItems: 'center', paddingVertical: 16 },
  skipText: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
})
```

- [ ] **Step 2: Routes**

`app/_layout.tsx`:

```diff
@@ -50,4 +50,8 @@ export default function RootLayout() {
           <Stack.Screen name="insight-run/[key]" />
           <Stack.Screen name="insights-edit" />
+          <Stack.Screen name="achievements/index" />
+          <Stack.Screen name="achievements/[key]" />
+          <Stack.Screen name="achievements/runs" />
+          <Stack.Screen name="achievements/new" options={{ presentation: 'fullScreenModal' }} />
           <Stack.Screen name="shoes/index" />
           <Stack.Screen name="shoes/edit" options={{ presentation: 'modal' }} />
```

- [ ] **Step 3: Open it from the tabs**

`app/(tabs)/_layout.tsx`:

```diff
@@ -1,4 +1,6 @@
+import { useEffect } from 'react';
 import { Image, View, type ColorValue, type ImageSourcePropType } from 'react-native';
-import { Tabs } from 'expo-router';
+import { Tabs, useIsFocused, useRouter } from 'expo-router';
+import { useNews } from '../../src/achievements/useAchievements';
 import { colors, fonts } from '../../src/utils/tokens';
 
@@ -31,5 +33,18 @@ function HomeIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
 }
 
+// RA-37: show a waiting achievement once the tabs are in front and no sheet covers them.
+function useMoment() {
+  const focused = useIsFocused();
+  const router = useRouter();
+  const ready = useNews(s => s.moment !== null && !s.hold);
+  useEffect(() => {
+    if (!focused || !ready) return;
+    const t = setTimeout(() => router.push('/achievements/new'), 600);  // iOS drops a modal opened while another is still closing
+    return () => clearTimeout(t);
+  }, [focused, ready]);
+}
+
 export default function TabLayout() {
+  useMoment();
   return (
     <Tabs
```

- [ ] **Step 4: Type-check and run every check of this feature**

Run: `npx tsc --noEmit` → no output.
Run: `node src/healthkit/import.check.ts` → `import.check OK`
Run: `node src/db/sync.check.ts` → `sync.check: all passed`
Run: `node src/achievements/achievements.check.ts` → `achievements.check: all passed`

(`src/utils/compare.check.ts` already fails on this commit with a missing `.ts` in its import. It has nothing to do with this work.)

---

### Task 8: Docs, device test, commits

**Files:** Modify `architecture.md`, `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`.

- [ ] **Step 1: `CLAUDE.md`**, under Stack, after the Run insights line:

```md
- **Achievements (RA-37)** — `src/achievements/` pure (self-check `node src/achievements/achievements.check.ts`): 28 badges + podiums computed from the runs, nothing stored except `runs.bests` (fastest 5K … 50K stretch, measured at import in `src/healthkit/bests.ts`, backfill `bests_backfill_1`) and `profiles.badges_seen` (what was already celebrated). Screens use `useAchievements()`; the full-screen moment waits in `useNews` and opens from `app/(tabs)/_layout.tsx` (`hold` while a sheet covers the tabs). Badge numbers are always km; a changing value is written under the badge, never on it. See `architecture.md` → Achievements.
```

- [ ] **Step 2: `architecture.md`**: add an "Achievements" section with the data flow (samples → `throughMarks` → `bests` → `achievements()` → screens), the two new columns and their meaning, the order sync → import → backfill → `useNews.check()`, the rules for edited runs, ties and the unfinished week, and the new files in the file tree. SQLite version becomes 13.

- [ ] **Step 3: `FRONTEND_SPEC.md`**: add `badgeColors` to the token table, the Badge component (icon tint, number placement in 512 units), the page grid (3 per row, 64 px), the podium (steps 120 / 84 / 60 px, silver – gold – bronze), the moment (badge = half the shorter window side) and the run card slot (34 px badge, "+2").

- [ ] **Step 4: `docs/HANDOFF.md`**: RA-37 built, self-checks passing, device test open, and the migration Bar must run.

- [ ] **Step 5: Bar runs the migration** `supabase/migrations/2026-12-15-achievements.sql` in the Supabase SQL Editor, **before** opening the new code. Without the columns, new runs and the backfill are rejected by the cloud.

- [ ] **Step 6: Device test (Bar, `npx expo start --dev-client`)**
  1. First open: after the import one screen "You earned N achievements" → **See all achievements**. Close and reopen the app: it doesn't come back.
  2. 5K and 10K best times against Fitness or Strava for 3 runs.
  3. Every badge: the number sits inside the icon, also at 34 px on a run card.
  4. A distance, longest, streak, month and lifetime badge: podium, places, links. A locked badge says what is needed.
  5. A run with achievements: section under the insight card, rows open the badge.
  6. More → Achievements shows the same count as the page.
  7. Edit a run's time, check its place moves, then undo the edit.
  8. Switch to miles: the longest distance changes, badge names don't.
  9. A real new run: the moment comes up, **See the podium** opens the badge and back returns to the tabs.
  10. Filters open, app to the background and back: nothing pops up over the sheet.

- [ ] **Step 7: Commits**: show Bar the files and messages, wait for his OK, then commit:
  1. `docs: achievements design, mockups and plan (RA-37)` — the spec, `ra-37-mockups/`, this plan
  2. `feat: fastest 5K to 50K stretch of every run (RA-37)` — `bests.ts`, `mapWorkout.ts`, `import.check.ts`, `types/index.ts`
  3. `feat: store bests and badges_seen (RA-37)` — `supabase/`, `src/db/`, `src/utils/profile.ts`
  4. `feat: badges, podiums and news logic (RA-37)` — `badges.ts`, `news.ts`, `words.ts`, `achievements.check.ts`
  5. `feat: achievement screens, run card and full-screen moment (RA-37)` — the rest of `src/` and `app/`, `assets/badges/`
  6. `docs: achievements in architecture, frontend spec and handoff (RA-37)`

  Jira and the PR description come last: the RA-37 story is drafted for Bar's approval first, and the push waits for him.
