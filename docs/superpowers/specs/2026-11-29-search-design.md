# RA-35 Run Search — Design (2026-11-29)

Branch `feature/search`. Makes the "Search your runs" box on All runs (`app/(tabs)/runs.tsx`) work. Decisions made with Bar in the 2026-11-29 brainstorm.

## Decisions

1. **Near-value matching** (not text-as-shown): a number is read as a metric and matches runs close to it.
2. **Completion chips**: typing a number offers one chip per metric it could mean; only chips with ≥ 1 matching run are shown, in a fixed order of how commonly each metric is searched (the table order below: km before °), not by match count (Bar, 2026-11-29).
3. **First chip applied** while typing; tapping another chip switches.
4. **Tokens, AND**: tapping a chip, or typing a space after a word, turns the term into a pill in the box. A run must match every pill and the term being typed.

## Matching rules

| Input | Chip label | Matches when |
|---|---|---|
| number `n` | `n km` | distance within ±5% of n |
| number `n` | `n min` | duration within ±5% of n minutes |
| `m:ss` | `m:ss /km` | pace within ±10 s/km |
| `m:ss` / `h:mm:ss` | `m:ss time` / `h:mm:ss time` | duration within ±5% |
| number `n` | `n bpm` | avg HR within ±5 |
| number `n` | `n spm` | cadence within ±5 |
| number `n` | `n m climb` | elevation gain within ±20% |
| number `n` | `n kcal` | calories within ±10% |
| number `n` | `n°` | weather temperature within ±2 °C |
| month name / prefix ≥ 3 letters (`nov`) | `November` | run month = that month (any year) |
| 4-digit year (`2026`) | `2026` | run year (number chips like `2026 kcal` still appear if runs match them) |
| day + month (`14 nov`) | `14 Nov` | run day + month (any year) |
| any other word | — (no chip, applied directly) | name, notes, run type name or sub-type label contains it (case-insensitive) |

- A word that is also a month prefix (`may`, `mar`) gets the month chip **and** a text chip `"may"`; the month chip comes first and is applied.
- Runs with a null metric never match that metric.
- Typing a decimal (`10.5`) works for every number chip. Commas are read as decimal points.
- Units: km / °C only for now (`UNIT` is hardcoded); RA-6 adds miles.

## Screen (All runs)

- Search box becomes a `TextInput` with a ✕ clear button (clears text and pills).
- Chip row under the box while a term with chips is being typed; first chip shown selected.
- Pills inside the box, each with ✕; Backspace in an empty box removes the last pill. A space after a number waits while the next word could still be a unit or month (`10 k`, `14 n`), so `150 bpm` and `14 nov` can be typed; otherwise the number becomes a pill with its first chip.
- Search is applied before the type / sub-type filters and `buildSections`, so sort, month headers and their stats follow it, and bulk Select all only takes visible runs (already true).
- `RunCard` gets an optional `extra` line, shown only when a pill matches a metric the card doesn't show (HR, cadence, climb, kcal, temperature), e.g. `avg HR 152`.
- Empty result with an active search: "No runs match your search."
- Search state lives in the screen (tab stays mounted); cleared by ✕ or app restart. Nothing stored.

## Code

- `src/search/search.ts` — pure, no React / store imports:
  - `suggest(text, runs, ctx) → Chip[]` (chips for the current term, with match count, in table order)
  - `matches(run, token, ctx) → boolean`
  - `matchedValue(run, token) → string | null` (the `extra` line)
  - `ctx` = `{ typeName(id), subLabel(runId) }`, so type / sub-type text is passed in.
- `src/search/search.check.ts` — self-check `node src/search/search.check.ts` (assert-based, like the other checks).
- `app/(tabs)/runs.tsx` — input, chips, pills, filtering.
- `src/components/RunCard.tsx` — optional `extra` prop.
- No schema change, no SQLite migration, no native change (JS only, no new build).

## Out of scope

Comparisons (`>10km`), search history, search on other screens, miles (RA-6).
