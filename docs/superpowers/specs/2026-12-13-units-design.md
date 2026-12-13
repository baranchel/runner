# RA-6 Units + Week Start — Design

Branch `feature/units`. Jira RA-6 (Personal Settings → Preferences). Decided with Bar 2026-12-13.

## Scope

Five preferences on a new **More → App → Preferences** screen:

| Row | Values | Stored as | DB keeps |
|---|---|---|---|
| Distance | km / mi | `profiles.unit` `'km' \| 'mi'` | km |
| Temperature | °C / °F | `profiles.temp_unit` `'c' \| 'f'` | °C |
| Weight | kg / lb | `profiles.weight_unit` `'kg' \| 'lb'` | kg |
| Height | cm / ft-in | `profiles.height_unit` `'cm' \| 'ftin'` | cm |
| Week starts | Sunday / Monday | `profiles.week_start` `0 \| 1` | — |

Out of scope (later RA-6 pieces): pace vs speed, default All Runs filter, language.

Only display and input convert; every stored figure stays metric. Changing a row updates every screen at once.

## Defaults: null = from the iPhone

All five columns are nullable; null means "use the phone's region". The region comes from the built-in `Intl.DateTimeFormat().resolvedOptions().locale` (Hermes, no new package, no rebuild).

- Distance: US, GB, LR, MM → mi; else km.
- Temperature: US, LR, MM, BS, BZ, KY, PW, FM, MH → °F; else °C.
- Weight: US, LR, MM → lb; else kg.
- Height: US, LR, MM → ft-in; else cm (UK → cm, as agreed in the brainstorm).
- Week start: Sunday for a fixed list (US, CA, MX, BR, IL, JP, KR, TW, HK, PH, IN, ZA, SA, … — the CLDR "sun" regions, kept in `units.ts`; Saturday-start regions fall back to Monday); else Monday. No region → km, °C, kg, cm, Monday.

Picking a value in Preferences saves it (through `writeChange('profiles', …)` → `syncNow()`). Bar's existing row keeps `unit = 'km'`; the other four start null.

## Data

- **Cloud** (`supabase/schema.sql` + `supabase/migrations/2026-12-13-units.sql`): `unit` drops `not null default 'km'` (check stays, null allowed); add `temp_unit`, `weight_unit`, `height_unit` (text + check), `week_start smallint check (week_start in (0, 1))`. Runs: add `splits_mi jsonb` (same shape as `splits`).
- **SQLite v12**: the same profile columns + `runs.splits_mi`; `queries.ts` column lists; `INSERT OR IGNORE INTO profiles` no longer writes `'km'`.
- **Types**: `Profile` gets the four new fields, all `| null`; `unit` becomes `'km' | 'mi' | null`. `Run.splitsMi?: Split[]`.
- New imports write `splits_mi` with the run (insert-if-missing, as today); for saved runs only the backfill writes it. Import never touches profiles.

## Code shape

- **`src/utils/units.ts`** (pure): conversions (`kmToMi`, `cToF`, `kgToLb`, `cmToFtIn` / `ftInToCm`), parsers that take the user's unit and return metric, `regionDefaults(locale)`, `weekStartOf(date, weekStart)`. Self-check `node src/utils/units.check.ts`.
- **Hooks** in `src/store/useProfileStore.ts`: `useUnits()` → `{ dist, temp, weight, height, weekStart }`, stored value ?? region default. Screens pass these into formatters.
- **Formatters** in `src/utils/format.ts`: `fmtPace` / `fmtDistance` already take a unit; add `fmtTemp(c, unit)`, `fmtWeight(kg, unit)`, `fmtHeight(cm, unit)`.
- Pure modules (`facts`, `insights`, `runinsights`, `runs/filters`, `search`, `subtypes`, `utils/step`) take the unit / week start as a parameter, never read the store, so their checks stay plain node.

## Week start (everywhere)

Dashboard "This week" card (`getWeek`), `src/facts/facts.ts` week buckets (`bucketsBack`, `series` → Insights Z2 share, training load, streak) and the Monday anchor in `src/insights/summary.ts` all take `weekStart`.

## Mile splits

- Import (`mapWorkout.ts`): Apple's mile segment-event chain, read today and dropped, is kept as `splitsMi` (same pause handling, cadence / stride per split as the km chain).
- One-off backfill `splits_mi_backfill_1` in `importRuns.ts` (pattern of `stride_backfill_1`): re-reads saved runs' mile chain from HealthKit, writes only `splits_mi`; stops after 3 starts without data; logout mid-run doesn't mark it done. Never touches edits / type / sub-type / notes / shoe (tripwire in `sync.check.ts`).
- Splits screen and splits pace chart: `unit === 'mi' ? splitsMi : splits`. No `splitsMi` yet → km rows with /mi pace.
- "Fastest km" run insight becomes "Fastest mile" (from `splitsMi`) in mi mode.

## Watch plan names keep the plan's unit

Rule (Bar): a step's **name and title** use the unit it was planned in; its **pace and recorded distance** use the user's setting. A km plan in mi mode reads "Work · 800 m" with pace "6:02 /mi"; a mile plan in km mode reads "Work · 1 mi" with pace "3:45 /km".

- `modules/workout-plan` (Swift): the distance goal also returns its unit (`["km": …, "unit": unit.symbol]`; m, km, mi, yd, ft). **Needs a new EAS dev build.**
- `plan.ts`: `goal.planned = { value, unit }` stored on the segment next to `goal.km`; label built from `planned`. Backfill `plan_backfill_6` re-reads plans (dev build with the new module only).
- No plan unit (before the backfill, or runs without a Watch plan, or app-detected sub-types): the user's distance setting at every length — km mode as today ("800 m" under 1 km, "1.5 km" above), mi mode in miles ("0.50 mi"). One rule: plan unit if there is one, else the setting.
- `shownStep()` / `shownPace()` (`src/utils/step.ts`) take the user's unit for the figures.

## Screens

**Read-only displays** (hardcoded `'km'` → `useUnits()`): Dashboard (This week, Last 30 days, Recent runs), `RunCard`, Run screen stat cards + weather, All runs month headers, Segments / Structure / Target pace, shoe screens (total distance, average pace, "includes N mi run without the app"), Compare (`CompareView` `UNIT` constant and "min/km" legend), pace chart axis band (2:00–12:00 /km ↔ 3:13–19:19 /mi, same band converted), Insights + run insights phrases that print a distance, pace or temperature, Health tab body-weight card + detail chart.

**Typed inputs** (typed in the user's unit, converted before saving):
- Filters sheet distance min–max (`parseKm` → `parseDist(text, unit)`), chip "mi".
- Search: "10 mi" is a real distance term; distance chip "N mi", pace chips "/mi"; ° chip in the user's temperature unit ("70°" in °F matches ~21 °C).
- Sub-type Builder: m / km / **mi** / time switch; the typed unit is kept on the step (`planned`, as for Watch steps) so "3 × 1 mi" keeps its name; matching still uses km. Reps / Single pace boxes "/mi".
- Shoes edit: limit in mi; catalogue recommendation shown converted; `limit_km` stays km.
- Edit run distance.
- Personal info: weight in lb; height in ft-in = two boxes (ft, in), saved as cm.

## Testing

- `units.check.ts`: conversions and round-trips without drift (70 kg → lb → 70 kg, 180 cm → ft-in → 180 cm), region defaults (US / GB / IL / DE / none), week-start dates around a month edge for both starts.
- Added cases: `facts.check` (Sunday buckets), `filters.check` + `search.check` (mi and °F input), `import.check` (mile chain → `splitsMi`, real fixture), `plan.check` (planned unit kept both ways), `step.check` (figures in mi), `sync.check` (backfill writes only `splits_mi`).
- `npx tsc --noEmit` + all self-checks.
- Device (Bar): switch each row and walk Dashboard, Runs, Run screen, Splits, Segments, Compare, Insights, Health, Shoes, Personal info, Filters, Search, Builder; mile splits match Fitness in miles; after the rebuild a km-plan interval run in mi mode keeps "800 m" names with /mi pace.

## Order of work

1. Migration + SQLite v12 + profile fields + `useUnits()` + Preferences screen.
2. `units.ts` + week start in pure modules, with checks.
3. All display and input screens.
4. Mile splits import + backfill.
5. Swift plan unit + `plan_backfill_6` → **Bar: run the migration first, then `eas build --profile development --platform ios`**.
6. Docs (`architecture.md`, `CLAUDE.md` Conventions, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`), Jira RA-6 draft for Bar's OK, Bar's device test.

Steps 1–4 run on the current dev build; only step 5 needs the rebuild. The migration must run before the new code first syncs (a push with unknown columns is rejected and marked failed).
