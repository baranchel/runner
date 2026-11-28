# RA-42 Run Sub-Type — Design

Date: 2026-11-28 · Branch: `feature/run-sub-type` · Jira: RA-42 · Mockups (gitignored): `.superpowers/brainstorm/1227-1795870136/content/`

## Goal

A run with a type can also carry its structure ("6 × 800 m / 90 s", "400–800–1200 m", "5 × (2′ F / 1′ S / 1′ E)", "10 km") so All runs and Compare can find like-for-like sessions. Optional: a run without one works as today.

## Model: blocks of steps

```ts
type Effort = 'fast' | 'steady' | 'easy' | 'rest'
interface SubStep { km?: number; sec?: number; effort: Effort; paceSec?: number }  // exactly one of km / sec; paceSec = target s/km, optional
interface SubBlock { reps: number; steps: SubStep[] }                                // reps ≥ 1, steps ≥ 1
type SubType = { blocks: SubBlock[] }                                                // blocks: [] = user chose "None"
```

- Covers every case: classic (1 block, [800 m fast, 90 s rest] × 6), mixed/pyramid (1 block, several fast steps with rests), ladder in sets (2 × [400, 800, 1200]), fartlek (5 × [2′ fast, 1′ steady, 1′ easy]), single (1 block, 1 step, `10 km`).
- **Label** and **match key** are computed, never stored. Key = the structure without `paceSec`, so `6 × 800 m @ 3:45` and `@ 3:55` match.
- Label rules: one step → `10 km` / `60′` (+ ` @ 4:30` if pace); one block of fast + rest → `6 × 800 m / 90 s` (+ ` @ 3:45` on the fast step); one block of different fast distances with equal rests → `400–800–1200–800–400 m / 90 s`; anything else → `N × (a / b / c)` per block with effort initials (F / S / E, rest shown as its duration), blocks joined by ` + `. Distances < 1 km in m, else km; times `90 s` under 2 min, else `2′` / `2′30″`.

## Storage and sync

- New column `runs.sub_type jsonb` (null = not set). Cloud: `supabase/schema.sql` + migration `supabase/migrations/2026-11-28-sub-type.sql` (Bar runs it before opening the new code). SQLite **v10** adds the column (checks the real column, like v8/v9); `JSON_COLS` gets it.
- Writes go through `writeChange('runs', 'update', { id, sub_type })` → `load()` → `syncNow()`.
- HealthKit import never writes it (insert leaves it out when null); `sync.check` tripwire list gains `sub_type`.
- **Effective sub-type = saved ?? detect(run).** Detected values are shown everywhere (Run Detail, filter, Compare) but never written, so past runs need no backfill. Saved only on **Confirm** or **Save** in the sheet.
- `setType` clears a saved `sub_type` when the type changes (same op as the type), back to detected. Unclassified runs have no sub-type.

## Detection (`detect(run)`)

- **Watch steps** (`run.segments` from `stepSegments`): drop leading and trailing `rest` steps (warm-up / cool-down). `rep` → fast, `main` → steady, any other type (`rest`, `warmup`, `cooldown`) → rest. Fast step distance snapped to the nearest 100 m; rest steps as time, rounded to 15 s. Find the shortest repeating unit → `N × unit`; none → one block with all steps. Repeats are tolerant: a step matches its unit position with the same effort and distance within 10 % or time within 20 s, and each unit step is the median of its matches. **Time or distance (Bar, device test 2026-11-28): the round one wins**, because a Watch goal ends on its number. A rep position is timed when its median time is within 2 s of a 15 s mark and the times are ≤ 3 s apart, while the distance isn't (median within 15 m of a 100 m mark and ≤ 30 m apart); both round → distance; neither → timed only if the distance varies by more than 10 % and the times stay within 3 s. A single non-repeating step follows the same rule. Timed steps also match by duration alone. **Warm-up and cool-down never count** (Bar, 2026-11-28): a first / last work step more than 15 s/km slower than the main set (the steps between them; with 2 steps, the other one) is a warm-up / cool-down recorded as work and is dropped. If there is no repeat, the run is retried on the main set. If the main set is one work step (tempo / long run), the sub-type is that step's own distance or time, by the single-run rules below (`6 km`, `20′`), not the run total. Steps that are all steady at one pace with no rest fall back to the type default or the run total. Fartlek: detection only gives fast/rest; the user changes efforts in Edit (3-group detection is a later improvement).
- **No steps:** if the type's default (below) has more than one step, use it (an Intervals run done without a Watch workout shouldn't become "8 km"). Else one step: snapped to 5 / 10 / 21.1 / 42.2 km when within 3 %; else a time goal (≥ 20 min, within 10 s of a 5-minute mark, distance not within 50 m of a 0.5 km mark) → that time (`45′`); else the effective distance (edits applied) rounded to the nearest 0.5 km (13.4 → `13.5 km`).
- Runs < 1 km → no detected sub-type.

## Presets

- **Recent:** distinct keys of effective sub-types on the user's runs of the same type, newest first (computed, no table).
- **Built-in:** a constant `PRESETS` in `src/subtypes/subtypes.ts` (`8 × 400 m / 90 s`, `6 × 800 m / 90 s`, `5 × 1 km / 2′`, `6 × (1′ F / 1′ E)`, `4 × (3′ F / 2′ S / 1′ E)`, `10 × (30 s F / 90 s E)`, `5 km`, `10 km`, `21.1 km`, `60′`).
- No per-type setting. A run type's default = its most-used saved sub-type (else none); used by detection for runs without steps (above).

## Screens

- **Sub-type sheet** `app/run/[id]/sub-type.tsx` (modal, like `segments`): Recent chips → Presets chips → None; then tabs **Reps** (reps, each = distance or time, optional pace, recovery) · **Single** (distance or time, optional pace) · **Builder** (blocks: reps = a number field; steps: distance/time, effort, optional pace; + Step, + Block). Opens on the effective sub-type, on the fitting tab (1 steady step → Single; 1 block of a fast step + optional rest → Reps; else Builder). All tabs write the same `SubType`; live label preview. Save / Cancel. Number fields numeric keyboard; time mm:ss; pace m:ss /km.
- **New run card** (Dashboard): after Choose type the card shows step 2 — detected sub-type, **Confirm** (saves it) / **Edit** (opens the sheet). Step 2 is screen state only; leaving keeps the detected value. "Set all N" doesn't ask.
- **Run Detail:** sub-type chip next to the type pill (`label ▾`, tap → sheet; "Add sub-type" when none). Target vs actual pace table only when a step has `paceSec` and the run has Watch steps (fast steps matched in order).
- **All runs:** a **Sub-type** filter (same native `pick()`), shown once a type is chosen, listing that type's keys in use + All. Run rows show the label.
- **Compare:** when picking the second run, same-key runs first, then the rest of the type.

## Code

- `src/subtypes/` pure: `subtypes.ts` (`label`, `key`, `detect`, `effectiveAll`, `inUse`, `defaultFor`, `PRESETS`); `useSubTypes.ts` hook (`useEffectiveSubTypes`). Self-check `node src/subtypes/subtypes.check.ts`: labels, key ignores pace, rounding + race snap, steady 6 × 800, pyramid, warm-up/cool-down dropped, no steps, < 1 km.
- `Run` gains `subType: SubType | null`; `useRunStore.setSubType(id, sub)`.
- km only until RA-6.

## Testing

Self-checks (`subtypes.check`, `sync.check`, tsc). Device test (Bar): a real Watch interval run (detect → Confirm), a run without steps (10.2 km → 10 km), a fartlek edited in the Builder, change type clears it, filter + Compare order, offline edit syncs.

## Not in scope

3-pace-group fartlek detection; RA-15 suggesting sub-types; Insights using sub-types; the rest of RA-17 (Group by, other sub-filters); mi units (RA-6).
