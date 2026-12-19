# RA-23 Personal targets — design

Date: 2026-12-15 · Branch: `feature/personal-targets` · Status: approved by Bar 2026-12-15 · Plan: `../plans/2026-12-15-personal-targets.md`

Runners set targets for themselves. Progress is calculated from the runs, the Dashboard shows the main target, and reaching one gives the full-screen moment from RA-37 and a medal on the Targets screen.

The app says **target** everywhere, never "goal".

## Kinds

| Kind | The user sets | Examples |
|---|---|---|
| Distance | km + period | 100 km a month |
| Runs | count + period | 4 runs a week |
| One run | distance, time, or both | 18 km · 90 minutes · 5K under 25:00 · 8 km under 40:00 |

- **Period:** week, month or year. Calendar periods; weeks start on the user's first weekday.
- **Distance and Runs** are **Once** (the period they were made in) or **Repeat** (every period until stopped).
- **One run** can have a "by" date. Without one it stays open.

Not in this version: sessions of a run type, time in zones.

## Rules

**What counts**
- Distance and Runs: every run of the period, including runs from before the target was made.
- One run: runs from the day it was made, up to and including the "by" date.

**When it is reached**
- Distance / Runs: by the run that takes the period's total to the target.
- One run, distance only: a run at least that long. Time only: a run of at least that time.
- One run, distance and time: the fastest stretch of that distance **anywhere in a run** is within the time ("under 25:00" includes 25:00 exactly).

**Fastest stretch.** The badge distances (5, 10, 15, 21.0975, 42.195, 50 km) use `runs.bests`. Other distances use the km splits, like `timeFor()` does today when `bests` is missing. For whole km that can only come out a little slow; for others (8.5 km) it can be a few seconds off either way, because the pace inside a km isn't known. A typed distance within 0.01 km of a badge distance counts as that distance (21.1 → half). A timed distance is at least 1 km. Runs with an edited distance or time use their average pace, as in RA-37.

**Afterwards**

**Changed 2026-12-16 (Bar):** a reached target leaves the Dashboard at once. "Shows Reached" below is about the Targets screen only.

**Changed 2026-12-19 (RA-58):** it leaves the Targets screen's active list at once too, and Reached has one entry per time. See `2026-12-19-target-reached-design.md`, which replaces the "Once reached" column and the *Reached* list here.

| Target | Once reached | Not reached in time |
|---|---|---|
| Repeat | Shows Reached until the period ends, then starts again at 0 | Starts again at 0, nothing is said |
| Once | Shows Reached until the period ends | Moves to "Date passed" |
| One run | Shows Reached for 7 days, counting the day it was reached | Moves to "Date passed" if it had a date |

Every reached target is in the Reached list from the moment it is reached.

**Date passed**
- One run: **New date** (runs since the target was made still count) or **Remove**.
- Once: **Try again** (starts in the current period) or **Remove**.

**Stop.** A target can be stopped at any time, after a confirmation. If it was ever reached it keeps its medals in the Reached list; otherwise it is removed.

**Edit.** Never reached: the target is changed in place. A Distance or Runs target then counts from the current period, so a lower amount gives no medals for past ones; a one-run target keeps its start day. Already reached: the old one is stopped and a new one takes its place in the list, so old medals keep the amount they were earned for.

**Already reached when saved.** A period target can be made after its total was passed. It is saved as Reached with its medal, without a full-screen moment. The form says so before saving.

**Corrections.** Nothing about progress is stored, so deleting or editing a run updates progress and medals by itself.

## Suggestions

Shown on the New target screen, calculated from the runs. Tapping one fills in the form; the user can change it, then saves.

| Suggestion | From | Amount |
|---|---|---|
| km a week, Repeat | median of the last 8 full weeks | +10%, rounded up to the next whole number below 20, to the next 5 from 20 |
| km a month, Repeat | median of the last 3 full months | +10%, rounded up to the next 5 below 100, to the next 10 from 100 |
| Runs a week, Repeat | the same 8 weeks | rounded median + 1; none above 7 |
| 5K, 10K, half under … | best time of the last 12 months | −2.5%, rounded down to 30 s (half: to the minute) |

- Each line says why: "You usually run 85 km", "Your best is 25:40".
- Weeks and months before the user's first run are left out.
- Rounding happens in the user's unit.
- Hidden when a running target already has the same kind and period, or the same timed distance.
- **Fewer than 4 runs in the last 8 weeks:** 3 runs a week, 50 km a month (30 mi), and "Run 5 km" if no run is that long yet.

## Screens

**Dashboard** (layout A). Top of the list, above the New run card. Nothing is shown without targets.
- *Main target*, the first in the list: lime card, ink text. Eyebrow "DECEMBER TARGET" ("THIS WEEK'S TARGET", "2026 TARGET", "TARGET"), days left on the right, "68 / 100 km", bar, "68% · 32 km to go".
- *Reached:* not on the Dashboard (changed 2026-12-16).
- *Main target, one run with distance and time:* name, "Best so far 25:40", "0:40 to go", no bar. Before any run that long: "No 5K yet". Distance-only and time-only show the longest run so far with a bar.
- *Other targets:* one dark card, up to 2 rows (name, value, thin bar) and "All N targets ›". With one target the lime card itself opens the Targets screen and there is no dark card.
- The Last 30 days card stays lime, as in the tab-layout design. If two lime cards are too much on the phone, Last 30 days goes dark while a target is running. Bar decides on device.

**Targets** `app/targets/index.tsx`, opened from the Dashboard card and from a new row in More → Progress ("Targets", with the number running).
- *Running:* every target the Dashboard could show, main one first with a lime outline. Tap a card → Edit, Make main, Stop.
- *Date passed:* with the two actions above.
- *Reached:* medal, name, "last in November" or the date, and "3×" for repeating ones. Tap → the runs of the last reached period (RA-37's `app/achievements/runs.tsx`) or the run itself. Remove (with confirmation) deletes the target and its medals. It shows only on targets that are over; a running one is stopped first.
- *No targets yet:* one line and a "New target" button.

**New / edit target** `app/targets/edit.tsx`. Suggestions (new only), then Distance / Runs / One run, the amount, Week / Month / Year, Once / Repeat. For One run: chips 5K, 10K, Half, Marathon or a typed distance, an optional time, an optional date. A line under the form shows what it means now: "Already 68 km this month", or the pace for a timed distance ("5:00/km").

**Full-screen moment** `app/achievements/new.tsx`. "Target reached", the target's name, the run. Buttons **See your targets** and **Continue**. Each reached target gets its own screen, before any new badges, and is not part of the "You earned N achievements" count.

**Names** are made by the app: "100 km a month" (Repeat), "100 km in December" (Once and moments), "4 runs a week", "Run 18 km", "Run for 1:30:00", "5K under 25:00".

**Units.** Distances are stored in km and shown and typed in the user's unit, without needless decimals. "5K", "10K", "Half marathon" and "Marathon" keep their names. A total is never rounded up to its target: 99.96 of 100 km shows 99.9.

All screens lay themselves out from the window size, without fixed widths (RA-56).

## Medal

`assets/medal.png`, downloaded by Bar (512 × 512, transparent, gold with a red ribbon). It is shown in its own colours, never tinted: Reached list, full-screen moment, and the More row (`keepColors`). The 28 Achievements badges don't change.

Before release (RA-33): check its licence or credit together with the other downloaded icons.

## Data

New synced table `targets` (Supabase + SQLite):

| Column | Meaning |
|---|---|
| `id` | uuid, made on the phone |
| `kind` | `km` · `runs` · `run` |
| `period` | `week` · `month` · `year`; null for `run` |
| `repeats` | boolean; false for `run` |
| `goal_km`, `goal_runs`, `goal_sec` | what to reach; unused ones are null |
| `starts_on` | day it was made; Try again sets it to today |
| `due_on` | optional "by" date, `run` only |
| `ended_on` | day it was stopped; null = not stopped |
| `position` | order in the list, lowest = main |
| `celebrated_on` | date of the last reaching run already celebrated |
| `deleted` | removed; a flag, so other phones learn about it |
| `user_id`, `updated_at` | as in the other tables |

Row Level Security: own rows only. A coach setting targets (RA-54) can add a column later.

Progress, reached periods and medals are never stored.

**Stopped targets** count runs up to and including `ended_on`.

**What is celebrated:** the latest reached period, when it starts after `celebrated_on` (or nothing was celebrated yet). For one run: when `celebrated_on` is null. Comparing with a run's date, not a period key, means a changed first weekday doesn't celebrate the same week twice. Stopped targets are never celebrated.

**Migration** `supabase/migrations/2026-12-15-targets.sql`. **Bar runs it before opening the new code**: a change sent to an unknown table is marked failed for good. SQLite goes to v14. JavaScript only, no new build.

## Code

- `src/targets/targets.ts` — pure: types, `standing(target, runs, weekStart, today)` → progress, reached periods, state (running / reached / passed / ended); list order; what to celebrate; the form check.
- `src/targets/suggest.ts` — pure: the suggestions.
- `src/targets/words.ts` — pure: names and texts.
- `src/targets/targets.check.ts` — self-check for all three.
- `src/store/useTargetStore.ts` — like `useShoeStore`: `writeChange` then `syncNow()`.
- `src/components/TargetCard.tsx` — the lime / lavender card and the rows.
- `src/achievements/badges.ts` — `timeFor()` split so any distance can be asked, not only badge distances. Badge results stay the same.
- `src/achievements/useAchievements.ts`, `news.ts`, `app/achievements/new.tsx` — the waiting moment becomes a short queue: targets first, then the badge moment. It is checked at the same point as today, after sync, import and the `bests` backfill.
- `src/db/` — the table in `schema.ts`, `queries.ts` (columns, load, `clearAll`) and `sync.ts`. `useAuthStore.ts` loads and resets the store.

## Errors and edge cases

- The form refuses: no amount, 0 or less, over 10,000 km, over 366 runs, a time over 24 hours, a timed distance under 1 km, a "by" date in the past.
- A time typed as a plain number is minutes ("90" → 1:30:00); otherwise m:ss or h:mm:ss. The line under the form shows how it was read.
- Runs hidden by "Runs to use" don't count, like everywhere in the app. A start date later than a medal's run hides that medal until it is moved back.
- Offline: everything works and syncs later.
- A one-run target reached, un-reached by a deleted run and reached again gets its medal, but no second moment.
- App closed during the moment: it is saved as celebrated when it opens, so it isn't shown twice.

## Tests

`node src/targets/targets.check.ts`: each kind; runs from before the target was made (period yes, one run no); week start Sunday / Monday; year change; exactly on the target and 0.04 km short; repeat over three periods with a gap; Once passed; due date included; 7-day window; stop and edit with and without medals; timed distance from `bests` and from splits; edited run; snap to half; what is celebrated, also after a changed first weekday and when already reached on saving; suggestions with normal, few and no runs, in km and miles.

`src/db/sync.check.ts` and `src/achievements/achievements.check.ts` keep passing; `npx tsc --noEmit` is clean.

**On Bar's phone:** create one of each kind, check the Dashboard card in progress and reached, reach a target with a real run and see the moment once, stop and edit, log out and in again (targets come back), miles, two lime cards.

## Not in this version

Run-type and zone targets, notifications, a target badge in Achievements, choosing your own name, targets set by a coach (RA-54), race predictions as suggestions (RA-31).
