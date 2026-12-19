# RA-54 Coach sets targets — design

Date: 2026-12-19 · Branch: `feature/coach-targets` · Design agreed with Bar in chat; this written version waits for his review.
Builds on RA-23 (`2026-12-15-personal-targets-design.md`), RA-49 (`2026-12-18-coach-design.md`) and RA-58 (`2026-12-19-target-reached-design.md`).

## Goal

A coach sets a target for a trainee. The trainee gets it as a normal target; the coach controls it and follows its progress.

## Decisions (Bar, 2026-12-19)

- The target is **active at once**. No accept step; a notice waits under the bell.
- The trainee can **only remove** it (or make it their main target). The amount, period and dates belong to the coach.
- A coach sees **only the targets they set**, never personal ones or those of another coach.
- When coaching ends, the trainee **keeps** the targets as normal personal ones.

Left out: push notifications (RA-59), kudos on targets, one target for several trainees at once.

## Coach

**Trainee page** (`app/trainee/[tid].tsx`): a section **Targets** above Runs, with **Set target**.

| State | Card shows | Tap |
|---|---|---|
| Running | name, progress, days left, "Reached 3 times" if it was | Edit · Remove |
| Reached for this period, Repeat | "Reached on Dec 17 · Back on Dec 21" | Edit · Remove |
| Reached, Once or one run | "Reached on Dec 17" | Remove |
| Date passed | "Date passed" | Edit · Remove |
| Removed by the trainee | "Removed by Noa", ✕ clears it | – |

- **Form:** the existing `app/targets/edit.tsx`, opened with the trainee's id. Suggestions and the "So far this week" line use the trainee's runs. Distances use the coach's unit.
- **Edit:** same rule as a personal target. Never reached: changed in place. Reached before: the old one stops, the trainee keeps its medals, and a new one takes its place in the list.
- **Remove:** always asks. Never reached: gone for both. Reached before: it stops, leaves the coach's page, and the trainee keeps the medals.
- **Online only**, like every coach action. A failed save keeps the form open with "Couldn't save. Check your connection and try again."
- At most **20** targets per coach and trainee on the coach's page. At the limit: "Remove a target first. You can have 20 for each trainee."

## Trainee

- **Targets list and Home:** like any target, with "From Dana" on the card. Without internet the name may not be known yet: "From your coach".
- **Place:** last in the list, so it is the main target only when there is no other.
- **Tap:** Make main · Remove. **Swipe:** Remove only. No Edit, Stop, Try again or New date.
- **Remove:** always asks. With medals it offers "Remove, keep its medals" and "Delete with its medals". Works offline like any target change.
- **Bell:** group **New targets**: "40 km a week · Set by Dana" or "Changed by Dana". It lights the same dot as requests. Opening the bell marks them as seen; they stay on the page until it closes. Tap opens Targets.
- **Reached:** same full-screen moment and medals. If it was already reached when the coach set it, no moment, as with personal targets.
- **Coach request text** (`COACH_SEES`) also says that a coach can set targets. Current trainees are not asked again: a coach learns nothing new about their runs.

## Data

Two columns on `public.targets`, also in SQLite and in `COLS.targets`:

- `set_by uuid null references auth.users on delete set null`: the coach; null = personal.
- `notice text null check (notice in ('new', 'changed'))`: not seen by the trainee yet.

A row with `set_by` that is `deleted` or has `ended_on` was removed by the trainee. Whatever the coach removes or replaces loses its `set_by`, so it leaves the coach's page.

**The table keeps its own-rows-only rule.** Coaches go through `security definer` functions that check `private.coaches()` and lock the coaching row, so a target can't be saved while the coaching is ending:

- `set_coach_target(trainee_id uuid, target jsonb, replaces uuid default null)`: creates or changes a target in one transaction. `replaces` stops the old one and takes its position. Sending the same id again (a retry) is safe. An id that belongs to anyone else is refused. The server repeats the checks of `problem()` and the limit of 20. Returns `'ok'`, `'full'` or `'gone'` (not their coach, or the target isn't theirs any more).
- `remove_coach_target(trainee_id uuid, target_id uuid, keep boolean)`: clears `set_by`; `keep` sets `ended_on`, otherwise `deleted`. Also clears a "Removed by Noa" card, without changing what the trainee chose.
- `trainee_data()` also returns `targets` (only `set_by = auth.uid()`) and `weekStart`.

**Trigger on `targets`:** for writes that come straight from the app, `set_by` can't be set or changed, and while it is set the goal fields and `starts_on` keep their values. Position, `celebrated_on`, `ended_on`, `deleted` and clearing `notice` stay allowed. So "only remove" also holds for an older app version.

**When coaching ends:** a trigger on deleting a `coachings` row clears `set_by` and `notice` on that coach's targets. It covers every way a link can end, account deletion included.

## Same numbers on both phones

Progress stays computed, never stored. The coach's phone runs `standings()` on the trainee's runs it already has. Three gaps to close:

1. **Fastest stretches:** `private.coached_run()` sends no `bests`, so "5K under 25:00" could differ. It will send `bests`, and `edits` with only `distanceKm` / `timeSec` when those were edited: `timeForKm()` needs to know. Their values are already in the run, so the coach learns only that they were edited.
2. **Week start:** the coach's target cards use the trainee's `week_start`. It is null when never chosen; the trainee's phone then saves its region's default once, as soon as it has a coach's target. Until then the coach's own setting is used. The page's other cards keep the coach's weeks.
3. **Late update:** an older app drops the unknown columns when it syncs. Adding the columns in `schema.ts` also deletes `pulled:targets`, so every target is downloaded again once.

## Code

- `src/targets/targets.ts`: `set_by` and `notice` on `TargetRow`; pure helpers for what each side may do and the coach's card states.
- `src/targets/words.ts`: the new texts.
- `src/coach/coach.ts`: `targets` and `weekStart` in `TraineeData` / `TraineeSet`, with defaults for a server without the migration.
- `src/api/coach.ts`: the two calls. `src/store/useCoachStore.ts`: save and remove, then reload the trainee.
- `src/store/useTargetStore.ts`: refuses edits of a coach's target; marks notices as seen.
- `waiting()` in `src/friends/friends.ts` also counts new targets.
- Trainees' targets stay in memory only, never in SQLite.

## Testing

- Self-checks: `targets.check.ts` (card states, what each side may do), `coach.check.ts` (edited and measured 5K give the trainee's result, the trainee's week start, an older server), `friends.check.ts` (bell), `sync.check.ts` (new columns, targets pulled again).
- New `supabase/tests/coach-targets.sql`: a stranger, a friend, a waiting coach and a former coach can't set, change, remove or read; a coach sees no personal target and none of another coach; a trainee can't change the goal or `set_by`, and can remove; retry; limit; end of coaching; account deletion. Then run `coach.sql`, `people-links.sql`, `friends.sql` and `routes.sql` again.
- Phone test with two accounts: set, change, remove from both sides, reach a target, a 5K time on both phones, offline removal, end the coaching.

## Release

1. Run `supabase/migrations/2026-12-19-coach-targets.sql` **before** the update.
2. `eas update --branch preview --environment preview`. JS only: no new build, build 1.4.0 stays.

Docs: `architecture.md` (Personal targets, Coach), `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`. Jira RA-54: a draft for Bar to approve.
