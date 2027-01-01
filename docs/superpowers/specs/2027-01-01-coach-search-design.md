# Coach searches a trainee's runs (RA-88): design

Date: 2027-01-01 · Branch: `feature/coach-search` · Status: approved (Bar, 2027-01-01)

## Goal

A coach can search and filter a trainee's runs the way they do with their own, to check what was already done and plan the next runs.

**Decided (Bar, 2027-01-01):** option A. A magnifier on the trainee page opens a separate search page. The trainee page keeps its full list, its cards and its dots for new runs.

JS only: no migration, no new build. `trainee_data()` already sends every run the coach may see, with the run types.

## What the coach sees

**Trainee page:** a magnifier at the top right (VoiceOver: "Search Dana's runs"). It shows once the runs are loaded and there is at least one. Nothing else changes.

**Search page:** title "Dana's runs", back button on the left.

- **Search field** under the title, "Search Dana's runs". The keyboard doesn't open by itself, because the coach may have come to filter.
- **Search** works like in Runs: a typed term gives chips, a picked chip becomes a pill, and every pill must match. A row shows the matched value when it doesn't show it already ("avg HR 152").
- **Filters** and **•••** are both at the top right. In Runs, Filters is on the left; here the back button is there.
- **Filters sheet:** the same sheet, with the trainee's own run types and sub-types, Unclassified, distance and time from–to. Active filters show as chips that can be removed.
- **•••:** Sort by (Newest, Distance, Time) and All time (one list across all months).
- **List:** grouped by month, with the same month header as Runs. The zone line uses the **trainee's** zones.
- **A row** opens the read-only run screen of today. Going back keeps the search, the filters and the scroll position.
- **No red dots** here: new runs are shown on the trainee page.
- **Pull down** loads the trainee's runs again.

Distances, paces and temperatures, typed and shown, use the coach's units.

## Texts

| When | Text |
|---|---|
| Nothing matches the search | No runs match your search. |
| Nothing matches the filters | No runs match these filters. |
| The trainee has no runs (after a refresh) | No runs from Dana yet. |
| Refresh failed | Couldn't load Dana's runs. Check your connection and pull down to try again. |
| Not my trainee any more | Dana isn't your trainee any more. (with Back) |

After a failed refresh the runs loaded before stay, and searching them still works.

## Privacy

- Only runs the coach can already see. No new call to the server.
- Nothing is stored. Leaving the page clears the search and the filters. The trainee isn't told.

## Not included

- Select runs: a coach can't change a run's type.
- Compare two runs, searching several trainees at once, and saved searches.

## Code

1. **`src/runs/useRunSearch.ts` (new hook).** The search and filter state now inside `app/(tabs)/runs/index.tsx` moves here: pills, draft, filters, sort, All time, and the sections worked out from them. It takes `{ runs, types, typeMap, eff }`, so it doesn't know whose runs they are. Selection, bulk and compare stay in the Runs tab.
2. **`src/components/RunSearchChips.tsx` (new).** The three chip rows (pills, suggestions, filters), moved as they are.
3. **`app/(tabs)/runs/index.tsx`** uses both. Nothing changes on screen.
4. **`app/trainee/[tid]/runs.tsx` (new page)**, registered in `app/_layout.tsx` with `solidHeader`, because the chips sit fixed under the bar. It reads `useTraineeSource(tid)` and the trainee's `types` from `useCoachStore`, and wraps the list in `RunSourceProvider`, so `RunCard` shows the trainee's types, sub-types and maps.
5. **`app/trainee/[tid].tsx`:** the magnifier.
6. **`MonthHeader`** (`RunPickerList.tsx`) reads `useSourceStarts()` in place of `useZoneStarts()`. Outside a provider that gives the user's own zones, so Runs and the compare picker don't change.

`search.ts`, `filters.ts` and `FiltersSheet` stay as they are: they already take the runs and types they work on.

Opened without loaded runs (for example after the app restarted on this page), the page loads the trainee first and shows the spinner.

While the filters sheet is open, the full-screen achievement moment waits (`useNews.hold`), as in Runs.

## Checks

- `npx tsc --noEmit`, all `*.check.ts` and the iOS bundle. No new self-check: the logic in `search.ts` and `filters.ts` has its own and doesn't change.
- **Phone, coach account:** magnifier; search by type, distance, pace and month; two pills; filters with the trainee's types and a sub-type; Sort by; All time; open a run and go back; aeroplane mode and pull down; a month's zone line against the trainee's zones.
- **Phone, own Runs tab** (its code moved): search with two pills, filters, Sort by, All time, Select runs with a filter on, Compare two runs, "Set all" from Home, switching to Progress and back.

## Docs with it

`architecture.md` (Search, Filters, Coach), `FRONTEND_SPEC.md` (trainee page and the new page), `CLAUDE.md` (Search, Filters: the state moved), `docs/HANDOFF.md`.
