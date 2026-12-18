# Design Refresh Phase 4 (New Pieces) Plan

**Goal:** the four new things from the spec (`../specs/2026-12-18-design-refresh-design.md` §4 to §7): track oval, one chart style with drag to read, consistency heatmap, and one moment of motion.

**Architecture:** pure maths with a Node check in `src/heatmap/heatmap.ts`, `src/utils/arrival.ts` and `src/utils/chart.ts`; small components on top. No new package and nothing stored, so it reaches the phone with `eas update` on 1.2.0.

## Tasks

- [ ] **1. Maths.** `stadium()` (oval path and length) and `topRound()` (bar with rounded top) in `chart.ts`; `heat()`, `layout()`, `pick()`; `newRunArrived()`. Each with a check.
- [ ] **2. Track oval.** `TrackOval.tsx`: fills clockwise from the top in Tartan, the rest is hatched. Big on Home with the number inside, small at the left of every target row. A timed distance still has none. Badge progress stays a bar, hatched when it is 8 pt high.
- [ ] **3. Charts.** `useScrub()` and `Bubble` shared by all charts. `TrendChart` (Health and Insights details) gets touch and drag: value and date, "Week of …" or a month name for longer buckets. Rounded tops, dotted gridlines. Run charts keep their colours. The unused `Chart` goes.
- [ ] **4. Heatmap.** First on Progress: Month · 20 weeks · Year, legend, weeks in a row, longest run, days run.
- [ ] **5. Motion.** When a new run arrives while Home is open, its three big numbers roll and the oval fills. Reduce Motion: final value at once.
- [ ] **6.** All checks, type check, iOS bundle, review, docs, commit split for Bar.

## Decisions where the spec left room

- **Tapping a day** selects it and shows a row with its distance; the row opens the run. In the Year view a square is about 5 pt, so opening a run on the first tap would often open the wrong one. A tap takes the nearest day with a run.
- **Several runs on one day** open the existing list page (`achievements/runs`), not a filtered Runs tab.
- **"Weeks in a row"** instead of "Top streak": the badges use "streak" for weeks with 3 runs or more.
- **Heatmap steps** are quarters of the days shown, so the colours suit both 5 km and 20 km runners.
- **Bulk changes never animate** (first import, sync, changed start date): only one to three runs, newer than the newest one.
