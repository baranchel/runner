# RA-37 Achievements — design

Date: 2026-12-15 · Branch: `feature/achievements` · Status: approved by Bar 2026-12-15 · Plan: `../plans/2026-12-15-achievements.md`

Runners earn badges from their runs. Each badge opens a page with a gold / silver / bronze podium, and each place opens the run behind it. Personal goals are **not** part of this: they stay in RA-23, which can reuse the badges, the podium and the full-screen moment.

Mockups: `ra-37-mockups/` (`screens.png`, `streaks.png`, `badges-and-podium.png`). Where a mockup and this text differ, the text wins (longest-run colour, badge total, the count in "You earned N").

## Badges (28)

| Family | Badges | Icon · colour | On the icon | Underneath |
|---|---|---|---|---|
| Distances (6) | 5K, 10K, 15K, half, marathon, 50K | medal · lavender | `5K` `10K` `15K` `21.1` `42.2` `50K` | best time |
| Longest run (2) | distance, time | road, stopwatch · green | nothing | the record |
| Week streaks (7) | 1+ … 7+ runs a week | flame · orange | `1+` … `7+` | longest streak, "9 weeks" |
| Month streaks (5) | 8+, 10+, 12+, 16+, 20+ runs a month | flame · pink | `8+` … `20+` | longest streak, "4 months" |
| Lifetime total (6) | 100, 250, 500, 1,000, 2,500, 5,000 km | trophy · teal | the km | date reached |
| Month total (2) | 100, 200 km in a calendar month | calendar · teal | the km | "3 times" |

**The picture of a badge never changes.** A value that can change is always written underneath.

Locked badges are drawn in grey with "locked" underneath. Locked streaks and totals show progress instead (Bar, 2026-12-15): "2 / 4" with a thin bar.

**Progress.** Streak levels count the runs of this week / month, month totals the km of this month, lifetime totals the km so far (until earned). The badge page shows it as a bar with "2 of 3 runs this week", for earned streaks together with the current streak. Goals stay in km.

## Rules

**Distances.** Earned by the first run that contains the distance (5, 10, 15, 21.0975, 42.195, 50 km). The time is the fastest stretch of that length **anywhere in a run** (0.5 → 5.5 km counts). Each run has one place per podium, with its own fastest stretch. Time is active time (pauses left out), like every time in the app.

**Longest run.** Highest `distanceKm` / `timeSec`. Earned with the first run.

**Streaks.** A level is earned the first time one week (or calendar month) has that many runs; the run that reached the number is the one that earned it. A higher week also counts for the lower levels. A streak is consecutive weeks / months that reach the level. The current week / month counts as soon as it reaches the level, and breaks nothing until it is over. Weeks start on the user's first weekday.

**Totals.** Lifetime: earned by the run that takes the sum past the number. Month: every calendar month that reaches the number.

**Units.** Badge names and numbers are always km (a 500 km badge must not turn into another badge when the user switches to miles). Records, such as the longest distance, use the user's unit.

**Edited runs.** If the user edited a run's distance or time, its measured stretches no longer fit. Such a run counts for a distance at its average pace: `timeSec × D ÷ distanceKm`.

**Ties.** The earlier run keeps the better place.

**Past runs** count from the start, each badge with the date it was really earned. Everything is computed from the saved runs, so deleting or editing a run updates badges and podiums by itself.

## Podium

| Badge | Three places | Tap on a place |
|---|---|---|
| Distances | 3 fastest times | the run |
| Longest run | 3 longest | the run |
| Streaks | 3 longest separate streaks, with dates; the current streak in the progress card above | the runs of that period |
| Month total | 3 biggest months that reached the number | the runs of that month |
| Lifetime total | no podium: date reached and the run that did it | the run |

The medal (or other icon) is tinted gold `#f0c040`, silver `#b9bfcc`, bronze `#cd7f45`. Missing places stay, greyed out. A distance badge also shows when it was first earned, with a link to that run.

## Full-screen moment

Shown after an import, when the tabs are in front (never on top of another modal).

- **Triggers:** a newly earned badge, or a new 1st place in Distances or Longest run. Not for 2nd / 3rd places, a streak getting longer, or another 100 km month.
- **1 or 2:** one screen each. "New badge: 10K" / "New best: 10K", the value, the run. Button **See the podium**, or **Continue**.
- **More than 2:** one screen, "You earned N achievements". Button **See them on the run** opens the run scrolled to its Achievements section.
- **More than 2, from several runs** (including the first time, with all past runs): same screen, the button opens the Achievements page.

A badge that is both newly earned and a 1st place counts once.

## Screens

1. **Achievements page** `app/achievements/index.tsx`: "11 of 28 earned", a grid of 3 per row, grouped by family. Opened from a new "Achievements" row in the More tab, under the profile card, with the earned count.
2. **Badge page** `app/achievements/[key].tsx`: icon, value, podium. A locked badge says what is needed ("Run 42.2 km in one run").
3. **Period runs** `app/achievements/runs.tsx?from&to`: the `RunCard` list of a streak or month.
4. **Moment** `app/achievements/new.tsx`, `presentation: 'fullScreenModal'`.
5. **Run screen:** an Achievements section under the insight card: the podium places the run holds now (gold / silver / bronze) and the badges it earned. Rows open the badge page. No achievements → no section.
6. **Run card:** the 44 px slot shows the run's best one, plus "+2" when there are more. Order: 1st place, newly earned, 2nd, 3rd; inside a group, the family order of the table above. Streaks and totals only show on the run that earned them.

Every new screen lays itself out from the current window size (no fixed widths), so it can adapt to a folding iPhone later (RA-56).

## Data

**`runs.bests`** (jsonb, new): the run's fastest seconds per distance, `{"5": 1471, "10": 3068}`; only distances the run contains. Null = not measured yet, or no samples. HealthKit-derived, never touched by edits.

Computed at import, in a pure `src/healthkit/bests.ts`:
1. Build a distance-over-active-time line from the distance samples.
2. Stretch it between Apple's km marks so each km has exactly Apple's time. Samples alone are blurred (RA-40: a 400 m rep read 260 m).
3. `fastest(points, D)`: the best stretch always starts or ends on a point of the line, so testing those is exact.

When `bests` is null, the same `fastest()` runs on the saved km splits.

A run counts for D when its distance, at the two decimals we store, reaches D. If the measured line is a few metres short of D, the whole run's time is used.

**`profiles.badges_seen`** (jsonb, new): the last known value per earned badge, e.g. `{"d5": 1471, "w3": 1}`: the best time or record for Distances and Longest run, plain `1` (earned) for the others. It decides what is new, and follows the account, so a new phone doesn't celebrate everything again. After each check it is set to the current values. A value that got worse (a deleted or corrected run) is stored silently.

The check waits until the first sync, the import and the `bests` backfill are done, otherwise splits-based times would be "beaten" by the exact ones of the same run.

**Nothing else is stored.** Badges and podiums are computed from the runs.

**Backfill:** once per login (`bests_backfill_1`), same pattern as `backfillMiles`: re-read saved Apple Health runs with null `bests`, stop after 3 starts that return nothing.

**Migration** `supabase/migrations/2026-12-15-achievements.sql` adds both columns. **Bar runs it before opening the new code.** SQLite goes to v13. JS only, no new build.

## Code

- `src/achievements/badges.ts` — pure: the 28 badges and `achievements(runs, weekStart, today)` → per badge: earned (date, run), value, podium. `forRun(id)` for the run screen and card.
- `src/achievements/news.ts` — pure: current values vs `badges_seen` → what to celebrate + the new `badges_seen`.
- `src/achievements/achievements.check.ts` — self-check for both.
- `src/healthkit/bests.ts` — pure, checked in `import.check.ts`.
- `src/components/Badge.tsx` — icon tinted with one colour + the number as text. Icons: `assets/badges/*.png` (white, light fill baked in).
- `src/achievements/useAchievements.ts` — one memoised result shared by all screens, since run cards use it in long lists.

## Errors and edge cases

- No Health access, or a run without samples: times come from splits; no splits → no time from that run, unless its whole distance is the badge distance.
- Logout during the backfill: stops at the epoch check, like the others.
- Expo Go: no HealthKit, so `bests` stays null and splits are used; the moment check doesn't wait for a backfill that can't run.
- App closed during the moment: `badges_seen` is saved when the moment opens, so it isn't shown twice.

## Tests

Self-checks: best stretch across km marks (0.5 → 5.5), pauses, edited run, a 5.00 km run, ties, streak over a new year, unfinished week, week start Sunday / Monday, lifetime crossing, one badge vs more than 2, several runs, value that got worse. `sync.check.ts`: `bests` and `badges_seen` round-trip, and a re-import never overwrites `badges_seen`.

On Bar's phone: compare the 5K and 10K bests with Fitness or Strava for a few runs; first open shows one summary; a real new run.

## Not in this version

Push notifications, sharing a badge, personal goals (RA-23), friends' badges (RA-48).

Before release (RA-33): the medal, flame, road and stopwatch come from Flaticon, so the required credit or a licence must be sorted out. The trophy and calendar are ours.
