# RA-49 / RA-51 / RA-52 Coach (first version) — design

Date: 2026-12-18 · Branch: `feature/coach` · Status: approved; implemented, waiting for Bar's device test · Builds on `2026-12-16-friends-design.md`

A coach follows their trainees' training: every trainee's runs, a page per trainee and each run exactly as the trainee sees it. Covers the coach parts of RA-49 (requests), RA-51 (what a coach sees) and RA-52 (where a coach sees it).

**Not in this version:** the coach code (RA-50, on hold: Bar first decides who may be a coach and how), a trainee asking someone to be their coach, coach targets (RA-54), comments, groups.

## Decisions (Bar, 2026-12-18)

- **The coach sends the request**, the user approves or declines, like a friend request. No code for now; **anyone can coach**.
- **Trainees have their own segment** on the Runs tab: **Mine | Friends | Trainees**, built for a coach with up to ~100 trainees.
- **Trainees' runs stay out of the Friends feed.** The Trainees segment is the coach's feed.
- **A page per trainee** with Last 30 days, This week, an 8-week distance chart and their runs.
- **A new coach sees all past runs** (from the trainee's start date, `runs_from`).
- **A trainee's run opens the user's own run screen, read-only** (approach 1), so the coach sees it exactly as the trainee does.

## Connecting

- The coach finds someone by exact username (the Friends search). The result gets a second button: **Add friend** · **Coach**.
- A coach request carries no sharing choice: the coach shares nothing with the trainee. It shows under **Sent** on the coach's Friends screen; the coach can cancel it while it waits.
- The receiver sees it under **Waiting for you**: "Avi Cohen wants to coach you. A coach sees all your runs: charts, splits, heart rate, notes, shoe. Never your Apple Health data." **Approve** links them; **Decline** removes the request without telling the coach.
- If the user already has a waiting coach request from that person, searching again points to it instead of sending a second one.
- **Several coaches are allowed.** A coach can also be a friend of the same person; the two links are separate (friend sharing does not change what the coach sees, and removing one keeps the other).
- **Ending it:** the trainee taps **Remove coach**, the coach **Remove trainee**, both with a confirmation. Access stops at once.

## What a coach sees

Everything on the trainee's runs, as the trainee sees it:

- every field of the run with the trainee's manual edits (`runs.edits`) applied, never the raw values behind them;
- run type and sub-type (names and colours from the trainee's run types), Watch steps, splits, segments, heart rate chart and zones (computed with the trainee's zone starts), elevation, cadence and stride, notes, shoe (brand, model, own name), **calories and weather**;
- run insights (RA-36), compared with the trainee's own earlier runs;
- the map placeholder.

Never: Apple Health data (resting HR, HRV, sleep, steps, VO2max, weight), date of birth, email, zone settings themselves, targets, achievements, linked apps. Runs before the trainee's start date are never shown.

The trainee sees nothing of the coach's runs through the coach link.

## Screens

**Runs tab.** The switch becomes **Mine | Friends | Trainees**; Trainees appears once the user has at least one accepted trainee. Moving off Mine leaves Select / Compare mode, as today. The Runs tab dot also lights for a waiting coach request.

**Trainees segment.** A search box (matches first or last name or username, typed anywhere in it), then one row per trainee, sorted by their latest run, newest first: initials, full name, "Last run today · Intervals" (or "No runs yet"), km and number of runs this week (the viewer's units and week start), and a **lime dot** when the trainee has a run the coach hasn't opened. Pull to refresh.

**Trainee page.** Header: initials, full name, `@username`, "Your trainee since Dec 2026". Then:
1. **Last 30 days** (lime): distance, runs, average pace, main zone share; same card as the Dashboard.
2. **This week**: distance and runs.
3. **Last 8 weeks**: one bar per week of distance, drawn with the shared `Chart` component.
4. **Runs**: newest first, name or type, day and time, distance and pace, lime dot on runs not opened yet. Tap → the run screen.
5. **Remove trainee** at the bottom.

**A trainee's run.** The user's own run screen (`app/run/[id].tsx` and its Splits, Zones, Segments sub-screens), read-only. Hidden: Edit, the run type / sub-type / shoe pills as buttons (shown as plain text), Compare, kudos, badges won on the run, the "Default for which runs?" flow. The Sub-type screen is not reachable.

**Trainee's Friends screen.** A **Your coach** section (one row per coach) between Waiting for you and Your friends. A coach's page shows what a coach sees and **Remove coach**.

**Coach's Friends screen.** Waiting coach requests under **Sent**, marked "Coach".

Empty states: none needed for the segment, since it only appears with a trainee. A trainee without runs: "No runs from Dana yet."

## Privacy: how it is enforced

Same rules as Friends: `runs`, `profiles`, `shoes`, `run_types` keep their own-rows-only rules (row rules can't hide columns, and `pullSince()` would mix trainees' runs into the coach's own history, totals, badges and targets). Everything goes through `security definer` functions with an empty `search_path`, executable only by signed-in users, that check `auth.uid()` themselves. The new table has Row Level Security on and no direct access.

| Function | Does |
|---|---|
| `send_coach_request(user)` | creates the request; refuses yourself; says how you are connected if a coach link already exists or waits |
| `approve_coach(coach)` | only the trainee can |
| `remove_coach(other)` | decline, cancel and remove, from either side |
| `trainees_home()` | the caller's accepted trainees: names, username, since, latest run date and type, this week's distance and runs (week start passed in by the phone) |
| `trainee_data(trainee)` | only for an accepted coach: the trainee's runs from `runs_from` on with edits applied, their run types, shoes and zone starts |

`friends_home()` and `find_user()` also return coach links and waiting coach requests, in both directions.

`trainee_data` builds each run from an explicit list of fields, like `shared_run()`, so a column added to `runs` later stays private until someone adds it there.

## Data

Migration `supabase/migrations/2026-12-18-coach.sql`. **Bar runs it before opening the new code.** No change to existing rows.

- `coachings`: `coach`, `trainee`, `accepted_at` (null = waiting), `created_at`. One row per pair (`coach`, `trainee`); a check refuses coaching yourself. Deleted with either account.
- Index on `runs (user_id, started_at)` for the trainee list and pages.
- No SQLite change: trainees, their runs and requests are **never written to SQLite**.

On the phone, the runs a coach has opened are remembered per trainee in local storage on the phone only (for the lime dots); a new phone starts with every run marked new.

## Code

- `src/coach/coach.ts` — pure: server answer → trainee rows and runs, search match, sort by latest run, week / 30 days / 8 weeks totals, unopened runs. Self-check `src/coach/coach.check.ts`.
- `src/api/coach.ts` — the calls above.
- `src/store/useCoachStore.ts` — in memory only: trainees, loaded trainee data, opened runs. Emptied on logout.
- `src/run/RunSource.tsx` — context with the run, the other runs, run types, shoes, zone starts and `readOnly`. The user's own runs fill it from the stores (no change in behaviour); a trainee's run fills it from `trainee_data`.
- `app/run/[id].tsx` and `app/run/[id]/splits.tsx`, `zones.tsx`, `segments.tsx` — read from `RunSource` instead of the stores.
- `app/trainee/[id].tsx` (page), `app/trainee/[id]/run/[run].tsx` (wraps the run screen with the trainee's source), `src/components/TraineesList.tsx` (the segment).
- `app/(tabs)/runs.tsx`, `app/friends/index.tsx`, `app/friends/[id].tsx`, `src/store/useFriendsStore.ts` — the third segment, the Coach button, Your coach, the dot.

JavaScript and SQL only. No new package and no new build.

## Errors and edge cases

- **Offline:** the Trainees segment and pages keep what was loaded since the app opened, with "Couldn't load your trainees. Check your connection and pull down to try again." Mine works as today.
- **Removed while looking:** the trainee's page and runs close with "Dana isn't your trainee any more."
- **Both directions at once** (A asks to coach B while B asks to coach A): two separate links, both allowed.
- **Logout during a call:** the answer is dropped, so it can't show up for the next user.
- **Trainee changes runs_from, edits a run or deletes a run:** the coach sees it at the next load of that trainee.
- **Refresh:** `trainees_home()` runs when the Trainees segment opens and on pull to refresh; `trainee_data` when a trainee page opens and on pull to refresh there. No live update.

## Tests

- `node src/coach/coach.check.ts`: search match, sort order, week / 30 days / 8 weeks totals in km and miles and both week starts, unopened runs.
- `supabase/tests/coach.sql` (three test users, rolled back): a stranger and a waiting request get nothing; only the trainee can approve; the coach gets every run from `runs_from` on with edits applied, calories and weather; the trainee gets nothing of the coach; a removed link stops access; a friend who isn't a coach gets only their shared fields; direct reads of `coachings` and of others' `runs` return nothing. `supabase/tests/friends.sql` keeps passing.
- `npx tsc --noEmit` clean; all existing self-checks pass.
- **On the phone, with two accounts:** request, cancel, decline, approve; segment, search, dots; trainee page numbers vs the trainee's own Dashboard; a trainee's run vs the same run on the trainee's phone (zones, insights, edits, miles on one side); read-only (no edit paths); remove from both sides; own runs unchanged.

## Changes while planning (2026-12-18)

Bar to confirm in the review. The code follows these; the text above is the first draft.

1. One function `coach_home(week_from)` gives trainees, coach requests both ways and coaches. `friends_home()` stays untouched, so the Friends checks keep passing as they are.
2. Lime dots: per trainee the phone remembers the newest run start the coach has seen on their page (`seen`). A run is "new" when it started after that; opening the page counts as seeing them. A phone that never opened a trainee's page shows the dot on the trainee's row but no dots on their runs.
3. `seen` is kept in the `sync_state` table (`getMeta` / `setMeta`), wiped when another user signs in. It holds only dates.
4. Your coach: no separate page. The row on the Friends screen says what a coach sees and has **Remove**.
5. The trainee page cards are simple versions, not the Dashboard's full cards (those read the user's own stores). The 8-week bars are drawn like the Dashboard's week bars (Views), not with `Chart`.
6. Removing a trainee or a coach goes through one function, `remove_coaching(coach, trainee)`, with both ids, because two people can coach each other.
7. `trainee_week` also sends `lastDay` (the run's own date) and "Last run today / yesterday" uses it, so a run just after midnight isn't called "yesterday" (`lastAt` is UTC and stays for sorting and dots).
8. A trainee's sub-types (`eff`) are worked out once when the data loads (`fromServer`), not per screen.
9. Removing a trainee also drops their runs from memory (`useCoachStore.drop`).
10. Searching someone who sent you a friend request still shows the card, so the Coach button is there.

## Before the public release (RA-33)

Who may coach (and the coach code, RA-50), blocking a user, a limit on searches and requests, and coaching in the privacy policy.
