# RA-17 Add Sub-Filter — design (2026-12-09)

Branch: `feature/sub-filters` (from `main`). Mockups (gitignored): `.superpowers/brainstorm/1808-1796770246/content/`
(`filter-layout.html`, `month-header.html`).

## Why

RA-17 was written before RA-42 (sub-types) and RA-35 (search). What exists today on the Runs tab: one type pill
(single choice), a Sub-type pill (single choice, once a type is chosen), Sort, and search (near-value matching:
"10 km", "45:00"). Bar wants: several types and sub-types at once, real min–max ranges for distance and time, and a
Group by **toggle** (by month / all time) so he can see e.g. his longest run ever.

## Decisions (Bar, 2026-12-09)

1. Type **and** sub-type are multi-select.
2. Distance **and** time get min–max ranges.
3. Layout **B**: one **Filters** button opens one sheet; active filters show as removable chips.
4. Group by is a toggle, **All time**.
5. Month header second line = **"● Filtered · N runs · km · time"** (lavender) whenever any filter is on.

## Design

### 1. Filter bar (`app/(tabs)/runs.tsx`)

- Row: **Filters ▾** · **Sort ▾** (unchanged) · **All time** switch (right-aligned).
  - Filters pill reads "Filters" when nothing is set, "Filters · N" (lavender outline) with N active filters.
    N counts groups: types, sub-types, distance, time (max 4).
- Below the row, only when something is set: one chip per active group, tap ✕ clears that group:
  - types: names joined, "Interval, Tempo" (more than 2 → "Interval +2")
  - sub-types: one label, or "2 sub-types"
  - distance: "8–12 km", "≥ 8 km", "≤ 12 km"
  - time: "40:00–1:00:00", "≥ 40:00", "≤ 1:00:00"
- Search stays as is and runs before the filters (unchanged order: search → filters → sort/group).

### 2. Filters sheet (new `src/components/FiltersSheet.tsx`, a `Modal` with `presentationStyle="pageSheet"`)

- Header: **Reset** (clears all) · title "Filters" · **Done**.
- **Run type:** a checkbox row per user type + **Unclassified**. None ticked = all types.
- **Sub-type:** shown once at least one real type is ticked. Options = `inUse()` of every ticked type, merged by
  `key()` (newest first, no duplicates). None ticked = all. Unticking a type drops its sub-types that no longer
  appear in the list.
- **Distance (km):** two numeric boxes, min / max; empty = no limit. Decimal comma or dot.
- **Time:** two boxes, min / max, "m:ss" or "h:mm:ss" (also plain minutes, "45" = 45:00); empty = no limit.
- Invalid text (e.g. "1:7x") shows a red hint under the box and that bound is ignored; min > max → both swapped.
- Edits apply live (the list behind updates); Done just closes.

### 3. Matching (pure, new `src/runs/filters.ts`)

```ts
interface RunFilters { types: string[]; subKeys: string[]; km: [number | null, number | null]; sec: [number | null, number | null] }
```
A run is shown when **all** hold:
- `types` empty, or the run's type is in it (`UNCLASSIFIED` = `typeId === null`, as `matchesType` today);
- `subKeys` empty, or `key(effective sub-type)` is in it;
- distance inside `km` (inclusive; distance = `run.distanceKm`, edits applied), time inside `sec` (`run.timeSec`).

Known simplification: with Interval + Tempo ticked and only an Interval sub-type ticked, Tempo runs are hidden (the
sub-type filter applies to every run). Per-type sub-filters later if it feels wrong.

Also pure: `parseTime("1:05:00")`, `parseKm("8,5")`, `chips(filters, names)`, `activeCount(filters)`.

### 4. All time toggle

- **Off** (default): month sections with headers, sort inside each month (today).
- **On:** one section with no header, every shown run sorted by the chosen sort across months.
  `buildSections(runs, filtersOn, sort, allTime)` returns a single untitled section; `SectionList` renders no header
  for it.

### 5. Month header (`MonthHeader` in `src/components/RunPickerList.tsx`)

- Second line: "● Filtered" in lavender (`colors.accent`) + stats of the shown runs, whenever any filter is on
  (types, sub-types, distance or time). Replaces today's "● <Type name>" line.
- The zone line keeps following the shown runs.
- The compare picker (`RunPickerList`, single type filter) keeps its own behaviour; `buildSections` stays
  compatible with it.

### 6. Everything else

- Nothing stored, JS only, no schema change. Filters + toggle reset on app restart.
- Select / Set type and Compare act only on visible runs (unchanged rule).
- Dashboard "Set all N ›" clears all filters (types, sub-types, ranges) and turns All time off before Select mode.
- Search chip counts still ignore the filters (known, unchanged from RA-35).

## Checks

- `node src/runs/filters.check.ts`: types any-of incl. Unclassified; sub-types any-of; distance/time bounds
  inclusive and open-ended; min > max swapped; `parseTime` ("45", "45:00", "1:05:00", bad input → null);
  `parseKm` ("8,5"); chip labels; `activeCount`; merged sub-type options without duplicates.
- `npx tsc --noEmit`.
- Device: tick 2 types → both show, header says Filtered; add a sub-type; 8–12 km; a time range; chips ✕; Reset;
  All time + Distance sort → longest run first, no headers; Select all + Set type only on visible runs;
  Dashboard "Set all N" clears filters.

## Not in scope

- Per-type sub-type filters, saving filters between launches, filter counts inside the sheet, mi units (RA-6).
