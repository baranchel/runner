# Run Screen (effort, notes, treadmill) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One "How it felt" card on the run screen (effort 1–10 and a note, edited in a sheet), and a treadmill in place of the map for indoor runs.

**Architecture:** Two new columns on `runs`: `rpe` (the user's) and `indoor` (from Apple Health); `notes` exists. Pure logic in `src/run/feel.ts`; the run store gets one action, `setFeel`. Friends and coaches get the values only through the existing server functions, which list their fields explicitly.

**Tech Stack:** Expo 58 / React Native 0.88, expo-router, Zustand, expo-sqlite, Supabase Postgres, Reanimated 4. No new package, no new build.

**Spec:** `docs/superpowers/specs/2026-12-25-run-screen-design.md` (approved 2026-12-25)

## Changed after the review

- The page is a `fullScreenModal`, not a sheet: a sheet follows a finger sliding down and would cancel the slide.
- `trainee_data()` leaves out `indoor` while the coach has no maps; it is the fourth function in the migration, tested in `routes.sql`.
- The big number and the chip stop growing at 1.3× text size; "Set all" on Home has the double-tap guard too.
- The page compares with the run as it was opened, so a sync meanwhile isn't undone by Save.

## Rules for whoever builds this

- Branch `feature/run-screen`. Check `.git/HEAD` first.
- **Don't commit.** Bar sees the split and the messages first (Task 8). No AI attribution in commits or the PR.
- No raw hex in screens: colours come from `src/utils/tokens.ts`. No all-caps labels.
- HealthKit is read-only. An import or backfill never writes `rpe` or `notes`.
- Self-checks are plain node: pure files import with the `.ts` ending.

## Files

| File | Job |
|---|---|
| Create `src/run/feel.ts`, `src/run/feel.check.ts` | Pure: the ten steps, position → step, note clean-up, what changed |
| Create `src/components/EffortSteps.tsx` | The control you slide or tap |
| Create `src/components/FeelCard.tsx` | Card on the run screen; `EffortLine` for the friend page |
| Create `src/components/Treadmill.tsx` | Symbol + word in place of a map |
| Create `app/run/[id]/feel.tsx` | The sheet |
| Create `supabase/migrations/2026-12-25-run-screen.sql` | Columns, share name, three functions |
| Modify `src/types/index.ts`, `src/db/{merge,queries,schema}.ts`, `src/store/useRunStore.ts` | Storage |
| Modify `src/healthkit/{mapWorkout,importRuns}.ts` | `indoor` at import, one backfill |
| Modify `src/friends/friends.ts`, `src/components/Person.tsx`, `supabase/schema.sql`, `supabase/tests/{friends,coach}.sql` | Sharing |
| Modify `app/run/[id].tsx`, `app/_layout.tsx`, `src/components/{RunCard,FriendRunCard}.tsx`, `app/friend-run/[owner]/[id].tsx`, `app/(tabs)/dashboard/index.tsx` | Screens |

---

### Task 1: Pure effort and note logic

**Files:** Create `src/run/feel.ts`, `src/run/feel.check.ts`. Modify `src/utils/tokens.ts`, `src/utils/tokens.check.ts`.

- [ ] **Step 1: Write the failing check** `src/run/feel.check.ts`

```ts
// Run: node src/run/feel.check.ts
import assert from 'node:assert/strict'
import { cleanNote, EFFORT, effortText, feelPatch, NOTE_MAX, stepAt, validRpe } from './feel.ts'

assert.equal(EFFORT.length, 10)
assert.equal(effortText(6), '6 of 10, Fairly hard')

// position in the control: step 10 is at the top, a finger outside it stays on the end step
assert.equal(stepAt(0, 240), 10)
assert.equal(stepAt(239, 240), 1)
assert.equal(stepAt(100, 240), 6)
assert.equal(stepAt(-50, 240), 10)
assert.equal(stepAt(900, 240), 1)

assert.deepEqual([null, 1, 10].map(validRpe), [true, true, true])
assert.deepEqual([0, 11, 5.5, NaN].map(validRpe), [false, false, false, false])

assert.equal(cleanNote('  legs heavy \n'), 'legs heavy')
assert.equal(cleanNote(' \n '), null)
assert.equal(cleanNote('x'.repeat(NOTE_MAX + 5))?.length, NOTE_MAX)

// only what changed is written; null clears
assert.deepEqual(feelPatch({ rpe: 6, notes: 'a' }, 6, 'a '), {})
assert.deepEqual(feelPatch({ rpe: 6, notes: 'a' }, null, 'a'), { rpe: null })
assert.deepEqual(feelPatch({ notes: null }, null, ''), {}, 'a run saved before has no rpe at all')
assert.deepEqual(feelPatch({ notes: null }, 3, 'b'), { rpe: 3, notes: 'b' })
assert.deepEqual(feelPatch({ rpe: 3, notes: 'b' }, 3, ' '), { notes: null })
console.log('feel.check: ok')
```

- [ ] **Step 2: Run it.** `node src/run/feel.check.ts` → fails: cannot find `feel.ts`.

- [ ] **Step 3: Write** `src/run/feel.ts`

```ts
// RA-79 / RA-80: how hard a run felt (1–10, `rpe`) and its note. Pure. Check: node src/run/feel.check.ts
// Not called "effort" in the data: steps already use that word for Fast / Steady / Easy.

/** Name and description of 1 … 10. */
export const EFFORT: readonly (readonly [name: string, say: string])[] = [
  ['Very easy', 'Like a walk'],
  ['Easy', 'I could go on all day'],
  ['Easy', 'Full sentences, no trouble'],
  ['Moderate', 'Breathing a bit deeper'],
  ['Moderate', 'Short sentences only'],
  ['Fairly hard', 'Working, but in control'],
  ['Hard', 'A few words at a time'],
  ['Very hard', 'Hard to keep going'],
  ['Extremely hard', 'Almost everything I had'],
  ['All out', 'Nothing left'],
]
export const NOTE_MAX = 1000

export const validRpe = (v: number | null): boolean => v === null || (Number.isInteger(v) && v >= 1 && v <= 10)
export const effortText = (rpe: number): string => `${rpe} of 10, ${EFFORT[rpe - 1][0]}`

/** The step under a finger `y` points from the top of the control: 10 at the top, 1 at the bottom. */
export const stepAt = (y: number, height: number): number => Math.max(1, Math.min(10, Math.ceil((height - y) / height * 10)))

/** Typed text → what is stored; nothing but spaces = no note. */
export const cleanNote = (text: string): string | null => text.trim().slice(0, NOTE_MAX) || null

export interface Feel { rpe?: number | null; notes?: string | null }
/** Only the fields that differ from what the run has. */
export function feelPatch(run: Feel, rpe: number | null, text: string): Feel {
  const notes = cleanNote(text)
  return {
    ...(rpe !== (run.rpe ?? null) ? { rpe } : {}),
    ...(notes !== cleanNote(run.notes ?? '') ? { notes } : {}),
  }
}
```

- [ ] **Step 4: Run it.** Expected: `feel.check: ok`.

- [ ] **Step 5: Colours.** Add to `src/utils/tokens.ts`, after `paceColors`:

```ts
// RA-79 how hard a run felt, 1 → 10. The number on it: effortInk().
export const effortColors = ['#7CCB8B', '#63BF76', '#8CC63F', '#D9CB2E', '#F5B921', '#F79A1F', '#F47B20', '#EE5A24', '#DD3A22', '#B71C2E'] as const
export const effortInk = (rpe: number): string => (rpe > 8 ? palette.onRunning : palette.ink)
```

In `src/utils/tokens.check.ts`, import `effortColors, effortInk` too and add to `pairs`:

```ts
  ...effortColors.map((c, i): [string, string, number, string] => [effortInk(i + 1), c, 3, 'number (20 pt semibold) on effort ' + (i + 1)]),
```

Run `node src/utils/tokens.check.ts` → `tokens.check: … contrast pairs pass`.

---

### Task 2: Storage on the phone

**Files:** Modify `src/types/index.ts`, `src/db/merge.ts`, `src/db/queries.ts`, `src/db/schema.ts`, `src/store/useRunStore.ts`. Test `src/db/sync.check.ts`.

- [ ] **Step 1: Write the failing checks.** In `src/db/sync.check.ts`, before `const src = …`:

```ts
// RA-79: the user's effort is never part of a HealthKit insert; RA-77: indoor is, and SQLite gives it back as 1 / 0
eq('rpe' in runToRow({ ...raw, rpe: 7 }), false, 'effort left out of the insert')
eq(rowToRun({ ...runToRow(raw), rpe: 7 }).rpe, 7, 'rpe → rpe')
eq(rowToRun(runToRow(raw)).rpe, null, 'missing rpe → null')
eq(runToRow({ ...raw, indoor: true }).indoor, true, 'indoor is inserted')
eq([1, 0, true, false, null, undefined].map(v => rowToRun({ ...runToRow(raw), indoor: v as boolean | null }).indoor),
  [true, false, true, false, null, null], 'indoor from SQLite and from the cloud')
```

After the `'badges_seen'` import tripwire:

```ts
eq(/\brpe\b/.test(src('../healthkit/importRuns.ts')), false, 'the import never writes the effort')
eq(/update'[^\n]*\bnotes\b/.test(src('../healthkit/importRuns.ts')), false, 'no backfill writes the notes')
eq(src('./queries.ts').includes("'rpe', 'indoor'"), true, 'rpe and indoor are synced runs columns')
eq(src('./schema.ts').includes("key = 'pulled:runs'"), true, 'runs are pulled again after the update')
```

- [ ] **Step 2: Run** `node src/db/sync.check.ts` → fails at `rpe → rpe`.

- [ ] **Step 3: Types.** In `Run` (`src/types/index.ts`), after `subType`:

```ts
  rpe?: number | null       // RA-79: how hard it felt, 1–10, set by the user; null / absent = not rated
  indoor?: boolean | null   // RA-77: Apple Health's indoor flag; null / absent = unknown, treated as outdoor
```

- [ ] **Step 4: Rows.** In `src/db/merge.ts`:

`RunRow`, after `sub_type`:

```ts
  rpe?: number | null         // RA-79: never in HealthKit inserts
  indoor?: boolean | null     // RA-77: HealthKit-derived
```

`rowToRun`, after `subType: r.sub_type ?? null,`:

```ts
    rpe: r.rpe ?? null,
    indoor: r.indoor == null ? null : Boolean(r.indoor),  // SQLite: 1 / 0
```

`runToRow`, after `weather: r.weather,`:

```ts
    indoor: r.indoor ?? null,
```

- [ ] **Step 5: Columns.** In `COLS.runs` (`src/db/queries.ts`) replace `'sub_type', 'weather'` with `'sub_type', 'rpe', 'indoor', 'weather'`.

In `src/db/schema.ts`, before the last line (`if (v < 16) …`):

```ts
// RA-79 how hard a run felt; RA-77 indoor. Pull the runs again: an older app version may have pulled one and dropped these two.
if (!hasColumn('runs', 'rpe')) db.execSync("ALTER TABLE runs ADD COLUMN rpe INTEGER; DELETE FROM sync_state WHERE key = 'pulled:runs';")
if (!hasColumn('runs', 'indoor')) db.execSync('ALTER TABLE runs ADD COLUMN indoor INTEGER;')
```

- [ ] **Step 6: Store.** In `src/store/useRunStore.ts` add `import { validRpe, type Feel } from '../run/feel'`. In `State`:

```ts
  /** RA-79 / RA-80: effort and note, only the fields given (null clears). Refuses an effort outside 1–10. */
  setFeel: (id: string, patch: Feel) => void
```

After `setSubType`:

```ts
  setFeel: (id, patch) => {
    if (Object.keys(patch).length === 0 || (patch.rpe !== undefined && !validRpe(patch.rpe))) return
    writeChange('runs', 'update', { id, ...patch })
    get().load()
    syncNow()
  },
```

- [ ] **Step 7: Run** `node src/db/sync.check.ts` (passes) and `npx tsc --noEmit` (no output).

---

### Task 3: Indoor runs from Apple Health

**Files:** Modify `src/healthkit/mapWorkout.ts`, `src/healthkit/importRuns.ts`. Test `src/healthkit/import.check.ts`.

- [ ] **Step 1: Failing check.** In `src/healthkit/import.check.ts`, after the weather checks (`eq(mapWorkout({ ...w, metadata: { HKWeatherTemperature: …`):

```ts
// RA-77: the metadata map is untyped, so 1 / 0 are taken too
eq([true, 1, false, 0, undefined, 'yes'].map(v => mapWorkout({ ...w, metadata: { HKIndoorWorkout: v } }, [], [], []).indoor),
  [true, true, false, false, null, null], 'indoor flag')
```

Run `node src/healthkit/import.check.ts` → fails at `indoor flag`.

- [ ] **Step 2: Map it.** In `mapWorkout.ts`, add `HKIndoorWorkout?: unknown` to `WorkoutInput['metadata']`. Above `mapWorkout`:

```ts
/** RA-77: null = the app that recorded the run didn't say. */
const indoor = (v: unknown): boolean | null => (v === true || v === 1 ? true : v === false || v === 0 ? false : null)
```

In the returned run, after `weather`:

```ts
    indoor: indoor(w.metadata.HKIndoorWorkout),
```

In `readWorkout` (`importRuns.ts`), inside `metadata`:

```ts
        HKIndoorWorkout: w.metadata?.HKIndoorWorkout,
```

Run the check again → passes.

- [ ] **Step 3: Backfill.** In `importRuns.ts`, after the `BESTS_…` constants:

```ts
const INDOOR_BACKFILL = 'indoor_backfill_1'  // RA-77: saved indoor runs were marked once
const INDOOR_TRIES_KEY = 'indoor_backfill_tries', INDOOR_TRIES = 3
```

In `changeRunsFrom`, on the line after the `BESTS_BACKFILL` reset:

```ts
  setMeta(INDOOR_BACKFILL, ''); setMeta(INDOOR_TRIES_KEY, '')
```

In `run()`, after the `MILE_BACKFILL` line:

```ts
  if (!getMeta(INDOOR_BACKFILL)) backfillIndoor(stale).catch(e => console.warn('[healthkit] indoor backfill failed', e))
```

After `backfillBests`:

```ts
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
```

Export `indoor` from `mapWorkout.ts` (`export const indoor = …`) and add it to the import from `./mapWorkout`.

- [ ] **Step 4: Run** `node src/healthkit/import.check.ts`, `node src/db/sync.check.ts`, `npx tsc --noEmit`. All pass.

---

### Task 4: Sharing (server and app)

**Files:** Modify `supabase/schema.sql`, `supabase/tests/friends.sql`, `supabase/tests/coach.sql`, `src/friends/friends.ts`, `src/components/Person.tsx`. Create the migration. Test `src/friends/friends.check.ts`.

- [ ] **Step 1: SQL tests first.** `supabase/tests/friends.sql`:
  - In the `insert … r1`, change `weather, edits)` to `weather, rpe, indoor, edits)` and the values `'{"tempC":20,"humidity":50}', '{"distanceKm":10.5,"maxHr":null}'` to `'{"tempC":20,"humidity":50}', 7, true, '{"distanceKm":10.5,"maxHr":null}'`.
  - Feed keys: `basics || array['route']` → `basics || array['route', 'indoor']`.
  - In the loop: `('route', array['route'])` → `('route', array['indoor', 'route'])`, and `('notes', array['notes'])` → `('notes', array['notes']), ('effort', array['rpe'])`.

  `supabase/tests/coach.sql`:
  - The same change to the `insert … r1` (its edits value is `'{"distanceKm":10.5,"maxHr":null,"name":"Easy one"}'`).
  - After the `'every running field'` assert: `assert (run ->> 'rpe')::int = 7 and (run ->> 'indoor')::boolean, 'effort and indoor';`
  - In the run fields list: `'id', 'max_hr'` → `'id', 'indoor', 'max_hr'`, and `'notes', 'segments'` → `'notes', 'rpe', 'segments'`.

- [ ] **Step 2: `supabase/schema.sql`.**
  - `runs`, after `sub_type`:

```sql
  rpe            smallint check (rpe between 1 and 10),  -- RA-79: how hard it felt, set by the user; null = not rated
  indoor         boolean,          -- RA-77: Apple Health's indoor flag; null = unknown
```

  - Both checks on `friendships`: `'notes', 'shoe']` → `'notes', 'effort', 'shoe']`.
  - `private.shared_run()`: replace the `'route'` line and add one after the `'notes'` line:

```sql
    || case when 'route' = any(shares) then jsonb_build_object('route', private.route_line(r.user_id, r.id), 'indoor', r.indoor) else '{}' end
```

```sql
    || case when 'effort' = any(shares) then jsonb_build_object('rpe', r.rpe) else '{}' end
```

  - `public.friend_feed()`: its `'route'` line becomes

```sql
    || case when 'route' = any(x.shares) then jsonb_build_object('route', private.route_line((x.run).user_id, x.id), 'indoor', (x.run).indoor) else '{}' end
```

  - `private.coached_run()`: `'source', r.source, 'notes', r.notes,` → `'source', r.source, 'notes', r.notes, 'rpe', r.rpe, 'indoor', r.indoor,`.

- [ ] **Step 3: Migration.** The three functions are copied from `schema.sql`, so the two can't differ. In Git Bash:

```bash
node - <<'EOF'
const fs = require('fs')
const schema = fs.readFileSync('supabase/schema.sql', 'utf8').replace(/\r\n/g, '\n')
const fn = name => {
  const from = schema.indexOf(`create function ${name}(`), to = schema.indexOf('\n$$;', from)
  if (from < 0 || to < 0) throw new Error(name)
  return schema.slice(from, to + 4).replace('create function', 'create or replace function')
}
const names = "array['route', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'effort', 'shoe']"
fs.writeFileSync('supabase/migrations/2026-12-25-run-screen.sql', `-- Run screen: how hard a run felt (rpe), indoor runs, and the sharing name 'effort'.
-- Run once in the Supabase SQL Editor BEFORE the app update, then the five files in supabase/tests.
begin;

alter table public.runs
  add column rpe smallint check (rpe between 1 and 10),
  add column indoor boolean;

alter table public.friendships
  drop constraint friendships_requester_shares_check,
  drop constraint friendships_addressee_shares_check,
  add constraint friendships_requester_shares_check check (requester_shares <@ ${names}),
  add constraint friendships_addressee_shares_check check (addressee_shares <@ ${names});

${['private.shared_run', 'public.friend_feed', 'private.coached_run', 'public.trainee_data'].map(fn).join('\n\n')}

commit;
`)
EOF
```

Open the file and read it: four whole functions, each ending in `$$;`, each with the new fields. `create or replace` keeps the grants.

- [ ] **Step 4: Run the SQL.** In a scratch folder outside the repo, install `@electric-sql/pglite` and run `schema.sql` plus the five tests, once on a fresh schema and once on the old schema (`git show HEAD:supabase/schema.sql`) plus the migration. pglite has no Supabase `auth` or `storage`: stub `auth.users`, `auth.uid()`, the roles `anon` / `authenticated`, and leave out the storage lines. Expected: no error in either.

- [ ] **Step 5: App side, check first.** In `src/friends/friends.check.ts`, after the `toggleShare` lines:

```ts
eq(toggleShare(['shoe', 'notes'], 'effort'), ['notes', 'effort', 'shoe'], 'effort is its own switch')
eq(sharesText(['effort']), 'date, distance, time, pace, effort', 'effort by name')
```

Run it → fails. Then in `src/friends/friends.ts`: `SHARES` gets `'effort'` between `'notes'` and `'shoe'`; `SHARE_LABEL` gets `effort: 'Effort',`; `FeedItem` gets

```ts
  indoor?: boolean | null  // RA-77: comes with the route share, because the treadmill takes the map's place
```

and `FriendRun` gets `rpe?: number | null` next to `notes`. Run it → passes.

- [ ] **Step 6:** In `COACH_SEES` (`src/components/Person.tsx`) change `heart rate, notes, shoe.` to `heart rate, how hard it felt, notes, shoe.`

---

### Task 5: Treadmill in place of the map

**Files:** Create `src/components/Treadmill.tsx`. Modify `RunCard.tsx`, `FriendRunCard.tsx`, `app/run/[id].tsx`, `app/friend-run/[owner]/[id].tsx`.

- [ ] **Step 1: Write** `src/components/Treadmill.tsx`

```tsx
// RA-77: takes the map's place on an indoor run. The Watch marks every "Indoor Run" the same way, so an indoor track says it too.
import { Platform, StyleSheet, Text, View } from 'react-native'
import { font, palette } from '../utils/tokens'
import { Icon } from './Icon'

// Apple added the treadmill symbol with iOS 18; an unknown symbol draws nothing.
const SYMBOL = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 18 ? 'figure.run.treadmill' : 'figure.run'

/** No `width` = as wide as its place. */
export function Treadmill({ width, height, radius = 10 }: { width?: number; height: number; radius?: number }) {
  return (
    <View style={[s.tile, { width, height, borderRadius: radius }]} accessible accessibilityLabel="Treadmill">
      <Icon name={SYMBOL} size={28} color={palette.inkSecondary} />
      {/* 84 pt on a run card: "Treadmill" is about 60 pt at 13 pt */}
      <Text style={font.caption} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Treadmill</Text>
    </View>
  )
}

const s = StyleSheet.create({
  tile: { backgroundColor: palette.fillSoft, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6 },
})
```

- [ ] **Step 2: `RunCard.tsx`.** Import `Treadmill`. After `const { route, picture } = …`: `const treadmill = maps && !route && run.indoor === true`. Replace the `<RouteMap … />` line:

```tsx
          {treadmill ? <Treadmill width={MAP} height={MAP} />
            : <RouteMap runId={picture} route={route} color={typeColor} width={MAP} height={MAP} />}
```

In `accessibilityLabel`, after `fmtDate(run.date),` add `treadmill && 'Treadmill',`.

- [ ] **Step 3: `FriendRunCard.tsx`.** Import `Treadmill`. After the `{route && <WideMap … />}` line:

```tsx
      {!route && item.indoor && <Treadmill height={100} />}
```

- [ ] **Step 4: Run screen.** In `RunMapCard` (`app/run/[id].tsx`), take `maps` from `useRunSource()` too and replace the `return`:

```tsx
  if (!route) return maps && run.indoor ? <Treadmill height={100} radius={14} /> : null
  return <MapCard picture={picture} route={route} color={color} place={place} onPress={() => router.push(`${base}/${run.id}/map`)} />
```

On the grey page the tile must be white like a card: give `Treadmill` a prop `card?: boolean` that sets `backgroundColor: palette.card`, and pass `card` here and in Step 5.

```tsx
export function Treadmill({ width, height, radius = 10, card }: { width?: number; height: number; radius?: number; card?: boolean }) {
  return (
    <View style={[s.tile, card && { backgroundColor: palette.card }, { width, height, borderRadius: radius }]} accessible accessibilityLabel="Treadmill">
```

- [ ] **Step 5: Friend's run page.** In `Details`, after the `{route && (<MapCard … />)}` block:

```tsx
      {!route && run.indoor && <Treadmill height={100} radius={14} card />}
```

- [ ] **Step 6:** `npx tsc --noEmit` → no output.

---

### Task 6: Card, sheet and control

**Files:** Create `src/components/EffortSteps.tsx`, `src/components/FeelCard.tsx`, `app/run/[id]/feel.tsx`. Modify `app/_layout.tsx`, `app/run/[id].tsx`, `app/friend-run/[owner]/[id].tsx`.

- [ ] **Step 1: Write** `src/components/EffortSteps.tsx`

```tsx
// RA-79: ten steps to slide over or tap, 1 at the bottom. `onHold`: while a finger is on it the page around must not scroll.
import { useRef } from 'react'
import { PanResponder, StyleSheet, Text, View } from 'react-native'
import Animated, { Keyframe } from 'react-native-reanimated'
import { EFFORT, effortText, stepAt } from '../run/feel'
import { effortColors, font, palette } from '../utils/tokens'

const H = 240
const STEPS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
// `entering` animations are skipped by iOS with Reduce Motion: the number is just there
const pop = new Keyframe({ 0: { transform: [{ scale: 0.75 }] }, 60: { transform: [{ scale: 1.08 }] }, 100: { transform: [{ scale: 1 }] } }).duration(260)

export function EffortSteps({ value, onChange, onHold }: { value: number | null; onChange: (v: number) => void; onHold: (on: boolean) => void }) {
  const touched = useRef(false)   // a saved value stands still when the sheet opens
  const now = useRef({ value, onChange, onHold })
  now.current = { value, onChange, onHold }   // the responder is made once; this keeps it on the current props
  const go = (v: number) => {
    if (v === now.current.value) return
    touched.current = true
    now.current.onChange(v)
  }
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => { now.current.onHold(true); go(stepAt(e.nativeEvent.locationY, H)) },
    onPanResponderMove: e => go(stepAt(e.nativeEvent.locationY, H)),
    onPanResponderRelease: () => now.current.onHold(false),
    onPanResponderTerminate: () => now.current.onHold(false),
  })).current

  return (
    <View
      style={s.row}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Effort"
      accessibilityValue={{ text: value ? effortText(value) : 'Not set' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => go(Math.max(1, Math.min(10, (value ?? 0) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
    >
      <View style={s.steps} {...pan.panHandlers}>
        {/* no touches on the steps themselves: locationY must be measured from the top of the whole control */}
        {STEPS.map(n => (
          <Animated.View key={n} pointerEvents="none" style={[s.step, {
            width: `${46 + (n - 1) * 6}%`,
            backgroundColor: value && n <= value ? effortColors[value - 1] : palette.fill,
            transitionProperty: 'backgroundColor', transitionDuration: 200,
          }]} />
        ))}
      </View>
      <View style={s.text}>
        {value ? (
          <>
            <Animated.Text key={value} entering={touched.current ? pop : undefined} style={s.number}>{value}</Animated.Text>
            <Text style={font.section}>{EFFORT[value - 1][0]}</Text>
            <Text style={font.support}>{EFFORT[value - 1][1]}</Text>
          </>
        ) : <Text style={font.support}>Slide or tap a step</Text>}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center', gap: 20 },
  steps:  { width: 112, height: H, gap: 4 },
  step:   { flex: 1, borderRadius: 7 },
  text:   { flex: 1, gap: 4 },
  number: { ...font.hero, fontSize: 64, lineHeight: 72, alignSelf: 'flex-start' },
})
```

- [ ] **Step 2: Write** `src/components/FeelCard.tsx`

```tsx
// RA-79 / RA-80: how a run felt, on the run screen. Own run: tap → the sheet. A trainee's: read-only, and no card when empty.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { EFFORT, effortText } from '../run/feel'
import type { Run } from '../types'
import { effortColors, effortInk, font, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { Chevron } from './ui'

/** Number on its colour, name, description. */
export function EffortLine({ rpe }: { rpe: number }) {
  return (
    <View style={s.line} accessible accessibilityLabel={`Effort ${effortText(rpe)}`}>
      <View style={[s.chip, { backgroundColor: effortColors[rpe - 1] }]}><Text style={[font.stat, { color: effortInk(rpe) }]}>{rpe}</Text></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={font.bodyStrong}>{EFFORT[rpe - 1][0]}</Text>
        <Text style={font.caption}>{EFFORT[rpe - 1][1]}</Text>
      </View>
    </View>
  )
}

/** onEdit missing = read-only. */
export function FeelCard({ run, onEdit }: { run: Run; onEdit?: () => void }) {
  if (run.rpe == null && !run.notes) {
    return onEdit ? (
      <TouchableOpacity style={[s.card, s.empty]} activeOpacity={0.7} onPress={onEdit} accessibilityRole="button">
        <Icon name="plus" size={20} color={palette.runningStrong} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={font.bodyStrong}>How did it feel?</Text>
          <Text style={font.caption}>Add effort and notes</Text>
        </View>
        <Chevron />
      </TouchableOpacity>
    ) : null
  }
  const body = (
    <>
      <View style={s.head}>
        <Text style={font.section}>How it felt</Text>
        {onEdit && <Text style={font.link}>Edit</Text>}
      </View>
      {run.rpe != null && <EffortLine rpe={run.rpe} />}
      {run.rpe != null && run.notes ? <View style={shape.divider} /> : null}
      {run.notes ? <Text style={font.body}>{run.notes}</Text> : null}
    </>
  )
  if (!onEdit) return <View style={s.card}>{body}</View>
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.7} onPress={onEdit} accessibilityRole="button" accessibilityHint="Edits effort and notes"
      accessibilityLabel={['How it felt', run.rpe != null && `Effort ${effortText(run.rpe)}`, run.notes].filter(Boolean).join('. ')}>
      {body}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  card:  { ...shape.card, gap: 12 },
  empty: { flexDirection: 'row', alignItems: 'center' },
  head:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  line:  { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chip:  { minWidth: 44, height: 44, borderRadius: 22, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
})
```

- [ ] **Step 3: Write** `app/run/[id]/feel.tsx`

```tsx
// RA-79 / RA-80: how hard the run felt and a note. Saves only what changed.
import { useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EffortSteps } from '../../../src/components/EffortSteps'
import { feelPatch, NOTE_MAX } from '../../../src/run/feel'
import { useCoachStore } from '../../../src/store/useCoachStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { buttons, font, palette, shape } from '../../../src/utils/tokens'

export default function FeelSheet() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const setFeel = useRunStore(s => s.setFeel)
  const coached = useCoachStore(s => (s.home?.coaches.length ?? 0) > 0)   // in memory only: unknown offline after a fresh start
  const [rpe, setRpe] = useState(run?.rpe ?? null)
  const [text, setText] = useState(run?.notes ?? '')
  const [holding, setHolding] = useState(false)

  const patch = run ? feelPatch(run, rpe, text) : {}
  const cancel = () => {
    if (Object.keys(patch).length === 0) return router.back()
    Alert.alert('Discard changes?', undefined, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ])
  }

  return (
    <View style={shape.screen}>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button onPress={cancel}>Cancel</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button variant="done" disabled={!run} onPress={() => { if (run) setFeel(run.id, patch); router.back() }}>Save</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <ScrollView scrollEnabled={!holding} contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
        <View style={s.card}>
          <View style={s.head}>
            <Text style={font.section} accessibilityRole="header">How hard was it?</Text>
            {rpe != null && (
              <TouchableOpacity style={buttons.link} hitSlop={10} onPress={() => setRpe(null)} accessibilityRole="button" accessibilityLabel="Clear effort">
                <Text style={buttons.linkText}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>
          <EffortSteps value={rpe} onChange={setRpe} onHold={setHolding} />
        </View>
        <View style={s.card}>
          <Text style={font.section} accessibilityRole="header">Notes</Text>
          <TextInput style={[shape.fieldInCard, s.note]} value={text} onChangeText={setText} multiline maxLength={NOTE_MAX} scrollEnabled={false}
            placeholder="How did it go?" placeholderTextColor={palette.inkTertiary} accessibilityLabel="Notes" />
          {coached && <Text style={font.caption}>Your coach can see your effort and notes.</Text>}
        </View>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  body: { padding: 16, gap: 12 },
  card: { ...shape.card, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
  note: { minHeight: 120, textAlignVertical: 'top' },
})
```

- [ ] **Step 4: Register it.** In `app/_layout.tsx`, after the `run/[id]/sub-type` line:

```tsx
          {/* no swipe down: it is the same movement as sliding the effort, and would lose the note */}
          <Stack.Screen name="run/[id]/feel" options={{ ...sheet('How it felt'), gestureEnabled: false }} />
```

- [ ] **Step 5: Run screen.** In `app/run/[id].tsx` import `FeelCard` and `Treadmill`; between `<Hero … />` and `<StatGrid … />`:

```tsx
          <FeelCard run={run} onEdit={readOnly ? undefined : () => router.push(`/run/${run.id}/feel`)} />
```

In `EditRunModal`: `'Time must be m:ss or h:mm:ss'` → `'Time must be min:sec or h:min:sec'`.

- [ ] **Step 6: Friend's run page.** Import `EffortLine`; before the Notes line in `Details`:

```tsx
      {run.rpe != null && <Section title="How it felt"><View style={shape.card}><EffortLine rpe={run.rpe} /></View></Section>}
```

- [ ] **Step 7:** `npx tsc --noEmit` → no output.

---

### Task 7: "How hard was it?" on Home

**Files:** Modify `NewRunCard` in `app/(tabs)/dashboard/index.tsx`.

- [ ] **Step 1: State.** After `confirmId`:

```tsx
  // RA-79 last step: the run to rate. Screen state only: gone after an answer or a restart; the run screen still offers it.
  const [feelId, setFeelId] = useState<string | null>(null)
```

- [ ] **Step 2: Guard first.** Move the `tooSoon` function up, directly under `const lastChoice = useRef(0)`; the sub-type step and the new step need it.

- [ ] **Step 3: Sub-type step.** Its Confirm and Skip now lead to a step whose buttons sit in the same place, so both note the tap:

```tsx
onPress={() => { lastChoice.current = Date.now(); setSubType(confirmRun.id, sub); setConfirmId(null) }}
```

```tsx
onPress={() => { lastChoice.current = Date.now(); setConfirmId(null) }}
```

- [ ] **Step 4: The step itself.** Between the sub-type step and `if (!run) return null`:

```tsx
  // already rated meanwhile (on the run screen) → nothing to ask
  const feelRun = feelId ? runs.find(r => r.id === feelId && r.rpe == null) : undefined
  if (feelRun) {
    return (
      <View style={s.newRun}>
        <NewRunHead />
        <Text style={font.bodyStrong} numberOfLines={1}>{feelRun.name}</Text>
        <Text style={font.support}>How hard was it?</Text>
        <View style={s.newRunActions}>
          <TouchableOpacity style={buttons.primary} hitSlop={4} onPress={() => { if (tooSoon()) return; setFeelId(null); router.push(`/run/${feelRun.id}/feel`) }}>
            <Text style={buttons.primaryText}>Rate</Text>
          </TouchableOpacity>
          <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => { if (!tooSoon()) setFeelId(null) }}>
            <Text style={buttons.linkText}>Skip</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }
```

- [ ] **Step 5: Start it** wherever a type is set. Add `setFeelId(run.id)` right after `setType([run.id], typeId)` in `choose`, `confirm` and `editBlocks`. "Set all" goes through the Runs list and stays as it is.

- [ ] **Step 6:** `npx tsc --noEmit` → no output.

---

### Task 8: Docs, checks, review, phone

- [ ] **Step 1: Docs.**
  - `architecture.md`: `rpe`, `indoor` in Data Model; Sharing groups + `effort` and "indoor comes with route"; HealthKit import + `indoor_backfill_1`; a short section "How it felt (RA-79, RA-80)".
  - `FRONTEND_SPEC.md`: Home (the new step), Run (card, sheet, treadmill), Tokens (`effortColors`).
  - `CLAUDE.md`: one Stack bullet; `rpe` in the list of fields a HealthKit sync must never overwrite.
  - `docs/HANDOFF.md`: task written as merged, with the migration, the checks and what Bar still has to test; RA-33 note on free text between users (spec §9).
- [ ] **Step 2: All checks** (Git Bash): `for f in $(git ls-files -co --exclude-standard 'src/*.check.ts'); do node "$f" > /dev/null || echo "FAILED $f"; done` → prints nothing. Then `npx tsc --noEmit`, and `npx expo export --platform ios --output-dir "$(mktemp -d)"` → bundle builds.
- [ ] **Step 3: Independent review** of the whole diff against the spec: privacy (a friend without the switch), sync (nothing of the user's overwritten), touch handling in the sheet. Fix what it finds, run Step 2 again.
- [ ] **Step 4: Commits.** Show Bar this split and wait for his OK:
  1. `feat: store how hard a run felt and whether it was indoors` (types, db, store, feel.ts, tokens, checks)
  2. `feat: read indoor runs from Apple Health`
  3. `feat: share effort and treadmill with friends and coaches` (schema, migration, SQL tests, friends.ts, Person)
  4. `feat: treadmill in place of the map`
  5. `feat: rate a run and write notes`
  6. `feat: ask how hard a new run was on Home`
  7. `docs: run screen`
- [ ] **Step 5: Bar, in this order.**
  1. Run `supabase/migrations/2026-12-25-run-screen.sql` in the SQL Editor. **First**: a change sent to a missing column is marked failed for good.
  2. Run the five files in `supabase/tests` (no error = passed).
  3. `eas update --branch preview --environment preview --message "Effort, notes, treadmill"`
- [ ] **Step 6: Phone test.**
  1. Rate a run by sliding and by tapping; the page doesn't scroll meanwhile.
  2. Change it, clear it, Cancel with and without changes; swiping down doesn't close the sheet.
  3. Write a note in flight mode, go online, see it in Supabase; find a word of it in Search.
  4. A long note with the keyboard open: the last line stays visible.
  5. An old treadmill run shows the treadmill on its card and screen; an outdoor run without GPS doesn't.
  6. New run on Home: Confirm → Rate, and Confirm → Skip; a double tap on Confirm doesn't open the sheet.
  7. Coach's phone: effort, note and treadmill, no Edit. Friend: effort only after the switch, treadmill only with Map.
  8. Reduce Motion on; VoiceOver changes the effort with a swipe up or down.
- [ ] **Step 7:** Push and PR description only when Bar says so. Jira statuses (RA-77, RA-79, RA-80) after his OK.
