# Plain Work Effort Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A sub-type work step is plain **Work** unless the user sets Fast / Steady / Easy; the app guesses efforts only on Fartlek runs; saved non-Fartlek sub-types are cleaned once.

**Architecture:** New `Effort` value `'work'`. `plain()` turns F/S/E into `work` (Rest kept). `detect()` gets a `fartlek` flag and returns `plain()` of its guess unless the run's type is named "Fartlek". The one-time clean-up is a Supabase SQL migration (not an app backfill): it runs once for the account, bumps `updated_at`, and the phone pulls the cleaned rows — an in-app flag would live in `sync_state`, which logout wipes, so it would re-run on every login and wipe efforts the user set by hand afterwards.

**Tech Stack:** TypeScript (pure modules + `node` self-checks), Expo Router screens, Zustand, Supabase Postgres (jsonb).

**Spec:** `docs/superpowers/specs/2026-12-09-plain-work-effort-design.md` (section 4 changes from "backfill flag" to "SQL migration" — see Task 4).

**Branch:** `bug-fixes`. Bar runs all git commands; the "Commit" steps list what to commit.

---

## File map

- `src/types/index.ts` — `Effort` gets `'work'`.
- `src/subtypes/subtypes.ts` — labels/initials for `work`, builders make `work`, `tabFor`, `plain()`, `isFartlek()`, `fartlekIds()`, `detect(…, fartlek)`, `effectiveAll(runs, fartlek)`.
- `src/subtypes/subtypes.check.ts` — new cases; update cases whose builders now give `work`.
- `src/subtypes/useSubTypes.ts` — pass Fartlek type ids; cache also on types.
- `app/(tabs)/dashboard.tsx` — New run card passes the suggested type's Fartlek flag to `detect()`.
- `app/run/[id]/sub-type.tsx` — Builder defaults to Work; effort chips show Work first.
- `src/utils/segFilter.check.ts` — `work` gives no effort pills.
- `supabase/migrations/2026-12-09-plain-work-effort.sql` — one-time clean-up.
- `CLAUDE.md`, `architecture.md`, `docs/HANDOFF.md`, spec section 4 — docs.

---

### Task 1: `work` effort, `plain()`, builders, labels, `tabFor`

**Files:**
- Modify: `src/types/index.ts:27`
- Modify: `src/subtypes/subtypes.ts:10-24, 56-74, 279-285`
- Test: `src/subtypes/subtypes.check.ts`

- [ ] **Step 1: Write the failing checks** — append before the final `console.log` in `src/subtypes/subtypes.check.ts`, and add `plain, isFartlek, fartlekIds` to its import from `./subtypes.ts`:

```ts
// ─── plain Work effort (2026-12-09): F / S / E only on Fartlek or when the user sets them ───
const mixedFS: SubType = { blocks: [{ reps: 3, steps: [{ km: 0.8, effort: 'fast' }, { sec: 90, effort: 'rest' }, { km: 0.4, effort: 'steady' }] }] }
eq(plain(mixedFS), { blocks: [{ reps: 3, steps: [{ km: 0.8, effort: 'work' }, { sec: 90, effort: 'rest' }, { km: 0.4, effort: 'work' }] }] }, 'plain: F/S/E → work, rest kept')
eq(plain(plain(mixedFS)), plain(mixedFS), 'plain: idempotent')
eq(plain(NONE), NONE, 'plain: None stays None')
eq(label(plain(mixedFS)), '3 × (800–400 m / 90 s)', 'plain mixed reps read without letters')
eq(label({ blocks: [{ reps: 1, steps: [{ sec: 120, effort: 'work' }, { sec: 60, effort: 'easy' }] }] }), '2′ / 1′ E', 'work next to a hand-set effort: no stray space')
eq(repsSub(6, { km: 0.8 }, undefined, 90).blocks[0].steps[0].effort, 'work', 'Reps form builds work')
eq(singleSub({ km: 10 }).blocks[0].steps[0].effort, 'work', 'Single form builds work')
eq([tabFor(repsSub(6, { km: 0.8 }, undefined, 90)), tabFor(singleSub({ km: 10 }))], ['reps', 'single'], 'tabFor: work reps / single')
eq([tabFor({ blocks: [{ reps: 6, steps: [{ km: 0.8, effort: 'fast' }, { sec: 90, effort: 'rest' }] }] }),
    tabFor({ blocks: [{ reps: 1, steps: [{ km: 10, effort: 'steady' }] }] })], ['reps', 'single'], 'tabFor: old fast reps / steady single keep their tab')
eq([isFartlek('Fartlek'), isFartlek(' fartlek '), isFartlek('Interval'), isFartlek(undefined)], [true, true, false, false], 'isFartlek by name')
eq([...fartlekIds([{ id: 'a', name: 'Fartlek' }, { id: 'b', name: 'Interval' }])], ['a'], 'fartlekIds')
```

- [ ] **Step 2: Run to verify it fails**

Run: `node src/subtypes/subtypes.check.ts`
Expected: FAIL — `plain` / `isFartlek` / `fartlekIds` are not exported.

- [ ] **Step 3: Implement**

`src/types/index.ts:27`:
```ts
export type Effort = 'work' | 'fast' | 'steady' | 'easy' | 'rest'  // work = a work step with no intensity (default; F/S/E only on Fartlek or set by hand)
```

`src/subtypes/subtypes.ts` — replace lines 10–12:
```ts
export const EFFORTS: Effort[] = ['work', 'fast', 'steady', 'easy', 'rest']  // the sheet's chips, Work first
export const EFFORT_LABEL: Record<Effort, string> = { work: 'Work', fast: 'Fast', steady: 'Steady', easy: 'Easy', rest: 'Rest' }
const INITIAL: Record<Effort, string> = { work: '', fast: 'F', steady: 'S', easy: 'E', rest: '' }
```

Replace the builders (lines 16–27):
```ts
export const singleSub = (amt: Amount, paceSec?: number): SubType =>
  ({ blocks: [{ reps: 1, steps: [{ ...amt, effort: 'work', ...(paceSec ? { paceSec } : {}) }] }] })

export const repsSub = (reps: number, amt: Amount, paceSec?: number, recoverySec?: number): SubType => ({
  blocks: [{
    reps,
    steps: [
      { ...amt, effort: 'work', ...(paceSec ? { paceSec } : {}) },
      ...(recoverySec ? [{ sec: recoverySec, effort: 'rest' as const }] : []),
    ],
  }],
})
```

In `blockLabel`, replace line 72 (no stray space after a `work` step):
```ts
  const body = b.steps.map(s => (s.effort === 'rest' ? amount(s) : [amount(s), INITIAL[s.effort]].filter(Boolean).join(' '))).join(' / ')
```

Replace `tabFor` (lines 279–285):
```ts
export function tabFor(sub: SubType | null): Tab {
  const b = sub?.blocks
  const one = b?.length === 1 && b[0].reps === 1 && b[0].steps.length === 1 ? b[0].steps[0] : null
  if (!b || b.length === 0 || (one && (one.effort === 'work' || one.effort === 'steady'))) return 'single'
  const st = b[0].steps
  const work = st[0].effort === 'work' || st[0].effort === 'fast'  // old saved reps were 'fast'
  if (b.length === 1 && work && (st.length === 1 || (st.length === 2 && st[1].effort === 'rest' && st[1].sec != null))) return 'reps'
  return 'builder'
}
```

Add after `key` (line 86):
```ts
/** F / S / E → plain Work (Rest stays): what a non-Fartlek run shows and saves unless the user sets efforts. */
export const plain = (sub: SubType): SubType => ({
  blocks: sub.blocks.map(b => ({ ...b, steps: b.steps.map(s => (s.effort === 'rest' || s.effort === 'work' ? s : { ...s, effort: 'work' as const })) })),
})

// ponytail: Fartlek by type name (like RA-15's byName); a renamed type stops getting guesses — add a type flag if that matters
export const isFartlek = (name: string | undefined) => name?.trim().toLowerCase() === 'fartlek'
export const fartlekIds = (types: readonly { id: string; name: string }[]) => new Set(types.filter(t => isFartlek(t.name)).map(t => t.id))
```

- [ ] **Step 4: Run all checks; fix expectations that now say `work`**

Run: `node src/subtypes/subtypes.check.ts`
Expected: the new cases pass. Older cases that compare a builder result with a detected one may now fail only because one side is `work` and the other `fast`/`steady` (e.g. line 208 `detect(… steady goal …)` vs `singleSub({ km: 6 })`). Those are fixed by Task 2 (detect returns `plain()`), so leave them for now and note which fail. Cases that check `label()` strings must still pass unchanged (`work` has no initial). `tabFor` cases at lines 90, 163–165: `steady reps → builder` and `easy single → builder` still hold.

- [ ] **Step 5: Commit** (Bar)

```
git add src/types/index.ts src/subtypes/subtypes.ts src/subtypes/subtypes.check.ts
git commit -m "Sub-types: plain Work effort, builders make Work, plain() and Fartlek by name"
```

---

### Task 2: detect only guesses efforts on Fartlek

**Files:**
- Modify: `src/subtypes/subtypes.ts:212-262` (`detect`, `effectiveAll`)
- Modify: `src/subtypes/useSubTypes.ts`
- Modify: `app/(tabs)/dashboard.tsx:273-277`
- Test: `src/subtypes/subtypes.check.ts`

- [ ] **Step 1: Write the failing checks** — append in `subtypes.check.ts` (after Task 1's block). `plan800` and `gseg` already exist in the file (lines ~195–200):

```ts
// detect: efforts guessed only on Fartlek
const fs = [gseg({ sec: 120, effort: 'fast', kind: 'work', block: [0, 0, 3, 2] } as any, 0.5, 120),
            gseg({ sec: 60, effort: 'easy', kind: 'work', block: [0, 0, 3, 2] } as any, 0.2, 60)]
const fsRun = run({ segments: [0, 1, 2].flatMap(it => fs.map(g => ({ ...g, goal: { ...g.goal!, block: [0, it, 3, 2] as [number, number, number, number] } }))) })
eq(label(detect(fsRun, null)), '3 × (2′ / 1′)', 'not Fartlek: plain work, no letters')
eq(label(detect(fsRun, null, true)), '3 × (2′ F / 1′ E)', 'Fartlek: guessed efforts kept')
eq(detect(fsRun, null)!.blocks[0].steps.map(s => s.effort), ['work', 'work'], 'not Fartlek: saved as work')
const fRuns = [run({ id: 'x', typeId: 'fk', segments: fsRun.segments }), run({ id: 'y', typeId: 't1', segments: fsRun.segments })]
const effF = effectiveAll(fRuns, new Set(['fk']))
eq([label(effF.x), label(effF.y)], ['3 × (2′ F / 1′ E)', '3 × (2′ / 1′)'], 'effectiveAll: Fartlek type guesses, others plain')
eq(effectiveAll([run({ id: 'z', subType: mixedFS })], new Set()).z, mixedFS, 'a saved sub-type is shown as saved (clean-up is the migration)')
```

- [ ] **Step 2: Run to verify it fails**

Run: `node src/subtypes/subtypes.check.ts`
Expected: FAIL at `'not Fartlek: plain work, no letters'` (detect still returns F / E).

- [ ] **Step 3: Implement**

`src/subtypes/subtypes.ts` — rename the current `detect` body to a private `guess` and wrap it:
```ts
/** What the app guesses for a run (never saved by itself). typeDefault = defaultFor(runs, run.typeId).
 *  fartlek = the run's type is Fartlek: only then are Fast / Steady / Easy guessed; else work steps are plain Work. */
export function detect(run: Run, typeDefault: SubType | null, fartlek = false): SubType | null {
  const sub = guess(run, typeDefault)
  return sub && !fartlek ? plain(sub) : sub
}

function guess(run: Run, typeDefault: SubType | null): SubType | null {
  // … the existing detect() body, unchanged …
}
```

Replace `effectiveAll`:
```ts
/** Effective sub-type of every run (saved ?? detected), by id. Unclassified runs → null. fartlek = Fartlek type ids. */
export function effectiveAll(runs: Run[], fartlek: ReadonlySet<string> = new Set()): Record<string, SubType | null> {
  const defaults: Record<string, SubType | null> = {}
  const out: Record<string, SubType | null> = {}
  for (const r of runs) {
    if (!r.typeId) { out[r.id] = null; continue }
    if (!(r.typeId in defaults)) defaults[r.typeId] = defaultFor(runs, r.typeId)
    out[r.id] = r.subType ?? detect(r, defaults[r.typeId], fartlek.has(r.typeId))
  }
  return out
}
```

`src/subtypes/useSubTypes.ts` — whole file:
```ts
import { useRunStore } from '../store/useRunStore'
import { useRunTypeStore } from '../store/useRunTypeStore'
import type { Run, RunType, SubType } from '../types'
import { effectiveAll, fartlekIds } from './subtypes'

// One compute per store change, shared by every caller (RunCard rows call it too).
let cache: { runs: Run[]; types: RunType[]; eff: Record<string, SubType | null> } | null = null

/** Effective sub-type (saved ?? detected) of every run, by id. Efforts are guessed only on Fartlek types. */
export function useEffectiveSubTypes(): Record<string, SubType | null> {
  const runs = useRunStore(s => s.runs)
  const types = useRunTypeStore(s => s.types)
  if (cache?.runs !== runs || cache.types !== types) cache = { runs, types, eff: effectiveAll(runs, fartlekIds(types)) }
  return cache.eff
}
```
(Check `RunType` is exported from `src/types`; it is used by `useRunTypeStore.ts` — import it from the same place that file does.)

`app/(tabs)/dashboard.tsx` — in `NewRunCard`'s `blocks` memo (line 275), pass the flag; add `isFartlek` to the existing `subtypes` import:
```ts
    const fartlek = isFartlek(types.find(t => t.id === suggestion.typeId)?.name)
    const sub = detect({ ...run, typeId: suggestion.typeId }, defaultFor(runs, suggestion.typeId), fartlek)
```
and add `types` to that `useMemo`'s dependency list: `[run, runs, suggestion, types]`.

- [ ] **Step 4: Run checks + tsc**

Run: `node src/subtypes/subtypes.check.ts` → `subtypes.check: all passed` (the cases noted in Task 1 Step 4 pass now: detect returns `work`).
If a pre-existing case compares `detect(…)` with an F/S literal (not a builder), change its expected literal to `work` — that's the new rule, not a regression. Do not touch `compress` / `stepsFromSegments` cases (they test the internal guess, which keeps F / S).
Run: `npx tsc --noEmit` → no errors (other `detect` / `effectiveAll` callers use the defaults).

- [ ] **Step 5: Commit** (Bar)

```
git add src/subtypes/subtypes.ts src/subtypes/subtypes.check.ts src/subtypes/useSubTypes.ts "app/(tabs)/dashboard.tsx"
git commit -m "Sub-types: efforts guessed only on Fartlek runs; Confirm saves plain Work elsewhere"
```

---

### Task 3: Sub-type sheet defaults to Work

**Files:**
- Modify: `app/run/[id]/sub-type.tsx:51, 177`

- [ ] **Step 1: Implement** — the chips already come from `EFFORTS` (Work is now first). Change the two new-step defaults from `'fast'` to `'work'`:

Line 51:
```ts
      : [{ reps: '1', steps: [toFStep({ km: 1, effort: 'work' })] }],
```
Line 177:
```tsx
          <TouchableOpacity onPress={() => set({ builder: [...builder, { reps: '1', steps: [toFStep({ km: 1, effort: 'work' })] }] })}>
```

- [ ] **Step 2: tsc**

Run: `npx tsc --noEmit` → no errors. (Five chips per step: check on device that they fit one row; if not, the row already wraps? — `s.stepRow` is a row; if it overflows on the phone, add `flexWrap: 'wrap'` to `stepRow`.)

- [ ] **Step 3: Commit** (Bar)

```
git add "app/run/[id]/sub-type.tsx"
git commit -m "Sub-type sheet: new steps are Work, effort chips start with Work"
```

---

### Task 4: One-time clean-up (SQL migration)

**Files:**
- Create: `supabase/migrations/2026-12-09-plain-work-effort.sql`
- Modify: `supabase/schema.sql:77` (comment only)
- Modify: `docs/superpowers/specs/2026-12-09-plain-work-effort-design.md` section 4

- [ ] **Step 1: Write the migration**

```sql
-- 2026-12-09: plain Work effort. Saved sub-types of non-Fartlek runs lose their Fast / Steady / Easy
-- (the app's guess, saved through Confirm); Rest stays. Fartlek runs (type named "Fartlek") are untouched.
-- Run ONCE in the Supabase SQL Editor, AFTER the new app code is running on the phone
-- (older code has no label for "work"). The touch trigger bumps updated_at, so the phone pulls the change.
update public.runs r
set sub_type = jsonb_set(r.sub_type, '{blocks}', (
  select coalesce(jsonb_agg(
    jsonb_set(b, '{steps}', (
      select coalesce(jsonb_agg(
        case when s->>'effort' in ('fast', 'steady', 'easy') then jsonb_set(s, '{effort}', '"work"') else s end
        order by si), '[]'::jsonb)
      from jsonb_array_elements(b->'steps') with ordinality as st(s, si)
    )) order by bi), '[]'::jsonb)
  from jsonb_array_elements(r.sub_type->'blocks') with ordinality as bl(b, bi)
))
where r.sub_type is not null
  and exists (
    select 1 from jsonb_array_elements(r.sub_type->'blocks') b, jsonb_array_elements(b->'steps') s
    where s->>'effort' in ('fast', 'steady', 'easy'))
  and not exists (
    select 1 from public.run_types t
    where t.user_id = r.user_id and t.id = r.type_id and lower(trim(t.name)) = 'fartlek');

-- check: should return 0 rows
-- select id from public.runs r where sub_type::text ~ '"effort": ?"(fast|steady|easy)"'
--   and not exists (select 1 from public.run_types t where t.user_id = r.user_id and t.id = r.type_id and lower(trim(t.name)) = 'fartlek');
```

- [ ] **Step 2: Schema comment** — `supabase/schema.sql:77`:
```sql
  sub_type       jsonb,            -- RA-42: run structure (blocks of steps); null = not set (detected on screen). Effort 'work' = plain (2026-12-09)
```

- [ ] **Step 3: Spec** — in the spec, replace section 4's body with: "A one-off SQL migration (`supabase/migrations/2026-12-09-plain-work-effort.sql`), run once by Bar after the new code is on the phone. Not an app backfill: the app's meta flags live in `sync_state`, which logout wipes, so an in-app clean-up would re-run on every login and wipe efforts set by hand after it. The `touch` trigger bumps `updated_at`, so every device pulls the cleaned rows." Keep the Fartlek / Rest / hand-set-efforts-lost notes.

- [ ] **Step 4: Commit** (Bar)

```
git add supabase/migrations/2026-12-09-plain-work-effort.sql supabase/schema.sql docs/superpowers/specs/2026-12-09-plain-work-effort-design.md
git commit -m "Migration: saved non-Fartlek sub-types lose guessed efforts once"
```

---

### Task 5: RA-47 effort pills ignore Work

**Files:**
- Test: `src/utils/segFilter.check.ts`

- [ ] **Step 1: Add the check** — before the final `console.log`:
```ts
const plainSaved: SubType = { blocks: [{ reps: 1, steps: [
  { km: 0.8, effort: 'work' }, { sec: 90, effort: 'rest' }, { km: 0.4, effort: 'work' }, { km: 0.4, effort: 'work' }] }] }
eq(workOptions(run, userEfforts(run, plainSaved)).efforts, [], 'plain Work saved → no effort pills')
```

- [ ] **Step 2: Run**

Run: `node src/utils/segFilter.check.ts` → `segFilter.check: all passed` (no code change: pills are only fast / steady / easy).

- [ ] **Step 3: Commit** (Bar) — together with Task 6.

---

### Task 6: Docs, full checks, device test

**Files:**
- Modify: `CLAUDE.md` (Sub-types bullet), `architecture.md` (Run sub-types section), `docs/HANDOFF.md`

- [ ] **Step 1: Docs**
  - `CLAUDE.md` Sub-types (RA-42) bullet, append: "A work step is plain `work` unless the user sets Fast / Steady / Easy; `detect()` guesses efforts only on Fartlek-named types (`isFartlek`, `fartlekIds`)."
  - `architecture.md` → Run sub-types: the same rule plus "clean-up of old saved efforts = `supabase/migrations/2026-12-09-plain-work-effort.sql`".
  - `docs/HANDOFF.md`: replace the "Open problem (Bar, 2026-12-09 …)" note under RA-47 with a "Done: plain Work effort — `bug-fixes`" section: what changed, migration to run after the code is on the phone, not device-tested.

- [ ] **Step 2: All checks**

Run each, expect "all passed":
```
node src/subtypes/subtypes.check.ts
node src/utils/segFilter.check.ts
node src/autotype/suggest.check.ts
node src/healthkit/plan.check.ts
node src/utils/step.check.ts
npx tsc --noEmit
```

- [ ] **Step 3: Device test (Bar)** — JS only, `npx expo start --dev-client`:
  1. Open the new code first, then run the migration in the Supabase SQL Editor, then pull to refresh.
  2. Last Intervals run: label has no F / S; sub-type sheet steps show **Work**; Segments → Work shows no effort pills.
  3. Set Fast on one step by hand → Save → effort pills appear for that run.
  4. A Fartlek-type run with a Watch plan still shows F / S / E.
  5. New run card (fake `needs_type = true` on an interval run): Confirm saves Work / Rest.
  6. Sheet: a step's five effort chips fit (else wrap, Task 3 Step 2).

- [ ] **Step 4: Commit** (Bar)

```
git add src/utils/segFilter.check.ts CLAUDE.md architecture.md docs/HANDOFF.md
git commit -m "docs: plain Work effort; segment filter check for Work"
```
