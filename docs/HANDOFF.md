# Chronodrom — Session Handoff (2026-11-25)

Read this first, together with `CLAUDE.md` and `architecture.md`. It captures the state of work and the decisions made in the previous Claude Code (CLI) session, which a new session cannot see.

## Working rules (from Bar — always apply)

- **Git (since 2026-12-13):** Claude commits itself after Bar OKs the commit split + messages; push only when Bar says. Several commits split by subject. Changes reach `main` through PRs, never a local merge. **No `Co-Authored-By` / AI attribution** in commit messages or PR descriptions.
- **Branch check first:** read `.git/HEAD` (file read, not git). Branch per task, `feature/<name>`. Wrong branch → stop and tell Bar.
- **Subagents:** Sonnet minimum, never Haiku.
- **Jira:** write a user story into a ticket only after Bar approves the draft.
- Keep `architecture.md` and `CLAUDE.md` updated after design decisions.
- Bar works on Windows (no Mac), tests in the installed preview build on his iPhone (JS changes via `eas update --branch preview --environment preview`), not `expo start` (Bar, 2026-12-16). Explain concepts alongside technical decisions.
- Never generate image assets — ask Bar for them.

## Next session: start here (updated 2027-01-02)

`feature/ui-ux`, `feature/comments` and `feature/merge-runs` are merged into `main` (PR 73, 2027-01-02), `feature/small-ux` too (PR 74).

**Next (Bar, 2027-01-02):** adding a friend to a run, on its own branch after this one; not designed yet.

### 2027-01-02: compare with a friend (RA-53), `feature/friend-compare` (cut from `main`)

- One of my runs with a run of a friend or trainee: from their run (Compare at the top right) or from my own run / the result (switch My runs | People). Bar approved from a clickable mockup. Spec and plan `2027-01-02-friend-compare`. JS only, no migration, no new build.
- tsc, all 50 self-checks and the iOS bundle pass. An independent review found no leak; one bug (the sheet could get stuck on People) and its small points are fixed. Left as is: a trainee who removes me can still be compared until the app asks the server again, as on their run screen.
- Published to 1.7.0 by `eas update` (2027-01-02). **Not seen on a phone yet:** the list is in the spec, §7.
- **Jira:** RA-53 is still To Do; its text says "anyone who shares with me". New text needs Bar's OK.

### 2027-01-02: small UI changes and share cards, `feature/small-ux` (merged)

- From two clickable mockups Bar approved: kudos and comments in one line under the numbers, splits bars across or upright, a video that plays in Share, four new share cards (Splits, Achievement, Workout, Race; no photo card, Bar), photos on the full screen, the map on every row, hold a run for a menu, pull down on Home, a comment leads to its run, a friend's run with one Details card, kudos and comment numbers on own rows. Spec `2027-01-02-small-ux-design.md`. JS + one SQL function, no new build.
- **Setup (done by Claude):** `2027-01-02-my-reactions.sql` is in Supabase; `comments.sql` passed there. It only adds a function that reads, so the other SQL tests were not run again.
- tsc, all 50 self-checks and the iOS bundle pass. An independent review found six points, all fixed (the worst: two share pictures could get the same file name). Published to 1.7.0 by `eas update` (2027-01-02).
- **Not ticked off one by one on the phone** ("Looks good", Bar): the list is in the spec, §6. Most at risk: the hold menu (`Link.Menu`, first use in the app), the icon switch and the slider (`@expo/ui`), the video preview's smoothness.
- **After Bar's first look (2027-01-02):** the fade covers only the numbers; all splits in one card without scrolling, few bars wider and in the middle, no "longest bar" line; Change type in the hold menu leaves the run without blocks; the video waits for the play button. "Looks good" from Bar after that (2027-01-02); the distance, time and heart rate under a tapped bar are gone too.
- The texts on the Achievement card say "My fastest 5K" (the mockup said "Your").

**Still open: Bar tests the notifications on his phone (2027-01-02):** the list "Run reminder and notification buttons (RA-59)" below. All four branches of build 1.7.0 are merged: `photo-native`, `avatars`, `run-photo`, `race-cards`.

### 2027-01-01: merge runs (RA-66), `feature/merge-runs` (cut from `feature/comments`)

- Runs recorded in parts become one, with undo: splits and all numbers over the whole run, each run a segment (or its own steps), labels Work / Warm-up / Recovery / Cool-down. Runs → ••• → Select runs → Merge. Spec and plan `2027-01-01-merge-runs`; mockup approved by Bar. JS + one SQL migration, no new build.
- **Setup (done by Claude, 2027-01-01):** `2027-01-01-merge-runs.sql` is in Supabase; `merge.sql` passed there, and every function, trigger and the view are the same as in the local database where all nine SQL tests passed (the other eight were not run again in Supabase). Then the `eas update` to 1.7.0.
- tsc, all 49 self-checks and the iOS bundle pass; the nine SQL tests pass on a local Postgres (PGlite), fresh and migrated. An independent review found six points and four small ones: all fixed, except that a run from an app without distance samples leaves the merged run without splits (on purpose).
- **Not seen on a phone yet.** First the three runs of 28 December: 8.56 km, 58:08, km times against Apple Fitness. Then: every chart and the map, a label, undo; a run with a Watch workout inside; a friend's and the coach's view; aeroplane mode; miles; VoiceOver; the page opening after Merge.
- **PRs:** `feature/ui-ux`, `feature/comments`, then this.
- **Jira:** RA-66 is still To Do; its text fits what was built, except best times (only across breaks under 1 minute) and race results (can't be merged).

### 2027-01-01: comments on runs (RA-52 + RA-75), `feature/comments` (cut from `feature/ui-ux`)

- Written and ready-made comments on a friend's, a trainee's and my own run; everyone who sees the run reads them all, also a coach's (Bar). Only the run's owner gets a message, without the text. Spec and plan `2027-01-01-comments`; mockup approved by Bar. JS + one SQL migration, no new build.
- **Setup (done by Claude, 2027-01-01):** `2027-01-01-comments.sql` is in Supabase, the eight SQL tests passed there, then the `eas update` to 1.7.0.
- tsc, all 47 self-checks and the iOS bundle pass. An independent review found no privacy hole; its five points (stale refresh, bell dot, number under a run, name in the message, scrolling with the keyboard) are fixed.
- **Not seen on a phone yet.** Two accounts: write, ready-made and delete as a friend; answer and delete as the owner; the coach's line; report; the number in the feed after going back; bell and dot; the message with the app closed, and its switch; a tap on a friend, a trainee and a stranger; five long lines with the keyboard open; aeroplane mode (the text stays); VoiceOver.
- **PRs:** `feature/ui-ux` first, then this.
- **Release (RA-33 / RA-86):** block a person, a filter for offensive text, a contact address, somebody who reads `comment_reports` (nobody is told today), comments in the privacy policy.
- **Jira:** RA-52 and RA-75 still have the old texts; new ones need Bar's OK.

### 2027-01-01: loading and small animations (RA-87 + RA-74 + RA-78), `feature/ui-ux`

- Skeletons with a light sweep instead of spinners, the runner (lap = known progress, from behind = unknown), and kudos, route drawing and the swinging medal. Bar chose from moving mockups. Spec and plan `2027-01-01-ui-ux`. JS only, no migration, no new build.
- After login the app waits up to 15 s (before: 5 s) for the first sync, so a slow connection no longer asks for details that were filled in already.
- tsc, all 45 self-checks and the iOS bundle pass; the runner was drawn on the PC from the real code. Published by `eas update`; "looks good" on Bar's phone (2027-01-01). Not ticked off one by one: the list is in the spec, §5 (the medal, the runner during a real import).
- **Home bar** (Bar, same day): bell on the left, profile photo on the right; they open the same pages as in People and More. "Looks good" on the phone (2027-01-01).

### 2027-01-01: clearer answers (same branch `feature/ui-ux`)

- Requests (Decline | Accept, undo, "You and Dana are friends"), Add friend → Requested, Interested | Signed up that can be tapped off, race invitation answered in its card, New run card with blocks and the effort from 1 to 10. Bar approved from tappable mockups. Spec `2027-01-01-answers-design.md`. JS only, no migration, no new build. Not seen on a phone yet; the test list is at the end of the spec.

### 2027-01-01: "unslop your UI" pass (same branch `feature/ui-ux`)

- The app was checked against the 50 points of gokhan's five videos (x.com/gkurttech; written version github.com/una/unslop-ui). Built after Bar's OK: no slogans, no arrows on buttons, one way to write a run's time, clear errors, shorter lines, no capitals, same corners, facts in columns, form errors at the field, the last view is remembered. **Kept by Bar:** the comment button. Left because Bar chose them earlier: centred table numbers, coloured icons in More, the light sweep, the animations. JS only.

### 2027-01-01: Home distance card and run screen (same branch `feature/ui-ux`)

- From a clickable mockup Bar approved: Home's week and 30 days are one card with a switch; run screen with type / workout / shoe tiles, one Details card, a pace switch Structure | Splits (bars per km), How it felt last. Average distance and average time are gone from Home. The workout tile was checked on the PC with 12 kinds of sessions. A shoe's colour is in its name only for two or more of the same brand and model. Published to 1.7.0 by `eas update` (2027-01-01) with everything above; **not seen on a phone yet**, nothing after the first six commits is committed. Open: "Cancel" under Sent in the friends list can still end a friendship that was accepted a moment before (the Requested button checks first). JS only.

### 2027-01-01: find people while typing (RA-76, first part; same branch `feature/ui-ux`)

- Search by a part of the username and a profile page for people who aren't connected yet. Bar approved from a clickable mockup, knowing that anyone with an account can now find others by a part of their username (photo, first name, first letter of the last name). Migration `2027-01-01-search-users.sql`. It is in Supabase; `friends.sql` and `people-links.sql` passed there (run by Claude, 2027-01-01). Published by `eas update`; not seen on a phone yet.
- All running times on screen are written 1:16:08 now, totals too.
- **Release (RA-33 / RA-86):** a limit on searches, block, and a switch not to be found.

### 2027-01-01: coach searches a trainee's runs (RA-88), `feature/coach-search` (merged)

- A magnifier on the trainee page opens "Dana's runs": search, filters, Sort by and All time as in the Runs tab, on the trainee's types, sub-types and zones. Bar chose a page of its own; the trainee page keeps its list. Spec and plan `2027-01-01-coach-search`. JS only, no migration, no new build.
- The search and filter state moved out of the Runs tab into `src/runs/useRunSearch.ts`, so the phone test covered both places.
- tsc, all 44 self-checks and the iOS bundle pass; an independent review found three small points, all fixed. Published to build 1.7.0 by `eas update`; phone test: all good (Bar, 2027-01-01).

### 2026-12-31: profile picture (RA-71), `feature/avatars` (merged)

- Photo or initials; ready-made avatars dropped for now (RA-71's text still lists them). Spec and plan `2026-12-31-profile-picture`. Built from `feature/photo-native` (merge that first, with a merge commit).
- **Setup:** the migration `2026-12-31-profile-photo.sql` is in Supabase and the seven SQL tests passed there (run by Claude, 2026-12-31). Left: build 1.7.0 on the phones, then `eas update`.
- An independent review found no security hole and eight other points (dropped connections, logout during a save, notification links, crop), all fixed.
- tsc, all 43 self-checks and the iOS bundle pass. Nothing seen on a phone yet.
- **Release (RA-33):** report and block; the privacy policy mentions photos.
- **Next:** run photo (RA-70) on `feature/run-photo`; it needs no new build.

### 2027-01-01: run photo (RA-70), `feature/run-photo` (merged)

- One photo per run and a new top of the run screen (photo, else map, with the numbers on it; map card at the end). The coach sees run photos without a new approval (Bar has the trainees' permission); friends only with the new share "Photos". Spec and plan `2027-01-01-run-photo`. Built on `feature/avatars` (merge order: `photo-native`, `avatars`, this).
- **Setup:** the migration `2027-01-01-run-photo.sql` is in Supabase and the seven SQL tests passed there (run by Claude, 2027-01-01). Left: build 1.7.0 on the phones, then `eas update`.
- tsc, all 43 self-checks and the iOS bundle pass. Nothing seen on a phone yet; the header sizes are estimates.
- An independent review found no security hole. Fixed: a failed account deletion left runs pointing at deleted photos; a photo that failed to load offline stayed grey. Open: on the map header the bottom fade likely covers the Apple Maps mark (check on the phone, then change the look); a trainee's run without a photo jumps when its route arrives (left as is).
- RA-70's Jira text still says a run without a photo looks as before; new text needs Bar's OK.
- **Release (RA-33):** report and block; the privacy policy mentions photos.

### 2027-01-01: race cards, race page and race list, `feature/race-cards` (merged)

- Bar's references: two posts by @heyyashd (card swipe; sheet that adds a stop to a list). Home: one photo card per race, swiped, with dots. Calendar: short add sheet, the new race springs in, rows with the day in a circle. Built on `feature/run-photo` (merge order: `photo-native`, `avatars`, `run-photo`, this). JS only, no migration.
- Published to build 1.7.0 by `eas update`; looks right on Bar's phone (2027-01-01). The detailed list below is not ticked off one by one. tsc, all 43 self-checks and the iOS bundle pass.

**Second part (same day, Bar liked the design on his phone):** distance filter in the calendar; race page with tabs Distances / Info / Sign-up / Friends; registration, prices, kit, limits for 183 races in `details.json` (in the app); the race list checked against the organisers' pages and grown from 183 to 224.
- The races are in Supabase (written by Claude, 2027-01-01; table and `races.json` compared by checksum). Details and design published by `eas update` to 1.7.0. tsc, all 44 self-checks pass.
- "Date not confirmed yet" = the organiser doesn't state the 2027 date. Not in the calendar because no 2027 date is published: Arad-Masada, Bible Marathon and eight abroad. Without distances: Karmiel, Rosh HaAyin, Eitan Run, Givatayim, Behobia, Dam tot Damloop and others.
- Photos for the 29 places that had none: chosen by Bar on a page with free Wikimedia Commons photos, 900 × 563 in `assets/race-cities`, credits in `photos.json` and `races.json`. They are only in the app, not in the bucket: a phone without the update shows the code tile.
- Home race cards now move like the iPhone's widget stack, sideways (Bar's recording): `stacked()`; the lean and the light are gone. Calendar: menu "Go to month" in the bar; the number on top counts to my next race from the month shown, this month's distance is the small line below.
- Prices and registration get old: read them again before the release, and from time to time.

### To test on the phone, all together (Bar, 2026-12-31)

Run reminder and notification buttons (RA-59):
- [ ] The reminder comes one hour after a run loaded.
- [ ] Its text after adding only the type asks just for the effort.
- [ ] No reminder after adding both type and effort.
- [ ] Several runs together.
- [ ] Each button with the app closed: Confirm type, Open app to rate, Accept (friend, coach), I'm in / No thanks (race), Give kudos (friend's or trainee's run).

Build 1.7.0:
- [ ] It installs and opens on both phones.

Profile picture (RA-71, once it is built and sent by `eas update`), two accounts:
- [ ] Add from the library (square crop); add with the camera.
- [ ] Change it; remove it (initials come back).
- [ ] Refuse the camera: the alert opens Settings.
- [ ] Aeroplane mode: an error, and the old photo stays.
- [ ] The other account sees it in username search, the friends list, the feed, the person page, the trainee page and a race.
- [ ] Delete a test account with a photo: its folder in the `avatars` bucket is empty.

Run photo (RA-70), two accounts:
- [ ] Add from the library and with the camera; change; remove.
- [ ] A landscape and a dark photo: what is cut, the status bar and buttons stay readable.
- [ ] A run without a photo: the route sits between the bar and the numbers, the Apple Maps mark isn't covered.
- [ ] A treadmill run looks as before; tap photo = whole photo, tap map = live map.
- [ ] Aeroplane mode: an error on save; a photo seen before still shows.
- [ ] Friend: sees the photo only with "Photos" on; coach sees it; delete an account with run photos.

Race cards (`feature/race-cards`):
- [ ] Home with one race (no dots) and with several: swipe both ways, the next card grows into the frame, dots; text readable on a bright photo.
- [ ] + in the calendar: Cancel and Save show in the short sheet, the keyboard covers nothing, More details makes it taller.
- [ ] Save a race in this month and in another month: tile and row come in. Also on a day that already has a run.
- [ ] Change a race of the list and one added by hand from the race page.
- [ ] Go to month: a far month, a past year, back with Today.
- [ ] Distance filter: month grid and list, "Next one", a race opens on that distance.
- [ ] Race page: marker slides, a race with and without details, a race by hand, Register opens the site, Friends with and without my race.

### START HERE: where the last session stopped (2026-12-27)

- **2026-12-31, `feature/photo-native` (build 1.7.0, the native part of RA-71 and RA-70):** adds `expo-image-picker` (library + camera), `expo-image-manipulator`, `expo-image`, `expo-constants`; `newArchEnabled` and the background-loading clean-up are gone. The features come after, on `feature/avatars` then `feature/run-photo`, sent by `eas update`. Code that imports these packages only reaches 1.7.0.
  - Left out on purpose (Bar): the 16 Expo packages that are behind; with a later build.
  - Not designed yet. Profile picture first (easier: two circles in `Person.tsx`, `private.person` in `schema.sql`). Bar provides the avatar images. Decided (Bar, 2026-12-31): anyone who finds a user by username sees the picture; report and block come with the release (RA-33), not with this work.
- **Now (2026-12-27), `feature/run-reminder` (RA-59, merged):** runs load when the app is opened; loading in the background is out (it worked, but 64 minutes after the run). One hour after a run loaded a message asks for what is missing: type, effort or both. Holding it shows "Confirm type: Long" (when the app has a guess) and "Open app to rate". Other messages got buttons too: Accept (friend, coach), I'm in / No thanks (race), Give kudos (friend's or trainee's run). No new build.
  - `supabase/migrations/2026-12-27-notification-buttons.sql` is in Supabase (run by Claude, 2026-12-27; every function of `schema.sql` is the same there, `notifications.sql` passed). The server buttons show once the `eas update` is on the phone. From now on Claude runs migrations and SQL tests itself, after Bar's OK.
  - tsc, all 43 self-checks and the iOS bundle pass; the seven SQL tests pass on a local Postgres, fresh and migrated. **Not tested on a phone yet:** each button with the app closed, the reminder after an hour, its text after adding only the type, no message after adding both, the button with the app closed, several runs together.
  - Friends and coaches hear about a run only once the runner has opened the app, and not at all when that is more than 24 hours after the run started.
  - The next native build no longer has the Health background right (`app.json`) nor `plugins/background-start.js`. Remove the clean-up (`WATCHING` in `importRuns.ts`) with it.
  - No buttons for the effort (Bar): it is a number from 1 to 10.
- **Before that (2026-12-25), `feature/race-friends` (RA-68, part B, merged):** same spec and plan as `feature/races` below (plan Tasks 8 and 9). Add friends to a race, "I'm in" / "No thanks" on Home and in the calendar, who runs with me on the race page, the message with its switch "Race invitations". JS + one SQL migration, no new build.
  - **Setup that was needed (done):** `supabase/migrations/2026-12-25-race-friends.sql` in Supabase **before** the `eas update`, then the seven SQL tests.
  - tsc, all 43 self-checks and the iOS bundle pass; the seven SQL tests pass on a local Postgres, fresh and migrated, and catch faults planted on purpose. An independent review found no leak and no data loss; its four findings are fixed.
  - **Migration, the seven SQL tests in Supabase and the phone test: all passed** (Bar, 2026-12-27). In Supabase a signed-out user has no rights at all on new tables, so a test must not read one inside an `assert` (`pg_temp.hidden()` in `races.sql`).
  - The message says "Dana added you to Tel Aviv Marathon", without "the", because names typed by hand would read wrong with it.
  - **Release (RA-33):** names of races typed by hand reach friends (report and block rules); the privacy policy mentions invitations.
- **Before that (2026-12-25), `feature/races` (RA-67 + RA-68, part A, merged):** spec `docs/superpowers/specs/2026-12-25-races-calendar-design.md` (approved), plan `docs/superpowers/plans/2026-12-25-races-calendar.md`. Calendar with past runs and coming races, race page, my races, countdown on Home, results. JS + SQL, no new build.
  - **Tested on Bar's phone (2026-12-25, "all good").** Migrations run, 183 races and 159 photos in Supabase. After the test the photos and shoe logos moved into the app (about 15 MB), because they loaded late; that version is published, seen on the phone and fine.
  - **Race list:** change only `supabase/race-data/races.json`, then `node scripts/gen-races.mjs` and run the data SQL again. 12 races wait for a date, 24 are "Date not confirmed yet", 131 have no start time. Bar hasn't said whether he checked `REVIEW.md`.
  - **Ideas for later (Bar):** expected conditions (weather) on the race page, a list that updates itself.
  - **Release (RA-33):** photo credits stay visible; the privacy policy mentions races.
- **Before that (2026-12-25), `feature/type-colors` (RA-64 + RA-65, merged):** spec `docs/superpowers/specs/2026-12-25-type-colors-design.md` (approved), plan `docs/superpowers/plans/2026-12-25-type-colors.md`. More → Run types: 28 colours per type, a used colour is swapped after a question. The consistency map has a switch Distance | Run type. JS only, no migration, no new build.
  - tsc, all 42 self-checks and the iOS bundle pass. Phone test: all good (Bar, 2026-12-25).
- **State of build 1.6.0 (Bar, 2026-12-25):** on Bar's phone, opens normally. The notifications migration and all six SQL tests are done.
  - **Tested on the phone and fine:** recap story, saving the video, One card, route replay, the kudos notification.
  - **Still open:** the "Your 2026 is ready" message, and the other messages about friends and coaching.
  - **Later:** better wording for the kudos message (needs a SQL migration, no build).
  - **Later, together with the next native build:** update the 16 Expo packages that are slightly behind, add `expo-constants` to `package.json`, remove `newArchEnabled` from `app.json`.
- **Before that (2026-12-25), `feature/video-recap` (recap video + vibrations, merged):** spec `docs/superpowers/specs/2026-12-25-recap-video-design.md` (approved), plan `docs/superpowers/plans/2026-12-25-recap-video.md`. The recap opens as a full-screen story (tap, hold, X) with Save video below it; Bold / Light, Hide route and One card are in its ••• menu; nine cards in Bar's order, four of them new (all numbers, average run, time on your feet, when I run); the video can be saved. Small vibrations in three places (`expo-haptics`).
  - **Setup that was needed (done):** spec §6 (migration, then the one build 1.6.0).
  - tsc, all self-checks, the iOS bundle and the native config pass; three independent reviews (Swift, app, story page), findings fixed. Phone test: see "State of build 1.6.0" above.
  - Jira RA-59 still has the old text; Bar hasn't answered whether to update it.
- **Before that (2026-12-25), `feature/notifications` (RA-59, merged):** spec `docs/superpowers/specs/2026-12-25-notifications-design.md` (approved), plan `docs/superpowers/plans/2026-12-25-notifications.md`. A message for every new run, achievement, request, kudos, friend's or trainee's run, coach target, daily review and year recap, each with its switch under More → Notifications, plus one switch per person. New runs load in the background.
  - **Don't publish an `eas update` for 1.5.0 from `main` any more:** `app.json` says 1.6.0, updates only reach the new build.
  - **Setup that was needed (done):** `supabase/migrations/2026-12-25-notifications.sql`, the six files in `supabase/tests`, build 1.6.0. **Phone test (plan Task 10): partly done**, see "State of build 1.6.0" above. The loading times are at the bottom of More → Notifications (preview builds only).
  - tsc, all 39 self-checks, the iOS bundle and the native config (push + Health background) pass; the six SQL tests pass on a local Postgres, fresh and migrated. Real delivery works for the kudos message.
  - An independent review found nine points, all fixed. The big one: iOS can wake a closed app without a screen, and Expo 58 starts our code only with one. `plugins/background-start.js` adds that start. The build compiles and the app opens normally; **still to test** is the start without a screen: use other apps for some hours until iOS closes Soleprint (don't swipe it away), finish a run, wait for the message, then open the app: it must show normally, and "Loading times" shows when the run came in. If it fails, remove `./plugins/background-start` from `app.json` and rebuild; runs then load early only while iOS keeps the app in memory.
  - If new runs come too late on the phone, the New run message can be switched off by `eas update`; loading in the background stays.
  - **Release (RA-33):** the privacy policy must mention the push token, the time zone, and that Expo and Apple deliver the messages.
- **Before that (2026-12-25), `feature/year-recap` (RA-69, merged):** spec `docs/superpowers/specs/2026-12-25-year-recap-design.md` (approved), plan `docs/superpowers/plans/2026-12-25-year-recap.md`. "Your 2026" on Home (Dec 26 – Jan 14) and "Your years" under Runs → Progress open five cards that play and can be shared as pictures, in a bold and a light look. JS only, no migration, no new build.
  - tsc, all 37 self-checks and the iOS bundle pass. The finished cards were drawn on the PC with Bar's real 2026 numbers. An independent review found no change in Share run and six points (wrong headline with more than 4 bests, replay on every return, VoiceOver, long type names); all fixed.
  - **Phone test:** "its good" (Bar, 2026-12-25). **Still to see:** the Home card, which only shows from Dec 26 (open it, close it, restart: it stays closed).
  - The current year is in "Your years" all year, from 5 runs on (Bar, 2026-12-25).
  - **Can come later:** friends' recaps.
- **Before that (2026-12-25), `feature/run-screen` (RA-77 + RA-79 + RA-80, merged):** spec `docs/superpowers/specs/2026-12-25-run-screen-design.md` (approved), plan `docs/superpowers/plans/2026-12-25-run-screen.md`. "How it felt" card on the run screen (effort 1–10 and notes, edited on a full-screen page), "How hard was it?" as last step on Home, treadmill in place of the map for indoor runs. JS + one SQL migration, no new build.
  - **Setup that was needed (done):** `supabase/migrations/2026-12-25-run-screen.sql` **before** the `eas update` (a change sent to a missing column is marked failed for good), then the five SQL tests.
  - tsc, all 36 self-checks and the iOS bundle pass; the five SQL tests pass on a local Postgres, on a fresh and on a migrated database. An independent review found no leak and no data loss; its finding about sliding down in a sheet and three smaller ones are fixed. Known limit: a run edit the server refused earlier is replaced by the cloud value when the runs are pulled again after this update.
  - Phone test (plan Task 8 Step 6) and the five SQL tests in Supabase: all passed (Bar, 2026-12-25).
  - **Still to see:** the treadmill on a friend's run. Only the friend's own phone can mark their runs as indoor, so they need build 1.5.0 or later and this update, and have to open the app once. On 2026-12-25 no other account had any marked run.
  - **Accessibility** is its own ticket, RA-81, for the end (before RA-33). Reduce Motion made no visible difference on the effort page.
  - **Release (RA-33):** users can now show each other free text (notes): check Apple's report and block rules. The privacy policy must mention effort and notes.
- **Before that (2026-12-24), `feature/animations` (merged):** spec `docs/superpowers/specs/2026-12-24-animations-design.md` (approved), plan `docs/superpowers/plans/2026-12-24-animations.md`. Ideas from Bar's X bookmarks: a new badge springs in (confetti only for a new 1st place), the podium rises with the run's details on its steps, the big initials shrink into the bar (More now has them too, without the large title), share choices are cards to swipe through. New motion rule: only a new run on Home and an earned achievement move by themselves. JS only, no migration, no new build.
  - tsc, all 35 self-checks and the iOS bundle pass. An independent review found three important points and five minor ones; all fixed except two harmless ones (the bar title on More comes about 12 pt early; a Reanimated warning about the confetti in dev builds).
  - Phone test: all good (Bar, 2026-12-24). Bar noticed that 15 / 10 / 5 min blocks don't line up: equal-width digits push a leading 1 to the right. Lists of names now use normal digits (`listDigits` in `tokens.ts`); not yet seen on the phone. Vibration (haptics) goes with the next native build.
- **Before that (2026-12-24), `feature/share-run` (RA-62 + RA-63, merged):** spec `docs/superpowers/specs/2026-12-19-share-run-design.md` (approved), plan `docs/superpowers/plans/2026-12-19-share-run.md`. Share on the run screen → Map / Sticker / Numbers / Video, then Copy / Save / More; whole route; no Instagram button (needs a Facebook App ID). Hold the route on the live map and slide along it. No migration, no new package.
  - tsc, all 34 self-checks and the iOS bundle pass. Two independent reviews (Swift, app): the important findings are fixed. Build 1.5.0 worked, and the phone test (plan Task 6 Step 4, 12 points) all passed (Bar, 2026-12-24).
  - `app.json` says 1.5.0: `eas update` no longer reaches phones with 1.4.0, they need the new build first.
  - **Open question for Bar:** after sliding to a place and letting go, holding there again shows the next pass (as in the spec). Should it go on with the same pass instead?
  - **Known limits:** zoomed far out on a 400 m track the dot can end on the wrong lap; where the two ways of an out-and-back run lie a few metres apart and the map is zoomed far in, GPS noise can pick the wrong way.
- **Before that (2026-12-19), `feature/coach-targets` (RA-54, merged):** spec `docs/superpowers/specs/2026-12-19-coach-targets-design.md` (approved), plan `docs/superpowers/plans/2026-12-19-coach-targets.md`. A coach sets, changes and removes targets on the trainee page; the trainee gets them as normal targets ("From Dana"), can only make them main or remove them, and sees new ones under the bell. JS + one SQL migration, no new build.
  - tsc, all self-checks and the iOS bundle pass; the five SQL tests pass on a local Postgres. An independent review found no leak; its two important findings and three of four minor ones are fixed, the rest is a known limit in `architecture.md` → Coach. The migration is run in Supabase (Bar, 2026-12-19). **Not yet confirmed by Bar:** the five SQL tests in Supabase. **Phone test still open:** Bar does it later with his trainee (plan Task 5 Step 3); ask him about it, fixes go on their own branch.
  - **Setup that was needed (done):** `supabase/migrations/2026-12-19-coach-targets.sql` **before** the `eas update`.
  - **Next:** notifications (RA-59): own design and a later build; Bar still has to say which ones to send.
- **Before that (2026-12-19), `feature/friends-maps` (merged):** spec `docs/superpowers/specs/2026-12-19-friends-maps-design.md` (approved), plan `docs/superpowers/plans/2026-12-19-friends-maps.md`. Friends see the map of a run when its owner switches Map on (simple map); a coach sees every map with times (full map). Everyone starts with maps off and is asked once under the bell. JS + one SQL migration, no new build.
  - tsc, all self-checks and the iOS bundle pass; migration, the four SQL tests in Supabase and the phone test (one phone, two accounts in turn): all passed (Bar, 2026-12-19). Measured on 19 real runs: 4.9 KB with times, 1.5 KB plain line, markers at most 5.4 m apart, pace within 4.4 s/km. An independent review found no leak; its seven findings are fixed. Not tested: an upload and the end of a link at the very same moment (they take turns through a lock).
  - **Setup that was needed (done):** `supabase/migrations/2026-12-19-friends-maps.sql`, then the `eas update`.
  - **Release (RA-33):** the privacy policy and App Store labels must say that shared routes are stored on the server.
- **Before that (2026-12-19), `feature/people-design` (merged):** spec `docs/superpowers/specs/2026-12-19-people-design.md` (approved), plan `docs/superpowers/plans/2026-12-19-people-design.md`. People tab redesign: feed by day or list of people, the bell, one page per person, kudos count and comment button (not working yet) under every run of someone else, small dots. JS + one small SQL migration, no new build. tsc, all self-checks and the iOS bundle pass; migration, the three SQL tests in Supabase and the two-account phone test: all passed (Bar, 2026-12-19). After trying it, Bar moved the bell to the left and add person to the right, so the Friends / Trainees switch never moves, and wanted the same small red dot on the bell and the People icon (`src/components/TabDot.tsx` draws the tab icon with the dot as a picture; the normal badge shows until it is drawn).
  - **Setup that was needed (done):** `supabase/migrations/2026-12-19-people-design.sql` before the `eas update`.
  - **Next (Bar, 2026-12-19), each on its own branch from `main`:** (1) friends' maps (done, see above), (2) RA-54 coach sets targets (see above). Comments (RA-52) later: report and block rules first; hide the button before the App Store release if they aren't built.
  - **Friends' maps, decided (Bar, 2026-12-19):** whole route, start and end included (whoever shares the map has to consider it); coaches see maps too, without a separate question. Proposed by Claude, for the spec: a new Supabase table for shared routes, uploaded only while someone may see them; everyone starts with maps off and is asked first (the app promises that; `architecture.md` → Routes), and the question says that the start and end show; the coach request text mentions maps, and trainees who already have a coach get a one-time notice. No new build: 1.4.0 can draw a route it is given.
- **Before that (2026-12-19), `feature/people` (merged):** spec `docs/superpowers/specs/2026-12-19-people-links-design.md` (approved), plan `docs/superpowers/plans/2026-12-19-people-links.md`. A friend who is also coach or trainee shows in one place; a coach can give kudos; when coaching ends, the former coach sees nothing until the trainee chooses what to share again. JS + SQL, no new build. tsc, all self-checks and the iOS bundle pass; migration, the three SQL tests in Supabase and the two-account phone test: all passed (Bar, 2026-12-19).
  - **Setup that was needed (done):** `supabase/migrations/2026-12-19-people-links.sql`, then straight away the `eas update`.
- **Before that (2026-12-19), `feature/target-reached` (RA-58, merged):** spec `docs/superpowers/specs/2026-12-19-target-reached-design.md` (approved). A reached target leaves the active list at once; Reached has one entry per time; a Repeat target waits on its newest entry (⋯ → Edit / Stop, "Back on Jan 1"). + on a suggestion sets the target without Save. Also on this branch, published but **still to be tested by Bar** (a run with equal work and recovery steps): 5 × (500 m work + 500 m recovery) showed as 10 × 500 m when the Watch plan gives the recovery a target pace; now 5 × 500 m / 500 m (`fromGoals()`). A sub-type saved with the wrong steps before keeps them until it is set again. JS only, no migration. tsc and all self-checks pass; targets and suggestions tested by Bar on his phone (2026-12-19), all works. Swipe left on targets (Edit + Delete, long swipe = Delete, always asks), in the shared `SwipeToRemove` (`edit` prop): also tested, all works. The ticket's More tab count no longer exists (removed by the design refresh).
- **Before that (2026-12-19), `feature/map-replay` (merged):** spec `docs/superpowers/specs/2026-12-19-map-replay-design.md` (approved). Two steps, because Bar had 3 EAS builds left for December: **step 1** = replay speed (RA-60), JS only, by `eas update` on 1.4.0 (tested by Bar 2026-12-19, all pass; a replay keeps running while the app is off screen, an `AppState` check didn't change that, Bar is fine with it); **step 2** = hold and slide (RA-63) and **one Share task** (Bar, 2026-12-19): share a run as a picture (RA-62) or as a replay video (RA-61), designed and built together; Swift, waits for one shared build 1.5.0 before the end of December. The video part is in the spec; Bar still has to describe the picture and where Share sits (the picture belongs to the run screen, not the map). No Swift change and no new `version` until then: updates would stop reaching 1.4.0. Give the video and the gesture their sizes, texts and timings from JS, so that fixes don't need a build.
- **Before that (2026-12-19):** the map on the run screen and the live map are merged (PR 49) and tested by Bar (below).
- **Before that (2026-12-18, JS only, published):** sub-type names have no pace, and the same workout entered in different ways is one entry. Equal blocks back to back are joined unless their paces differ: 4 × 400 m at 5:00 + 4 at 4:40 = two rows, its own entry in Filters and Recent; Compare on the run screen lists it right after the same sub-type (`architecture.md` → Run sub-types). Pace fields are back in the Builder only. The Target pace table shows only Watch plan targets. Presets in the editor: a switch Intervals / Fartlek / Race / Hills, open on the run type's own group (none selected for Long / Tempo / Easy). Phone check: presets per type and the switch; past interval runs show no pace; two blocks with two paces; Recent opens them with empty paces; Filters; Compare.
- **Branch:** everything up to `feature/race-friends` is merged to `main`. Cut the next branch from `main` and run `npm install`.
- **On the phone:** build **1.6.0** (preview, 2026-12-25). `eas update` now reaches only 1.6.0: friends' phones with an older build need the new one first.
- **Earlier work, 2026-12-18 (all JS, published):**
  - Tables (Splits, Structure, Target pace, Compare): number columns and headers centred, names left; a step's planned amount on a second grey line (`StepLabel`, `stepLines()`).
  - **Unit rule (Bar):** step amounts in tables = whole words ("800 meters", "3:30 minutes", "45 seconds", `amountWords()`); sub-types, filter buttons and everything else = m, km, min, sec; "m" is never minutes. One unit per time: seconds under a minute, else minutes ("1:30 min"). In `FRONTEND_SPEC.md`.
  - Sub-types show one row per block and are not cut (`labelRows()`); only the filter chips above All runs stay on one line.
- **Checks:** `npx tsc --noEmit` and all `*.check.ts` pass. Bar saw the tables and units on his phone ("looks better"). One row per block came after that; he hasn't reported on it.
- **Next steps:**
  1. The messages still to be tested on build 1.6.0 (see the top).
  2. The "Phone check" lines below were not all reported on by Bar: ask if something looks wrong. JS fixes go out with `eas update --branch preview --environment preview --message "…"`.
- **Small left-over:** Edit run still says "Time must be m:ss or h:mm:ss" (`app/run/[id].tsx`); the sub-type editor says min:sec.

### Done: design refresh (RA-4) — `feature/design-refresh` (merged 2026-12-18, PR 48)

Spec `docs/superpowers/specs/2026-12-18-design-refresh-design.md` (approved), Phase 1 plan `docs/superpowers/plans/2026-12-18-design-refresh-foundation.md`. Mockups were shown in the session (inline), none saved.
- **Decisions (Bar, 2026-12-18):** light first (dark = RA-7 later, same roles); Apple Health style (pinned cards, one colour per category, plain surfaces, large titles, period-switch charts, Highlights); tabs **Home · Runs [Runs | Progress] · Health [Health | Insights] · People [Friends | Trainees] · More**, Trainees always shown; palette **Tartan** `#E2401F` on `#F2F2F7` / white; run screen layout unchanged, only colours (pace chart stays blue, HR red, zones yellow → red); **SF Symbols** (`expo-symbols`) for icons, Bar's badges / medal / brand logos stay; from Bar's reference sites: consistency heatmap on Progress, one chart style (rounded bars, hatched remaining), one rolling-number moment on Home. Log out plain ink, Delete account red.
- **Added while planning (contrast):** `runningStrong` `#C8361A` for text and buttons (white on `#E2401F` is 4.2:1); `inkTertiary` `#86868B`; `groupLabelColors` = darker label shades of `groupColors`. All in `node src/utils/tokens.check.ts` (20 pairs).
- **Phase 1 state:** done with subagents (Sonnet implementers, Opus reviews of both batches + re-review; all findings fixed). `palette` in `tokens.ts`, old `colors` names remapped to light, highlight cards white (`colors.highlight`), text on Tartan white (`colors.onAccent`), light navigation theme + dark status bar, `Icon` component (first use: Dashboard trend arrows), `app.json` 1.1.0 + light. tsc, all self-checks (compare.check fails on an invisible character in the weather text; this branch doesn't touch that code) and the iOS bundle pass. Committed 2026-12-18 (5 commits, not pushed); not on a device yet. Same commits: app renamed **Soleprint** with Bar's new icon (`assets/icon.png`; old silhouette = `assets/runner.png`); bundle ID, scheme, slug and DB file stay chronodrom.
- **Phase 2 state (native shell):** plan `docs/superpowers/plans/2026-12-18-design-refresh-tabs.md`. Bar, 2026-12-18: use everything the iPhone has, in all places, a rebuild is fine, Liquid Glass where needed. Built with two Sonnet builders, two Opus reviews, findings fixed: five native tabs with switches, native headers / buttons / search / menus / date pickers, glass Compare bar, `app.json` 1.2.0 (new packages `@expo/ui`, `expo-glass-effect`). Run screen content unchanged. Not on a device yet. Accepted: tapping the Runs tab again may not scroll to the top while a chip row shows.
- **Phone checklist (build 1.3.0 is installed):** phase 1 plan Task 9 Step 5, plus the native parts (bars, switches, search, keyboard, back buttons).
- **Phase 3 state (screens):** plan `docs/superpowers/plans/2026-12-18-design-refresh-screens.md`. Every screen uses `font` / `shape` / `palette` and the parts in `src/components/ui.tsx`; the old `colors`, `fonts`, `spacing` and 19 PNG icons are gone. Run types have their own colours again (five of seven had the same grey). Four Sonnet builders, two Opus reviews, findings fixed. Run screen: same cards, order and grid; the average line and number in the pace chart are black (Bar: the light blue was almost invisible). My shoes uses `shoeprints.fill` (`shoe.fill` needs iOS 17). `compare.check.ts` runs under plain node now. JS only: no new build on top of 1.2.0. Not on a device yet.
- **Phone check for phase 3:** plan Task 6 Step 8. Extra: Sex menu and date wheel in Personal info, Edit shoe with several default types, white shoe colour, signup on a small phone, tables in Splits / Segments / Compare.
- **Left as is:** insight labels stay in capitals ("EFFICIENCY · 7 DAYS", from the phrase table); `feed.accent` in `src/insights/rank.ts` is only read by its check.
- **Phase 4 state (new pieces):** plan `docs/superpowers/plans/2026-12-18-design-refresh-new-pieces.md`. Track oval for targets, drag to read on the Health and Insights charts, heatmap first on Progress, rolling numbers on Home when a run arrives. JS only. Not on a device yet.
- **Phone check for phase 4:** oval on Home and in the target rows; drag on a Health chart, then scroll starting on the chart; swipe back on those pages; heatmap taps in all three views; a new run while Home is open; Reduce Motion on.
- **Run row with a street map, app icon inside the app (2026-12-18):** Bar chose mockup A of three. Routes from Apple Health stay on the phone; map picture from the new local module `modules/route-map`; version **1.3.0**, so it needs a new EAS build (an update doesn't reach 1.2.0). Apple asks once for "Workout Routes"; until that is answered the import waits, as with every added Health type. The run screen keeps its placeholder: the live map there is the next task. App icon on login, signup and at the bottom of More; `assets/runner.png` is unused now (Bar's file, kept).
- **Phone check:** the Health question appears; maps fill in for old runs; the line follows the streets; a treadmill run shows the runner symbol; long names; select mode; Flight mode (line on a plain background); a trainee's list.
- **Speed (2026-12-18):** Bar: opening Runs was slow. Saved maps show at once, shorter list windows, only changed runs are reloaded and redrawn, hidden tab sides are built on demand. `expo-file-system` is pinned to the version in the 1.3.0 build, so that updates match it. Not measured on a phone; look at the first switch to Progress, Insights and Trainees.

### Done: live map on the run screen — `feature/live-map` (merged 2026-12-19)

Spec `docs/superpowers/specs/2026-12-18-live-map-design.md` (approved), plan `docs/superpowers/plans/2026-12-18-live-map.md`, design in `architecture.md` → Routes.
- **Decisions (Bar):** it looks like Apple Maps with the route drawn on it; map card near the top of the run screen, above Distance; tap = live map in full screen; place name = city and country, the area when several cities were crossed. Later: place names in run rows or Search.
- **Map features (Bar, 2026-12-18):** spec `docs/superpowers/specs/2026-12-18-map-features-design.md`, plan `docs/superpowers/plans/2026-12-18-map-features.md`. Km markers, pace colours, fastest km, satellite, tap for details, replay; each can be switched, pace and fastest km block each other, taps pause during a replay; start green, end red. Dropped: heart rate colours, interval steps on the map. Own tickets under RA-25: RA-60 replay speed, RA-61 share a replay as a video, RA-62 share a picture of a run (title only, Bar describes it later), RA-63 hold and drag along the route. Open question for RA-61 / RA-62: hide the start and end of a shared route?
- **State:** done. Bar ran the 25-point phone test on build 1.4.0 (2026-12-19): all pass, including pace colours and km markers against the Splits table. No Supabase migration.
- **Privacy:** 5 route points per run go to Apple for the place name: check the privacy policy and App Store labels at the release (RA-33). Routes and places are never shared; the Friends "Map" switch is on by default, so ask every user again before any route is shared.

### Open tasks (2026-12-15) — Bar picks the next one

`main` has everything up to the live map (merged 2026-12-19). Cut the next branch from `main` (`npm install` after switching). Complexity: Low / Medium / High / Very high.

| Task | What's left | Complexity |
|---|---|---|
| **RA-6 Preferences (rest)** | Left out for now (Bar, 2026-12-15): pace vs speed not relevant, app stays in English | — |
| **RA-44 First-run tour** | At the very end, after the final design and all features (Bar, 2026-12-15) | Medium |
| **RA-29 rest** | On hold (Bar, 2026-12-15; Jira back to To Do with a note): HRmax trend, aerobic efficiency and load exist as RA-45 insights; open: own charts with a period switch? | Low |
| **RA-56 iPhone Duo** (foldable) | Before the release, with the final design: screens must adapt when folded / opened / split (iOS 27 apps are resizable), Expo advises native tabs over our JS tab bar, design the open screen; the simulator needs a Mac. Whether Apple requires it is not confirmed. New screens are built without fixed widths. Guide: expo.dev/blog/supporting-iphone-duo | High |
| **RA-7 Light / Dark theme** | All StyleSheets use static dark tokens → theme refactor; light palette needs Figma first | High |
| **RA-33 Release** | TestFlight + external testers, App Store listing, Resend + own domain, privacy policy + labels, Sentry, clean-device pass; TestFlight steps in "Done: Preview build" below | High |
| **RA-12 Linked apps** (Strava, Garmin…) | OAuth per service, backend for token secrets, cross-source import + dedupe | Very high |
| **RA-48 Friends & Coaches, the rest** (first versions of friends and coach are merged, see below) | Coach code typed by the trainee (RA-50, on hold), comments (need Apple's report / block rules, RA-52), compare with a friend (RA-53), groups (RA-55). Run data only, never health metrics (Bar, 2026-12-13, see RA-51) | Very high |
| **Phase 3** | Android (Health Connect) + GPS route map | Very high |

**Fixed: the same person twice when they are both a coach / trainee and a friend** (`feature/people`, 2026-12-19; see the top).

Small, no ticket: "Not now" users aren't re-prompted for new Health types (Low); shoes follow-ups listed below (Low); Search chip counts ignore the type filter (Low).

Jira statuses synced 2026-12-13 (Bar approved): RA-1, 3, 15, 16, 18, 21, 22, 25, 36, 42, 43, 45 → Done; RA-19, 30, 32 → Done with a "merged / dropped" comment (the workflow has no Won't Do). RA-21's zone rename is the only left-over (no ticket). Drafts still waiting: RA-17 rewrite, RA-45 rewrite, RA-40 update. Some older sections below say "not committed / not device-tested" though their PRs were merged since — confirm with Bar before trusting them.

### Done: RA-49 Coach — `feature/coach` (merged 2026-12-18, PR 47)

Spec `docs/superpowers/specs/2026-12-18-coach-design.md` (see "Changes while planning", points 1–10), plan `docs/superpowers/plans/2026-12-18-coach.md`, design in `architecture.md` → Coach.
- **Decisions (Bar, 2026-12-18):** the coach sends the request, the user approves or declines (like a friend request); no coach code for now, who may coach is Bar's open question (anyone can coach meanwhile); a Trainees side on the Runs tab (Mine | Friends | Trainees) for up to ~100 trainees; trainees' runs stay out of the Friends feed; a trainee page with Last 30 days, This week, 8-week bars and the runs; a new coach sees all past runs (from `runs_from`); a trainee's run = the user's own run screen, read-only.
- **State:** implemented with subagents and matches a scratch copy tested while planning. `npx tsc --noEmit`, the iOS bundle and the self-checks pass; `supabase/tests/coach.sql` and `friends.sql` pass on a local pglite, including leaks planted on purpose. Opus review: no critical or important issues, 5 minor ones fixed. Migration run on Supabase 2026-12-18 (checked: table, functions, new `find_user`). Bar tested on his phone 2026-12-18: works. After that (Bar): swipe a row left to remove, like My shoes, on the Trainees list, Your coach and Your friends (`src/components/SwipeToRemove.tsx`, shared with My shoes; the coach row's Remove button went); tsc + bundle pass, not yet on the phone. **NOT committed.** Still open: the two-phone test with a friend (plan Task 8 Step 3, items 6–7).
- **Bar must do:** (1) run `supabase/migrations/2026-12-18-coach.sql` in the SQL Editor **before** opening the new code; (2) run `supabase/tests/coach.sql` and `friends.sql` (no error = passed); (3) `eas update --branch preview --environment preview`; (4) device test with two accounts = plan Task 8 Step 3; (5) OK the commit split (plan Task 8 Step 4), then Claude commits.
- **Jira (2026-12-18, Bar approved):** RA-49, RA-51, RA-52 rewritten to what was built; RA-50 marked on hold at the top. Statuses not changed yet (move them when the PR is merged). RA-54 coach targets is a later spec.

### Done: RA-48 Friends, first version — `feature/friends` (merged 2026-12-18)

Spec `docs/superpowers/specs/2026-12-16-friends-design.md` (approved), plan `docs/superpowers/plans/2026-12-16-friends.md`, design in `architecture.md` → Friends.
- **Decisions (Bar):** friends only, coach and groups later; feed inside the Runs tab (Mine | Friends); sharing per friend; a place for the map now, real map later; username mandatory like date of birth and visible in the profile; friends see full names; kudos yes, comments no.
- **State:** implemented; `npx tsc --noEmit` and the self-checks pass, the iOS bundle builds, `supabase/tests/friends.sql` passes on a local Postgres (pglite). One reviewer (Opus) found 4 important + 7 minor issues, all fixed: a switch turned off could come back with the next tap, a retry after a timeout kept the first sharing choice, an unchanged username could undo a rename, kudos never shown were marked as seen. Migration run on Supabase and `supabase/tests/friends.sql` passed there; device-tested by Bar with a friend's iPhone (2026-12-18): requests, feed, kudos, sharing work.
- SQLite **v16**. After any change to the Friends functions run `supabase/tests/friends.sql` in the SQL Editor (no error = passed, it keeps nothing).
- **Expect:** the About you form opens once and asks for a username; it needs internet.
- **When the real map comes (Phase 3):** the Map switch is on by default, so ask every user again before any route is shown.

### Done: the app on a friend's phone (2026-12-17)

The friend's iPhone is registered (`eas device:create` → Website) and the preview build was re-signed for both phones (`eas build:resign --platform ios --id <build> --target-profile preview`, tick **both** devices with Space). A friend needs no developer account; iOS asks them to turn on Developer Mode (Settings → Privacy & Security, shown only after install). JS changes reach both phones with `eas update`. TestFlight with an external tester waits for a real privacy policy (signup shows placeholder text, `src/legal/privacyPolicy.ts`), a demo account with runs and a production profile in `eas.json`. The branch `feature/testflight` exists and is empty.

### Done: reached-target fix (RA-23) — `feature/race-predictions` (merged 2026-12-16)

- **Fix (Bar):** a reached target leaves the Dashboard at once (`onDashboard()` in `src/targets/targets.ts`); a Repeat target is back when its next period starts. The Targets screen is unchanged. tsc + self-check pass; not confirmed on Bar's phone yet. JS only (`eas update`), no migration. The branch name is a left-over from RA-31.

### Dropped: RA-31 estimated VO2max + race predictions (Bar, 2026-12-16)

Built and removed the same day, never committed. On Bar's phone our VO2max said **27.7** while Apple Health says **40.6**. The cause was not looked into; the formula (pace vs heart-rate reserve, median of 6 weeks) had only been checked on made-up runs. Don't offer it again unless Bar asks; then compare with his real runs and Apple's value before building any screen. The Apple Health VO2max card stays as it was.
- **Left-overs, harmless:** the column `profiles.vo2max_source` in Supabase (if the migration ran) and on phones that opened that code. Those phones are at SQLite `user_version` 15 while the code says 14, so the **next schema version must be 16**.
- The Jira ticket RA-31 is still In Progress.

### Done: RA-23 Personal targets — `feature/personal-targets` (merged 2026-12-15)

Brainstorm done with Bar; spec `docs/superpowers/specs/2026-12-15-personal-targets-design.md` (approved 2026-12-15), plan `docs/superpowers/plans/2026-12-15-personal-targets.md`. Design in `architecture.md` → Personal targets.
- **Decisions (Bar):** three kinds (distance per period, runs per period, one run with a distance and / or time); Once or Repeat, stoppable any time; optional "by" date on one-run targets; Dashboard layout A (one big main target, up to 2 rows); suggestions from the user's own runs; medals on the Targets screen only, the 28 badges stay as they are. Run-type and zone targets are left out.
- **State:** implemented; `npx tsc --noEmit` clean, self-checks pass, the iOS bundle builds. **Device-tested by Bar 2026-12-15** on the preview build, sent with `eas update`.
- **Setup that was needed (done):** `supabase/migrations/2026-12-15-targets.sql` before the new code. JS only (`eas update`), SQLite **v14**.
- **Two lime cards** on the Dashboard (target + Last 30 days) stay: Bar reported no problem in the device test. Fallback if it bothers later: Last 30 days goes dark while a target runs.
- **Medal:** `assets/medal.png` (downloaded by Bar): licence or credit before the release (RA-33), with the badge icons.

### Done: RA-37 Achievements + start date for runs — `feature/achievements` (merged 2026-12-15)

Brainstorm done with Bar; spec `docs/superpowers/specs/2026-12-15-achievements-design.md` (approved 2026-12-15), plan `docs/superpowers/plans/2026-12-15-achievements.md`, mockups in `docs/superpowers/specs/ra-37-mockups/`. **Device-tested by Bar 2026-12-15.** Targets (RA-23) will reuse the badges, podium and full-screen moment.
- **Decisions (Bar):** 28 badges (distances, longest run, week / month streaks, totals); the picture never changes, changing values go underneath; bests = fastest stretch anywhere in a run; tap a badge → gold / silver / bronze podium → the run; full-screen moment only for new badges and new 1st places, more than 2 → one "You earned N achievements" → the run's Achievements section.
- **Start date (Bar, 2026-12-15):** `profiles.runs_from`: "Which runs should count?" on the Health screen before Apple's prompt, and Preferences → Runs to use. Older runs are hidden from the whole app, not deleted. **Second migration:** `2026-12-15-runs-from.sql`. The question on the Health screen only shows on a fresh install: on the next one, check Apple's exact wording in its prompt against our hint.
- **Icons:** `assets/badges/` (white, tinted in the app). Medal, flame, road, stopwatch are from Flaticon (edited): credit or licence before the release (RA-33). Trophy and calendar were drawn by Claude at Bar's request.
- **State:** plan Tasks 1–7, the start date and progress bars (streak / total badges) are done; `npx tsc --noEmit` clean, the iOS bundle builds, self-checks pass. Design in `architecture.md` → Achievements.
- **Setup that was needed:** both `2026-12-15-*` migrations in Supabase before the new code. JS only (`eas update`), SQLite **v13**.
- **Seen in passing:** `node src/utils/compare.check.ts` fails on `main` (an import without `.ts`); not fixed here.

### Done: RA-6 Units + week start — `feature/units` (merged 2026-12-13)

Spec `docs/superpowers/specs/2026-12-13-units-design.md`, plan `docs/superpowers/plans/2026-12-13-units.md`, design in `architecture.md` → Units.
- **Decisions (Bar, 2026-12-13):** this branch = units + week start (pace vs speed, default filter, language later). Separate switches for distance, temperature, weight, height; week start applies everywhere; defaults from the iPhone region (null in the DB); real Apple mile splits (+ backfill); Watch step names keep the plan's own unit, pace / distance follow the setting; without a plan unit, the user's setting at every length; 1 mi typed in the Builder = 1.61 km (same as the Watch).
- **Done:** Tasks 1–10 implemented (Sonnet implementers, two Opus reviews; all findings fixed: mi steps couldn't be saved, untouched sub-types drifted on re-save, plan names ignored in sub-type labels, Compare weather in °C, km/mile chain mix-up on 1.6–2 km runs, …). `npx tsc --noEmit` + all 19 self-checks pass. Also fixed in passing: bare-seconds recovery ("90") in the sub-type sheet never parsed (regex typo, was on `main`); the Runs search text sat high in its box (`alignContent`).
- **Device-tested by Bar 2026-12-13** (migration ran, new dev build with the Swift change built fine). Found on device + fixed: a sub-type confirmed before RA-6 named its steps in the user's unit ("3 × 0.5 mi") while the plan said 800 m → `withPlanned()` lends the plan's unit for display (nothing written). Merged to `main` 2026-12-13. SQLite now **v12**.
- **Jira RA-6:** "Done (feature/units)" paragraph added 2026-12-13 (Bar approved); ticket stays In Progress for the other preferences.
- **Setup that was needed (done):** (1) run `supabase/migrations/2026-12-13-units.sql` in the SQL Editor **before** opening the new code (a push with unknown columns is marked failed for good); (2) test on the current dev build (everything but Watch-plan units); (3) `eas build --profile development --platform ios` for the Watch-plan unit (Swift change, uncompiled here — check the build log), then open once so `plan_backfill_6` runs.
- **Expect:** your profile only has `unit = 'km'` saved, so week start / °C / kg / cm follow the phone's region until you tap them in Preferences — Israel region → **Sunday weeks**; an English iPhone may report US → °F / lb / ft-in. Until the rebuild, the plan backfill re-reads plan runs on every start (no writes). Small visible changes in km mode: weather insight "29°C" (no space), search card "20°C", Builder names keep the typed unit ("0.8 km" no longer becomes "800 m").
- **Device test:** plan Task 11 list. If Preferences defaults look wrong, `Intl` gave no region → switch to `expo-localization` (native, same rebuild).
- **Known, left:** pace chart grid labels in mi mode aren't round numbers; Metro "Require cycle" warnings (`step.ts` ↔ `subtypes.ts`, `useRunStore` → `alerts` → `useProfileStore`) are harmless; yd / ft plan steps can't be edited in their unit (kept exact if untouched).

### Current stage (older notes)

- **`main` has:** RA-29 Insights, RA-39 run type (`feature/run-type`) and RA-8 Shoes (`feature/shoes`), merged 2026-11-25 and device-tested. SQLite is **v9**.
- **RA-22 Zones Summary (`feature/month-zones`):** done, device-tested 2026-11-27, pushed; PR to `main` open/next. Start the next branch from `main` **after** that PR is merged (`npm install` after switching).
- **Shoes left-overs for Bar:** make sure both shoe migrations ran (`2026-11-24-shoes.sql`, then `2026-11-24-shoe-catalogue.sql`) and upload `hoka.png` + `topo-athletic.png` from `assets/brand-logos/` to the `brand-logos` bucket (the other 19 are up).
- **RA-24 white flash on logout:** no longer happens; Bar handles the ticket.
- **Git note:** Bar's `git pull` rebases by default. To bring `main` into a pushed branch use `git pull --no-rebase origin main`; never `--amend` a pushed commit.
- **RA-42 Run Sub-Type (`feature/run-sub-type`):** merged to `main` 2026-11-28 (PR #30); SQLite is **v10**.
- **RA-40 Real Interval Step Names (`feature/step-names`):** merged to `main` 2026-11-29, device-checked (63 of 64 interval runs fit their plan).
- **Effort levels (`feature/effort-levels`):** done 2026-11-29, committed and pushed; PR to `main` next. Not device-tested on purpose: Bar checks it on future Watch-plan runs (details in the bullet under RA-42 below).
- **Jira open:** RA-43 cadence + stride on the run screen, RA-44 first-run tour, RA-35 Search, RA-15 auto-suggest type, RA-17 sub-filters / Group by, RA-23 targets, RA-6 units.

### Done: RA-43 Cadence + Stride — `feature/cadence-stride` (2026-12-13)

Spec `docs/superpowers/specs/2026-12-13-cadence-stride-design.md`, plan `docs/superpowers/plans/2026-12-13-cadence-stride.md`.
- **Decisions (Bar, 2026-12-13):** stride from Apple's `RunningStrideLength` samples (not distance ÷ steps); run screen = two stat cards (CADENCE, AVG STRIDE LENGTH); without data a card stays, says "No data" with a "Tap to see why ›" hint, tap = Alert with the reason (Bar changed this from hiding, 2026-12-13); per split = two Splits screen columns; one-off backfill for saved runs.
- **Done:** implemented (Sonnet implementers, Opus review). tsc + all self-checks pass. Review fixes: steps walked while paused no longer count in cadence (run and split; the backfill rewrites `cadence` too); the backfill never replaces splits with fewer rows; it stops after 3 starts without any stride data (no Watch / access denied); a logout mid-backfill no longer marks it done.
- **Device-tested by Bar 2026-12-13** (migration ran first; stride + cadence filled for all runs on the current dev build, no rebuild needed; to see the "No data" card: null `cadence` / `stride_m` of one run in the SQL Editor, pull to refresh, then restore). Merged to `main` 2026-12-13. SQLite now **v11**.
- **Known (pre-existing, not fixed):** a user who once tapped "Not now" and later connected from More won't be re-prompted for the new type, so imports pause until More → Connect. Jira RA-43 description rewritten 2026-12-13 (Bar approved).

### Current task: RA-36 Run Insights — `feature/run-insights` (2026-12-13)

Done, device-tested by Bar 2026-12-13; committed and pushed, PR to `main` next. The run screen's lime "Fastest km" line is now 1–3 facts about the run, from the pure `src/runinsights/` (see `architecture.md` → Run insights). Spec `docs/superpowers/specs/2026-12-13-run-insights-design.md`, plan `docs/superpowers/plans/2026-12-13-run-insights.md`.
- **Decisions (Bar, 2026-12-13):** all four fact kinds in v1; lime top fact + plain rows; taps open the screen behind the fact; history compares against **all** runs (pace only within ±15 % distance) and names the other run's type when it differs.
- **Done:** self-check `node src/runinsights/runinsights.check.ts` passes; `npx tsc --noEmit` clean. A review found ties counted as records, "(a Run run)", 0 km "longest yet", and same-pace plan-less steps read as intervals: all fixed and tested.
- **Device test (passed):** a steady run (split / drift / since…), a Watch interval plan run (reps; no split or drift), a long run ("longest since…" opens the other run), the HR drift tap scrolling to the HR chart.
- **Left:** merge the PR; start the next branch from `main` after it (`npm install` after switching).

### Current task: RA-17 Sub-filters — `feature/sub-filters` (2026-12-09)

Bar's choices: multi-select type + sub-type, distance + time min–max ranges, one Filters sheet (layout B) with removable chips, All time as a toggle, month header "● Filtered" line. Spec `docs/superpowers/specs/2026-12-09-sub-filters-design.md`, plan `docs/superpowers/plans/2026-12-09-sub-filters.md`. Implemented (Sonnet implementers, Opus review: keyboard insets in the sheet; picks that no longer exist drop out each render). tsc + all self-checks pass. **Device-tested OK by Bar 2026-12-12**; committed + PR by Bar. JS only, no migration. Jira RA-17 rewrite drafted, still waiting for Bar's OK.

### Current task: RA-35 Search — `feature/search` (2026-11-29)

Brainstorm done with Bar; spec `docs/superpowers/specs/2026-11-29-search-design.md` (written, waiting for Bar's review). Choices: near-value matching, completion chips per metric (only chips with matches, fixed most-common order: km first, ° last — Bar changed this from match count after the build), first chip applied while typing, terms become pills that must all match. Pure logic in `src/search/`, JS only. Plan `docs/superpowers/plans/2026-11-29-search.md`. **Implemented 2026-11-29** (Sonnet implementer, Opus review; tsc + all self-checks pass). Not committed, not device-tested. Review fixes: half-typed terms (`150 b`, `10 mi`, `10.`, `5:3`) keep the number chips instead of flashing an empty list; iOS double-space "." no longer makes a dead pill; `2026 nov` splits into year + month pills (only a day 1–31 joins a month); Backspace held removes one pill per press. Known, left: chip counts ignore the type filter (search runs before filters), so `· N` can be higher than the rows shown; `1:05:` mid-typing shows no chips for a moment. Jira RA-35 description rewritten 2026-11-29 (Bar approved). **Next:** Bar's device test (plan Task 5), then PR to `main`.

### Current task: RA-47 Filter Intervals by Type — `feature/interval-filter` (2026-12-08)

Jira RA-47 (subtask of RA-25) written 2026-12-08 (Bar approved). Segments screen (Run Detail → Structure → See all): pills All · Work · Recovery · Warm-up · Cool-down (only kinds the run has, none if one kind); Work adds a second row — planned amounts (first-seen order) and Fast / Steady / Easy, each group only with 2+ values, one of each can combine. Rows keep their original numbers; the bottom row totals the filtered steps (distance + time summed, pace from them, HR time-weighted). Not saved. Kind = plan `goal.kind` first (a float-pace recovery is stored as type `main`). **Effort pills only from the sub-type the user saved** (Bar, device test 2026-12-08: the app's own Fast / Steady guess in `goal.effort` doesn't count) — its non-rest steps pair with the Work segments in order; counts differ → no effort pills. Confirm saving guessed efforts → fixed on `bug-fixes` (next section).

### Current task: plain Work effort — `bug-fixes` (2026-12-09)

Bar: Fast / Steady / Easy are for fartlek; interval / tempo steps shouldn't get them unless he sets them. Spec `docs/superpowers/specs/2026-12-09-plain-work-effort-design.md`, plan `docs/superpowers/plans/2026-12-09-plain-work-effort.md`. New effort `work` (default); `detect()` keeps guessed F/S/E only on types named "Fartlek", else `plain()`; Reps / Single build `work`; a sub-type with efforts opens in Builder (Opus review: Reps / Single would have saved hand-set efforts as Work). Implemented (Sonnet implementers, Opus review); tsc + all self-checks pass. **Not committed, not device-tested.** **Bar to do:** open the new code first, then run `supabase/migrations/2026-12-09-plain-work-effort.sql` in the SQL Editor (after the phone has synced), pull to refresh, then plan Task 6 Step 3. Known until the migration runs: old `fast` and new `work` sub-types of one workout show as two Recent chips. Accepted: an unsaved run that falls back to its type's default sub-type shows that default without efforts. Logic `src/utils/segFilter.ts` (+ check). tsc + checks pass. **Not committed, not device-tested.** After this Bar decides the next task (candidates: `feature/preview-build`, RA-43, RA-17).

### Done (merged PR #36): step figures like Fitness — `feature/step-pace` (2026-12-08)

Bar: the app showed 209 m for a 200 m step (Fitness and the Watch show 200 m), so step paces looked faster. HealthKit's stored step distance runs past the step end. Now a step that reached its planned goal shows the goal (distance → pace on the planned distance; time → the planned time), else what was recorded — `src/utils/step.ts` (+ check), shared tolerances with `plan.ts`. Used by the Structure table, segments screen, pace chart, Target pace. Display only, no backfill. tsc + all self-checks pass. **Not committed, not device-tested.**

### Done (pushed): one-tap New run card — `feature/one-tap-type` (2026-12-08)

RA-15 follow-up (Bar): the suggested card also lists the blocks detected for the suggested type (one line per block, max 3, then "+ N more blocks" — Bar chose this over one wrapped label), so **Confirm** saves type + blocks in one tap; **Edit blocks** saves the type and opens the sub-type sheet; Change and runs without blocks keep the old two-step flow. `blockLabels()` added to `src/subtypes/subtypes.ts` (+ check). Spec section "One tap" in the RA-15 spec. tsc + self-checks pass. **Device-tested 2026-12-08 on a real interval run (3 × 800, 2 × 400, 2 × 200): works and looks good.** Then Bar asked: a walk between the warm-up and the first rep must not be part of the blocks → `fromGoals()` drops leading rest steps in one-off blocks (rest inside repeats and an easy start stay; check cases added). A sub-type already saved with the walk keeps it — re-save it in the sub-type sheet. Also (Bar): Run Detail Target pace rows show the step's planned amount ("1 · 800 m", "5 · 400 m") instead of a bare number. **Not committed.** Test the same way as RA-15 (old Watch-plan runs faked with `needs_type = true`).

### Done: Preview build, the app without Metro — branch `preview-build` (merged 2026-12-15)

Standalone **preview** build (internal distribution) + **`expo-updates`**: the app runs anywhere, JS changes arrive over the air. How to use it: `architecture.md` → Development Workflow.
- **Done:** `preview` profile in `eas.json` (channel + environment `preview`), `expo-updates`, `runtimeVersion` (policy `appVersion`) + `updates.url` in `app.json`, the env vars in the EAS `preview` environment. First build finished 2026-12-15 (~5 min).
- **Device-tested by Bar 2026-12-15:** offline start works; a shoe changed offline reached Supabase after reconnecting (RA-34).
- **First `eas update`** (RA-23, 2026-12-15) reached Bar's phone: over-the-air updates work.
- **Known:** preview and dev builds share the bundle ID, so installing one replaces the other. Sync runs on sign-in / app start, on return to the foreground and after an edit, not at the moment the connection returns (that needs NetInfo, a native package; skipped).

**TestFlight later (RA-33)**, on the same update setup (channel `production`). One-time: App Store Connect app record (EAS can create it on the first `eas submit`), the 4 env vars in the EAS `production` environment, `channel: production` + `autoIncrement: true` in the production profile, Bar as internal tester. Each native release = `eas build --profile production --platform ios` + `eas submit --platform ios --latest` (~30–60 min, builds expire after 90 days); JS-only changes = `eas update --branch production --environment production`. **Other testers (Bar wants friends to test):** external testers in TestFlight (email invite or public link, no developer account needed); the first external build needs Beta App Review → provide "what to test", feedback email and a demo account (login required; reviewers have no Watch runs). Have a simple privacy policy URL first (their health data goes to our Supabase).

### Done: RA-15 Auto-suggest run type — `feature/auto-type` (2026-11-29)

Spec `docs/superpowers/specs/2026-11-29-auto-type-design.md` (approved), plan `docs/superpowers/plans/2026-11-29-auto-type.md`. Decisions: new runs only (New run card), on-phone rules + learning from typed runs (no FastAPI, nothing stored, no schema change, no new build); Bar never names Watch workouts, so the plan name isn't read; Hills = short reps + ≥ 10 m/km climbing (Bar). Starting thresholds to tune on device. **Implemented 2026-11-29** (Sonnet implementer, Opus review; tsc + all self-checks pass). Review fixes: a one-step plan is Tempo only when its work is ≥ 15 s/km faster than usual (`plan.ts` marks every single work step steady, so easy one-step plans read Tempo); Confirm ignores taps for 0.8 s (a double tap typed the next waiting run). **Next:** Bar tests on a real new run (2026-11-30) and on old runs faked as new (`update public.runs set needs_type = true where id in (…)`, then pull to refresh); fixes go on this branch; then PR to `main`. **2026-11-29:** Bar tested on old runs faked as new: classified correctly; keeps watching suggestions over time (tune thresholds in `suggest.ts`). Jira RA-15 rewritten and renamed "Auto-suggest Run Type" (Bar approved). **Next task: RA-35 Search** on `feature/search`, cut from `feature/auto-type` (or `main` once the RA-15 PR is merged); brainstorm first.

### Done: tab restructure (Bar chose 2026-11-27)

Brainstorm first (mockups, no code, no branch needed), then branch `feature/tab-layout` from `main` after the RA-22 PR is merged (it edits `dashboard.tsx` again). Then **RA-45 Smart Insights**. Idea in RA-45: Insights = insights only · Dashboard = health data + basic running · Running = extended running + last runs · More replaces You. It decides where the RA-29 cards, the Dashboard cards (New run, shoe alerts) and RA-44's tour go, so it's best settled before more Dashboard work.

**Brainstorm progress (2026-11-27, branch `feature/tab-layout`, no code yet):** tab layout decided with Bar:
- **Tab bar left → right: Insights · Health · Dashboard · Runs · More.** App opens on **Dashboard** (middle; `initialRouteName`). Middle tab gets a distinct "home" style — decide with the icons (`@expo/vector-icons`, no new package).
- **Insights** = calculated insights only (RA-45). **Health** = the RA-29 Apple Health cards (today's Insights tab). **Dashboard** = **running only** (today's Running tab: summary cards, New run card, last few runs, "All runs ›" link). **Runs** = today's All runs tab (browse, search, filter, Set type, compare selection). **More** = today's You tab (settings rows; later tour + preferences).
- **Compare tab removed**: compare from Runs (select 2) or Run detail. The Compare tab's picker screen goes.
- Bar chose 5 tabs over 4 (4 = All runs inside Running). Rejected names: Running / All runs (too alike), History, Today.
- **Next:** brainstorm each tab, starting with **Dashboard** (content, order, how many recent runs). One spec for all tabs at the end.
- **Dashboard so far:** running only; keep New run card, shoe alerts, This week, Last 30 days, Recent runs (4). **Swap order: Last 30 days (lime) above This week.** Add a **target progress card when a target exists** (targets = RA-23, not built → slot waits for RA-23). **Lime rule changes:** lime = the most important card on a screen, not insights-only (update CLAUDE.md + FRONTEND_SPEC in the spec). With a target: **both lime** (target card on top, then Last 30 days) — Bar wants the summary in lime as the Dashboard's main idea. Target **reached** = filled lavender `accent` card + ink text + ✓, same style as the This week card (Bar, 2026-11-27). Two lavender cards then (target, week) with lime between — accepted; if too much on device, This week goes dark while a target is reached. How long "reached" stays → RA-23.
- Recent runs stay **4**; shoe alerts stay where they are. Final order: Target → New run → Shoe alerts → Last 30 days → This week → Recent runs. Mockups of 6 scenarios shown inline (typical, after a run, target in progress, reached, everything at once, new user).
- **New run card → dark** (`bgCard`, lime border, lime "Choose type" button) so lime stays for the summary/target (Bar, 2026-11-27). Bar may later turn it into a notification instead — he'll think about it.
- New-user empty state: one line "Your first run from Apple Health will show up here" (Bar approved). **Dashboard design done.**
- **Insights tab (in progress):** content = RA-45 (Running insights + Health insights). RA-45's "weekly overview" duplicates Dashboard This week → proposed: drop it from Insights. Until RA-45 shipped the Insights tab showed a **"Coming soon" screen** (Bar chose B over hiding the tab; replaced by the RA-45 feed 2026-11-28). Bar's vision: Insights = "what you can understand from your data" — the user's data told in a friendlier way, with analysis. **Voice = B:** fact + what it usually means ("…usually means your aerobic base is growing"); no verdicts on the user, no advice. Health insights stay careful (fact + neutral meaning, nothing medical-sounding). RA-45's "facts only" rule changes accordingly. Coaching/suggestions: Bar decides later.
- **Layout = one feed, no headers:** top 2–3 most notable insights (running or health, e.g. high HR), then the rest grouped running → health, with only spacing between groups, no section titles. A top insight isn't repeated below. Proposed: top cards lime, the rest dark. **Ranking = C:** score = how far from the user's own normal (e.g. vs 30-day average); a short list of health signals (resting HR well above normal, HRV well below) gets a fixed boost to the top. No ML.
- **Card anatomy:** eyebrow (metric · period), headline fact, meaning line (only where it adds meaning, decided per insight, not per position), evidence numbers + sparkline, › opens the related chart. Mockup shown inline (feed + Coming soon screen, which also says the health cards moved to Health).
- Bar wants a **"good resolution"** line on some cards (e.g. sleep dropped 1 h → general 7+ h guideline). Proposed rules: general guideline about people in general, never "you should"; written in advance from a fixed vetted list (not generated); health stays careful. **Approved.** Only where a widely accepted guideline exists (sleep hours, steps, maybe easy-run share); none for resting HR / HRV. A card = fact → meaning → guideline, each only when it adds something. **Insights design done.**
- **Health tab = today's Insights screen moved as is** (title "Your body, over time.", 6 groups incl. Running form, Edit, detail screens). Only tab name + file change. **Health design done.**
- **Runs tab = today's All runs, unchanged** (tab label "Runs", screen title stays "All runs"; compare button becomes the main way in). Bar wants a **Group by: month / all time** option → goes into **RA-17 Add Sub-Filter** (All Runs filters); **written into RA-17 2026-11-27 (Bar approved).** **Runs design done.**
- **More tab (in progress):** today's You/Settings rows = Personal info, Heart-rate zones, My shoes, Apple Health, Log out, Delete account. Later: RA-6 preferences, RA-44 tour, RA-12 devices. **Decided (B):** profile card on top (initials + name, tap → Personal info; achievements + goals get added to it and elsewhere later), then iOS-style groups: Training (Heart-rate zones; the card replaces the Personal info row) · Gear (My shoes; later My devices) · Connections (Apple Health; later Strava) · App (later Preferences, App tour) · Account (Log out, Delete account). Empty groups hidden. **More design done → all tabs designed.** Spec written 2026-11-27: `docs/superpowers/specs/2026-11-27-tab-layout-design.md` (Bar approved). Plan: `docs/superpowers/plans/2026-11-27-tab-layout.md` (5 tasks; Task 4 icons needs Bar's PNGs: tab-insights/health/dashboard/more, optional shoe/apple-health/logout/delete; Runs uses assets/icon.png). Note: `@expo/vector-icons` is NOT installed (Expo 58) — spec recommends adding it (JS only, no rebuild) vs Bar-supplied PNGs; decide in the plan.
- **Implemented 2026-11-27** (subagents, tsc passes). Deviations from the plan: opening tab via `export const unstable_settings = { initialRouteName: 'dashboard' }` (this expo-router `Tabs` has no `initialRouteName` prop); tab icon `color` typed `ColorValue`. Metro needs all PNGs in `assets/` (`tab-insights/health/dashboard/more`, `shoe`, `apple-health`, `logout`, `delete`). Device fixes: `tab-dashboard.png` house is drawn 40/512 px right of centre → `HOME_NUDGE` in `_layout.tsx` (remove if the PNG is re-exported centred); Apple Health row icon keeps its own colours (`keepColors` on `Row` in `more.tsx`). Final review fixes: `app/insight/[key].tsx` redirect → `/health`; whitespace-only names fall back to "Your profile". **Device-tested by Bar, committed 2026-11-27; next: PR to `main`, then RA-45 Smart Insights.**

### Current task: RA-42 Run Sub-Type — `feature/run-sub-type` (2026-11-28)

Brainstorm done with Bar; spec `docs/superpowers/specs/2026-11-28-run-sub-type-design.md` (approved), mockups `.superpowers/brainstorm/1227-1795870136/content/`. Key choices: blocks-of-steps model (covers classic, mixed/pyramid, fartlek, single); Reps / Single / Builder tabs; optional target pace, not part of matching; effort labels F/S/E/Rest; detected sub-type shown but saved only on Confirm/Edit; New run card asks to confirm after Choose type; rounding to 100 m / whole km / race distances, exact match; changing type clears it. Spec approved; plan `docs/superpowers/plans/2026-11-28-run-sub-type.md` (9 tasks; Task 9 = Jira draft + Bar's device test). 

**Implemented 2026-11-28** (Sonnet implementers, Opus review per batch, 3 review rounds; tsc + `subtypes` / `sync` / `import` / `facts` checks pass). **Committed + pushed 2026-11-28, PR to `main` open; device test in progress (two detection rounds fixed, see below). Fixes from the rest of the test go on this branch before merging.** Changes vs the plan, from reviews:
- Detection hardened for real Watch data: tolerant rep matching (km ±10 % or time ±3 s, median per position), timed reps, slow first/last work step (warm-up/cool-down typed as rep) trimmed only when > 15 s/km slower, all-steady runs skipped, zero-km steps dropped. Target pace uses the same trimming.
- `tabFor` respects effort (steady single → Single, fast reps → Reps, else Builder) so Save never changes the key. `subProblem`: whole seconds, km ≤ 2 decimals.
- Screens: New run card step 2 has **Skip**; All runs filter drops a stale sub-type; unit tap converts m ↔ km; Recovery accepts "90" or "1:30"; pill text truncates.
- **Device test round 1 (2026-11-28, Bar):** a 4′/1′ run was labelled by distance. Fix: per rep position the round, steady metric wins (time within 2 s of a 15 s mark and ≤ 3 s apart vs distance within 15 m of 100 m and ≤ 30 m apart; tie → distance). Singles: race distance → 5-minute time goal → nearest 0.5 km (13.5 km stays 13.5). Self-check cases added. Bar to re-test that run.
- **Device test round 1b:** warm-up / cool-down counted on tempo runs. Fix: main set = steps between a slow first/last work step (> 15 s/km slower than the middle); one main step → its own distance/time (`6 km`, `20′`) instead of the run total. Runs without Watch steps still use the total (no way to see the warm-up).
- Pre-existing: `src/utils/compare.check.ts` can't run under plain node (extension-less import) — untouched.
- **Migration ran** (Bar, 2026-11-28). JS only, no rebuild. Device test checklist = plan Task 9 Step 2 (full list given in chat 2026-11-28: detection, New run card, sheet, Run Detail, All runs, sync). Jira RA-42 description rewritten 2026-11-28 (Bar approved).
- **Effort levels (`feature/effort-levels`, 2026-11-29): done, committed; tested on future runs (Bar has few plan runs to check now).** Spec `docs/superpowers/specs/2026-11-29-effort-levels-design.md`, plan `docs/superpowers/plans/2026-11-29-effort-levels.md`. Watch-plan work steps get Fast / Steady / Easy against the work steps of the 8 weeks before the run (else Bar's own-pace rule); recoveries are Rest unless the plan sets a float pace. Backfill flag `plan_backfill_5` re-runs once on the next app start (dev build with the WorkoutPlan module, no new build needed). Starting values to tune on device: 20 s/km group jump, 65 s/km steady line, 56 days, 10 steps. Known: without history, a run of 400 m @ 3:45 + 200 m @ 3:20 splits into Steady + Fast (25 s/km apart); with history both are Fast. Tuning risk (review 2026-11-29): 8 weeks of reps at many paces can chain into one wide group (20 s/km jumps get filled in), so a 5:00 rep could read Steady, or refs never form; if so, use one median pace per run per step position instead of every segment. Device test: a run whose sub-type was already saved (Confirm / Save) keeps its old efforts (`F / F`), so the filter can show two sub-types for one workout; reset those in the sub-type sheet. Known race: a pull-to-refresh import while the first backfill is still running judges that new run on its own paces until the next login.
- **RA-40 Real Interval Step Names (`feature/step-names`, 2026-11-28): implemented, not committed, not device-tested.** Spec `docs/superpowers/specs/2026-11-28-workout-plan-design.md`, plan `docs/superpowers/plans/2026-11-28-workout-plan.md`. Bar must run `eas build --profile development --platform ios` (new native module `modules/workout-plan`), then plan Task 5 Steps 2–3 (device test; also answers whether the plan is a snapshot or the saved workout's current version). Step labels = kind · planned amount ("Work · 800 m", "Recovery · 90 s"), Warm-up / Cool-down (Bar 2026-11-29). 2026-11-29: Bar's log showed sample-based step distances are smeared (400 m rep → 0.26 km), so most plans didn't fit → added `getStepKm` (Watch's own step distance) to the module + `withStepKm`; fit back to ±10 %; backfill flag `plan_backfill_3`. **Needs another EAS dev build.** Built and checked on Bar's phone 2026-11-29: 63 of 64 interval runs fit their plan (after a ±25 m floor for short sprints); 2025-12-06 stays guessed (a real skip). Temp log removed. Then: step name columns widen to the name; target paces come from the plan steps first (a saved pre-RA-40 sub-type or no type no longer hides them); an open step no longer drops every goal of its plan (backfill flag `plan_backfill_4`). Review fixes: a run ending in the "Open" segment must match the plan's full step count; distance recovery goes to the Builder tab; more than 50 reps → guess instead of a sub-type; Run detail Target pace uses the effective sub-type (saved ?? detected). Jira RA-40 update: draft first, post after Bar approves.

### Done: RA-45 Smart Insights — `feature/smart-insights` (merged 2026-11-28, device-tested OK)

**Left:** Jira RA-45 rewrite (draft first, Bar approves).

Brainstorm done with Bar; spec `docs/superpowers/specs/2026-11-28-smart-insights-design.md` approved; plan `docs/superpowers/plans/2026-11-28-smart-insights.md` (9 tasks; Task 9 = Jira draft + Bar's device test). The plan's pure code (facts, rules, rank, phrases) was dry-run in a scratch copy: all three self-checks pass.

**Implemented 2026-11-28** (Sonnet implementers, Opus review per batch; tsc + `facts.check` / `rules.check` / `phrases.check` / `summary.check` pass). **Not committed, not device-tested.** Changes vs the plan, from reviews:
- Streak: hidden when there's no streak and the usual week (median of the last 8 full weeks) is 0; `runIds` fixed when this week hasn't reached the target yet.
- Steps record: needs a ≥ 10% change; "{month} last year" only with all 11 earlier 30-day blocks, else "since you started tracking". Z2 share skips empty HR histograms.
- Phrases: "runs {delta} …" phrasings removed, "has been steady at", "in 30 days" wording; `phrases.check` guards doubled words.
- Screens: detail axis labels without units (they were cut off), run rows 10 px apart and capped at 20, `Sparkline` `ring` prop (lime hero), subtitle `textSecondary`, highest-HR chart is a line.
- **Check on device:** the efficiency chart plots s/km, so a faster pace draws the line going *down*; the detail screen redirects to the feed if its card disappears after a Health refresh (rare, e.g. load + HRV stop matching).
- **Next:** Bar's device test (plan Task 9 Step 2), then Jira RA-45 rewrite (draft first, Bar approves). Key choices: 13 insights (R1–R6, H1–H7), rule-based wording (option A, no AI; B = LLM later, cloud or on-device), daily edition, steady findings always shown, shared running insight screen, lime layout A (one lime hero + lime outlines). RA-15 = small on-device classifier on `src/facts/`. Jira RA-45 rewrite: draft for Bar first.

### Other suggested tasks

1. **RA-42 Run Sub-Type**: builds on run types (reps × distance / distance / sets).
2. **RA-35 Search** in All runs (the box is a placeholder) / **RA-15 auto-suggest run type** (reuses `pickRunType` and the New run card).
3. **RA-43 cadence + stride**: stride needs a new Health type → new dev build.
4. Later: RA-6 units (km/mi), RA-44 app tour (after the tab layout is settled), RA-40 real step names (implemented, device test pending).

Shoes follow-ups (minor, no ticket yet): a deleted shoe stays on a second signed-in device until logout/in (no tombstone); moving a run off a shoe doesn't lower its alert levels; Metro "Require cycle" warning `useRunStore` ↔ `src/shoes/alerts.ts` (harmless).

## Done: RA-22 Zones Summary — `feature/month-zones` (device-tested 2026-11-27)

Claude session name: `feature/month-zones`.

- Spec `docs/superpowers/specs/2026-11-27-month-zones-design.md`, plan `docs/superpowers/plans/2026-11-27-month-zones.md`. Mockups (gitignored) `.superpowers/brainstorm/1651-1795798211/content/`.
- **Decisions with Bar (2026-11-27):** Dashboard part lives **inside the Last 30 days card** and covers the **last 30 days** (`inLast30Days`, same window as the card), not the calendar month; no comparison with the previous 30 days. Design C: one bar per zone, % only. Own run-type pill (zones only, resets on restart). All runs month header: new right-aligned line `● Z2 64% · ● Z3 22%` (option A), follows the type filter; second zone only when ≥ 1%. Compare picker shows the same header line.
- **State:** implemented, `zones.check` / `compare.check` / tsc pass. **Device-tested 2026-11-27 (Bar), all pass.** Committed and pushed; merge via PR.
- **Jira RA-22:** description updated 2026-11-27 (Bar approved): last 30 days inside the Last 30 days card, ≥ 1% rule, empty-state text.

Other open items: RA-35 Search (the All runs search box is a placeholder; wait for RA-39 merge, same file); RA-15 auto-suggest (reuses `pickRunType` and the Dashboard card, needs RA-39 in `main`).

## Big decisions made (2026-11-08)

1. **Phase 2 started: Supabase** for auth + cloud Postgres. FastAPI kept only for the future ML `/suggest-type` classifier. Supabase project ref `cbbalftydzsfbqategub` (Frankfurt, free tier). Keys live in `.env` (gitignored): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` (publishable key — never the secret/service_role key).
2. **Boundary rule:** only `src/api/` imports `@supabase/supabase-js`. Screens/stores import from `src/api/auth.ts`.
3. **DB stores a full copy of every run** (summary, splits, segments, zones, weather) forever — ~1–2 KB/run, no 1-year window. Raw HR/GPS streams not stored yet (decide in Phase 3).
4. **Offline support** is required (RA-34).
5. **Login:** email+password with confirmation, native Google, native Apple (App Store 4.8 requires Apple when Google is offered), in-app account deletion (App Store 5.1.1). DOB removed from signup — it moves to the personal-info form.
6. **Onboarding flow (target):** Signup → Health permission (RA-3) → Personal info form prefilled from HealthKit (RA-11) → Dashboard.
7. GitHub CI workflow disabled (manual-trigger only) in `.github/workflows/ci.yml` — Bar has no GitHub subscription.

## Roadmap (foundation order)

| # | Branch | Jira | Status |
|---|---|---|---|
| 1 | `feature/user-auth` | RA-18 Login | **Done**, merged |
| 2 | `feature/manage-db` | RA-34 Manage DB | **Done**, merged 2026-11-20 (see RA-34 section) |
| 3 | `feature/healthkit` | RA-3 Apple Connectivity | **Committed, not merged** — only test left: a new run (2026-11-21) via pull to refresh. Pass → merge into `main`. |
| 4 | `feature/add-personal-info` | RA-11 Personal Info + RA-10 Edit Profile | **Done 2026-11-21, device-tested, committed** (see section below). Branched from `feature/healthkit`. |
| 5 | `feature/hr-zones` | RA-9 Custom HR Zones (4 methods + preview) + most of RA-21 | **Done 2026-11-22, device-tested, matches Fitness; real HR chart fix included.** Committed + pushed, Jira updated. PR after `feature/add-personal-info`. |
| 6 | `feature/run-type` | RA-39 Set Run Type Manually (+ new-run card, bulk Set type) | **Done, fully device-tested** (real new Watch run passed 2026-11-24). Merged 2026-11-25. See section below. |
| 7 | `feature/shoes` | RA-8 Shoes (catalogue, logos, defaults, alerts, delete) | **Done**, merged 2026-11-25, device-tested. See section below. |

**Merge order (stacked branches):** `feature/healthkit` → `main` (Bar, 2026-11-22, after the new-run test), then `feature/add-personal-info` → `main`, then `feature/hr-zones` → `main`. Each branch contains the one before it, so merging in this order keeps every PR small. A fix needed in an earlier branch goes on that branch, then gets merged forward into the later ones.

## Jira

Site `baranchel.atlassian.net`, project **Run App** (key `RA`), cloudId `0b1d9b12-7ac5-4f49-9460-7a62e28ffb36`. Accessed through the claude.ai Atlassian connector.
- **All tickets have content (2026-11-18 session with Bar).** Key decisions captured in the tickets:
  - New story **RA-38 Insights** (Insights tab): RA-29 More Health Data + RA-31 VO2max moved under it. Apple Health metrics first, calculated metrics/race predictions at the end.
  - **Merged/dropped (Bar closes them in Jira):** RA-19 → RA-6 Preferences; RA-30 → RA-12 My Devices; RA-32 dropped (goals live in RA-23, the app never plans runs).
  - RA-21: changing zones recalculates past runs (HR re-read from Apple Health). Zone names will be renamed later.
  - RA-9: 4 zone methods (% HRmax default, Karvonen, LTHR, manual), always 5 zones, chart preview per method.
  - RA-11: required first/last name + DOB; everything else optional and prefilled from Health.
  - RA-8 Shoes: own brand/model/recommended-km catalogue in Supabase (no public API exists), default shoe per run type, 90% alert.
  - RA-15: suggest type with confirm/change, learns per user; past-runs backfill undecided.
  - RA-20 social and RA-31 predictions are end-of-roadmap. RA-4 Design stays open until the end.

## Done: RA-18 User Auth — `feature/user-auth` (merged)

- Spec: `docs/superpowers/specs/2026-11-08-user-auth-design.md`
- Plan: `docs/superpowers/plans/2026-11-08-user-auth.md` (6 tasks), executed with subagent-driven development (implementer → spec review → code-quality review per task, then stop for Bar to test and commit).

### Supabase dashboard setup already done by Bar
- Site URL `chronodrom://`; Redirect URLs `chronodrom://**`, `exp://**`
- Email confirmation ON (built-in mailer, low rate limit — fine for now)
- `public.delete_account()` SQL function created
- Google Cloud project created; OAuth client IDs:
  - iOS: `150562947459-mr8v6bn2bkmerq1b7cb2n72om2evk8jq.apps.googleusercontent.com`
  - Web (for Supabase): `150562947459-3d95s7d53cvgfoj7v7ik2qdncgv5gfeb.apps.googleusercontent.com`
  - (Supabase Google/Apple provider config is plan Task 5 Step 2 — not confirmed done yet.)
- Bar has a paid Apple Developer account.

### Task status
- **Task 1 — DONE**, reviewed, tested on iPhone (commit status unknown — ask Bar). Supabase client, error mapping (+ `node src/api/authErrors.check.ts` self-check), `useAuthStore`, auth gate. Deviation from plan after review: `app/_layout.tsx` always renders the `Stack`; a `SplashGate` component holds the splash; guards are `!loading && !session` / `!loading && !!session`; `app/index.tsx` returns null while loading.
- **Task 2 — DONE (2026-11-18), tested on iPhone end to end** (signup → email → link → logged in, via `npx expo start --tunnel`). Custom SMTP set up (Gmail app password, smtp.gmail.com:587, email rate limit 30/h). TEMP logs removed. History of the bug below.
- (old) Task 2 — implemented + reviewed, was blocked on device test. Email signup (no DOB), login, resend, "check your email", `app/auth-callback.tsx`. Review fixes applied: `EMAIL_NOT_CONFIRMED` shared constant; signup resend double-tap guard. Commit status unknown — ask Bar.
  - **Open bug:** the confirmation email link had `redirect_to=chronodrom://` (the Site URL fallback) instead of the Expo Go URL `exp://<ip>:8081/--/auth-callback`, so Safari errored. Supabase rejected the requested redirect even though `exp://**` is in the allow-list.
  - **Suggested fix (waiting for Bar's result):** add the exact Expo Go address from the Metro line (`Metro waiting on exp://192.168.x.x:8081`) as `exp://192.168.x.x:8081/--/**` in Redirect URLs, verify entries have no spaces and are saved, then sign up again / resend. If still failing: get the Metro line + a screenshot of the Redirect URL list; consider logging `Linking.createURL('auth-callback')` from `signUp`.
  - **2026-11-16 update (desktop session):** Bar added `exp://192.168.68.62:8081/--/**` to Redirect URLs (list now: `chronodrom://**`, `exp://**`, that one). Temporary log in `src/api/auth.ts` `linkTo()` printed `exp://192.168.68.62:8081/--/auth-callback`, which matches the allow-list. The email Bar tapped still said `redirect_to=chronodrom://`, but Supabase was rate-limiting ("too many attempts"), so no new email was sent. That link was most likely from an older email sent before the entry was added. **Next:** once the rate limit resets, check that Metro still shows the same IP, sign up with a new `+alias`, and check `redirect_to=` in the email. If it works, remove the `// TEMP` log in `linkTo()`. If it still says `chronodrom://`, collect the full link and the `[auth]` log line.
  - **2026-11-18 ROOT CAUSE FOUND:** Supabase rejects every redirect whose host is an IP address (`exp://192.168.68.61…`, `exp://10.…`, `exp://8.8.8.8…`), whatever the allow-list says. Hostnames pass `exp://**` (`exp://localhost…`, `exp://x.exp.direct/--/…`, `chronodrom://auth-callback` all accepted). Proven without sending email: `GET /auth/v1/verify?token=pkce_invalidprobe&type=signup&redirect_to=<url>` replies 303 to the accepted redirect, or to `chronodrom:` when the URL is rejected. **Fix:** test email links with `npx expo start --tunnel` (Expo 58 tunnel URL is `exps://<name>.on.expo.app/--/auth-callback`, so Redirect URLs needs `exps://**` as well as `exp://**`. The tunnel also needs `ws` ^8 in devDependencies because of a ws 7/8 clash in Expo's packages) or in the EAS dev build (`chronodrom://auth-callback`). No code change needed. The IP-specific Redirect URL entries are useless and can be deleted.
  - **State at end of 2026-11-18:** `exps://**` added to Redirect URLs and verified accepted (probe). Redirect URLs are now `chronodrom://**`, `exp://**`, `exps://**` (+ old IP entries, safe to delete). Last real email (11:43) was sent before `exps://**` existed, then the built-in mailer hit its limit (429). **Next:** Bar sets up custom SMTP (Gmail app password for dev: smtp.gmail.com:587; Resend + own domain before launch, because the built-in mailer only delivers to Supabase team members) and raises Rate Limits → emails/hour. Then with `npx expo start --tunnel` running, sign up once with a new alias, check `redirect_to=exps://…`, tap it, and confirm the dashboard opens logged in. Then remove the `// TEMP` log in `src/api/auth.ts` → Task 2 done.
  - **2026-11-18 later:** Email link now opens auth-callback in Expo Go (redirect fixed, password login works over tunnel). The code exchange failed: iOS cancelled the request (`fetch failed: cancelled`) while the app was waking from Safari, and auth-js **deletes the PKCE verifier on any failed exchange** (GoTrueClient `_exchangeCodeForSession` catch block), so no retry is possible. Fix in `src/api/auth.ts`: `whenActive()` waits for `AppState` `active` before exchanging. `pkce_code_verifier_not_found` now has its own message. **Untested:** waiting for the email rate limit. Check the `[auth] AppState before exchange =` log. Remove all `// TEMP` logs in `auth.ts` once it works.
  - **Before launch:** warning `WebCrypto API is not supported` means PKCE falls back to `plain` instead of `S256`. Add a WebCrypto polyfill (e.g. `expo-crypto` / `react-native-get-random-values`, check the Supabase RN guide).
  - Note: confirmed in `node_modules/@supabase/auth-js` that `resend()` does send the PKCE code challenge in v2.119 — resent emails are fine.
- **Task 3** forgot/reset password — implemented as written in the plan (2026-11-18): `app/forgot-password.tsx`, `app/reset-password.tsx`, `resetPassword`/`updatePassword` in `src/api/auth.ts`. Reuses `exchangeAuthCode`, so it gets the wait-for-active fix. tsc passes. **Device-tested 2026-11-18:** forgot → email → link → new password → logged in. Old password rejected and reused link checks also pass (Bar). Old IP Redirect URL entries deleted. WebCrypto/PKCE `plain` fallback deferred (Bar).
- **Task 4** delete account — implemented as written in the plan (2026-11-18): `deleteAccount()` in `src/api/auth.ts`, Settings has a "type DELETE" confirm. `public.delete_account()` confirmed to exist and to refuse anonymous callers (anon RPC → 42501 permission denied). tsc passes. **Device-tested 2026-11-18:** account deleted and gone from Supabase. Cancel button made bigger with more space above it (Bar's request).
- **Task 5** native Google + Apple + EAS dev build — code done (2026-11-18): packages installed (`expo-apple-authentication`, `@react-native-google-signin/google-signin` v17, `expo-dev-client`), `app.json` (usesAppleSignIn + Google `iosUrlScheme`, which the plugin requires), `eas.json`, Google IDs in `.env`, `signInWithApple`/`signInWithGoogle` in `auth.ts`, Apple button above Google on login + signup (Bar's new design leaves out these screens, so the layout is my call). Supabase Google + Apple providers confirmed enabled (`/auth/v1/settings`). tsc + `expo config` pass. **DONE 2026-11-18:** EAS set up (projectId in app.json, env vars in EAS `development`, iPhone registered, Developer Mode on), dev build installed. All 4 device tests pass: Apple, Google, cancel shows no error, email link via `chronodrom://` in the dev build. Run with `npx expo start --dev-client`. Before the first TestFlight build: add the same 4 env vars with `--environment production`.
- **Task 6** docs update — DONE (2026-11-18): `architecture.md` (file tree, dependencies, dev workflow incl. email-link/tunnel/SMTP rules) and `CLAUDE.md` (Supabase stack line, dev build, tunnel, npm install after a branch switch).
- **Final review (2026-11-18):** 7 findings. 6 fixed: double-tap guard on the social buttons, 10 s timeout in `whenActive`, Apple name save retried once, "needs the dev build" message for Google in Expo Go, self-check cases, misplaced comment. Re-tested on device by Bar.
- **Hardening (2026-11-18):** `expo-crypto` added. `src/api/supabase.ts` maps `globalThis.crypto` (getRandomValues + subtle.digest) onto expo-crypto, so PKCE uses real randomness + S256 instead of Math.random + `plain`. Apple sign-in sends a nonce (SHA-256 to Apple, raw to Supabase). tsc passes. **Needs a new dev build** (expo-crypto is native), then re-test: Apple sign-in, one email link, and check that the `WebCrypto API is not supported` warning is gone.
- Rebuilt + re-tested 2026-11-18: Apple (with nonce) and email link work, WebCrypto warning gone. Removed the deprecated `lock: processLock` option (supabase-js 2.119 coordinates refreshes without a lock). `onAnimatedValueUpdate` warnings are React Native noise, not auth.
- **RA-18 complete. Next:** Bar commits + merges, then RA-34 (`feature/manage-db`).

After all tasks: final whole-branch code review, then the finishing-a-development-branch flow (Bar handles git).

## Done: RA-34 Manage DB — `feature/manage-db` (merged 2026-11-20)

- Spec `docs/superpowers/specs/2026-11-18-manage-db-design.md`, plan `docs/superpowers/plans/2026-11-18-manage-db.md`. Design: Supabase = truth, SQLite copy + outbox, `syncNow()` push→pull; edits in `runs.edits`; 7 default types per user (DB trigger); dev "Load sample runs" button in Settings.
- **2026-11-20:** Tasks 1–9 implemented (subagents), tsc clean, `node src/db/sync.check.ts` passes. Opus review of the sync core found 1 critical + 3 important issues, all fixed: `runs` PK is `(user_id, id)` (a second account on one phone would silently lose its runs), metric columns `double precision` (HealthKit sends fractions), pending inserts no longer block pulled rows, keyset paging + 60 s overlap on pull, epoch guard so a logout mid-sync can't leak rows into the next user.
- **2026-11-20 device-tested (dev build), all pass:** schema applied (anon gets `permission denied`, 7 types per existing account via backfill), seed → 47 runs, re-seed no duplicates, all screens on real data, offline edit → synced as `edits: {"distanceKm": 8}` with `distance_km` untouched, logout/login restores history from the cloud, unsynced-changes warning, second account isolated, delete account cascades.
- **Final review (2026-11-20):** no critical issues. Fixed: a forced sign-out (rejected refresh token) no longer wipes unsent edits (only explicit logout / delete calls `clearAll()`); Edit Run sends only the fields the user touched; `fmtMMSS` rounds first (no "3:60"); logout double-tap guard + "Syncing…". Left as is (minor): the type filter label reads `getState()` (stale if a type is renamed mid-session), `MOCK_RUNS` ships in the prod bundle until RA-3 removes the seed, no dedicated empty state on Dashboard "Recent runs" / All runs ("No runs match this filter.").
- Re-tested after the final-review fixes (edit stores only the changed field, logout OK). Committed, PR merged into `main` 2026-11-20. Bar moves RA-34 to Done in Jira.
- **Test on the first TestFlight/preview build:** open the app with no internet (airplane mode) → saved runs show, an edit made offline survives a restart and syncs when back online. Can't be tested in the dev build: it loads its JS from Metro, so it won't open without Wi-Fi.
- **Decide in RA-3:** `runs.date` is a `date` (no start time) — consider `timestamptz` before real HealthKit data arrives (touches every screen that uses `run.date`). HealthKit → Run mapping must give `id` = workout UUID.

## Current task: RA-3 Apple Connectivity — `feature/healthkit`

Claude session name: `feature/healthkit`.

- **2026-11-20:** spec `docs/superpowers/specs/2026-11-20-healthkit-design.md`, plan `docs/superpowers/plans/2026-11-20-healthkit.md`. Tasks 1–8 done (subagents + review), tsc clean, both self-checks pass (`node src/healthkit/import.check.ts`, `node src/db/sync.check.ts`). Dev seed + `src/mockData.ts` removed. Design summary in `architecture.md` → HealthKit import.
- **Bar to do before testing, in this order:** (1) run `supabase/migrations/2026-11-20-started-at.sql` in the Supabase SQL Editor **before the new build first opens** — a push rejected for the missing column is marked `failed` for good (never retried), so those runs would stay local-only; (2) delete the old dev sample runs from the cloud (`delete from public.runs where started_at is null;` — every row before RA-3 is seed data); (3) new dev build `eas build --profile development --platform ios` (HealthKit is native) and reinstall.
- **Final review (Opus) fixes applied:** HealthKit UUIDs are uppercase but Postgres returns uuids lowercase → every run would have shown twice; now lowercased everywhere (+ check). Import stops if a logout happens mid-import (epoch guard, like sync) and a new login starts its own import. HealthKit errors can no longer leave index / the Health screen stuck. `importNewRuns()` now syncs first itself (callers simplified), so cloud runs are known before dedupe. All progress listeners get updates. Unit `"meters"` (what the library really sends) handled.
- **Device test round 1 (2026-11-20):** import works. Compared one run with Fitness → now matched exactly: splits come from Apple's own km **segment events** (type 7; km + mile chains, km chain = ceil(km) links) minus pause/resume time; HR avg/min/max from the workout's HR statistic (`getStatistic`); new `calories` column (active kcal, `totalEnergyBurned`; migration `2026-11-20-calories.sql`, SQLite v3); Fitness truncates (time, elevation, temperature, calories), we do too; date uses `HKTimeZone`. Real run is now a fixture in `import.check.ts`. Re-import needed for existing rows (`delete from public.runs;` then log out/in).
- **Intervals (done, option 1 chosen by Bar):** custom-workout steps are HealthKit **activities** (start/end/duration only — the library exposes no step names). Saved as `segments` labelled "Step N" + "Open" (time after the last step); time = activity duration (pause-free), distance = distance samples in range, HR = mean; colour by pace group (biggest pace gap ≥ 30 s/km splits rep/rest, else all main). Segment tables now show `seg.label`. Debug logger removed. Note: Fitness shows the *goal* time for time-goal steps (e.g. 2:30 vs our 2:29).
- **Precise distances (2026-11-20, Bar's ask):** `fmtDistance` is the only distance format app-wide (dashboard, cards, Compare, Run Detail, splits, intervals): "374 m" under 1 km, else 2 decimals ("9.07 km", whole km stays "1 km"), 0 stays "0 km". JS only, no rebuild.
- **Jira created 2026-11-20:** RA-39 Set Run Type Manually, RA-40 Real Interval Step Names (spike, native patch), RA-41 Guess Interval Step Names (optional, rules → ML with RA-15).
- **Left as is (minor):** Watch samples that sync after the workout object are missed (anchor moves on; RA-21 re-reads HR); first import pushes one HTTP upsert per run (RA-34 design), fine for now.
- **Committed 2026-11-20** (6 commits, tree clean; not merged). Device-tested so far: import, Fitness match (17 Nov run), intervals, precise distances, "Not now" reinstall path (2026-11-21; Dashboard shows the cloud runs after login, as it should).
- **Next:** only a new run via pull to refresh (2026-11-21) is left; Bar is skipping the other Task 9 items (duplicates after reopen, Watch+other-app, offline, older runs' weather, non-Watch run). Edit+type-kept waits for RA-39. If the new run fails, fix it on `feature/healthkit` (switch back), then merge.
- **For RA-11 (next branch):** `readBodyData()` in `src/healthkit/bodyData.ts` already reads DOB, sex, height, body mass, resting HR, VO2max (permission already asked in RA-3) — now used by the personal-info form. (Done in RA-11: `MOCK_HR_MAX` replaced by `effectiveHrMax`.)
- **Jira follow-ups (draft wording first, Bar approves):** new ticket for interval **segments** from HealthKit (left null in RA-3); note on **RA-12** about letting the user pick which source wins when the same run is in Health twice.
- **Untested on device:** shape of workout metadata (elevation/weather), `productType` Watch detection, humidity scale (0–1 vs 0–100 handled both ways).

Inputs that shaped the design (kept for reference):
- **Package:** `@kingstinct/react-native-healthkit` is in the stack (`CLAUDE.md`) but **not installed yet**. It's native → needs `app.json` HealthKit entitlement + usage strings and a **new EAS dev build** (`eas build --profile development --platform ios`). Logic goes in `src/healthkit/` (empty folder).
- **Onboarding (target):** Signup → Health permission (RA-3) → Personal info form (RA-11) → Dashboard.
- **Import must use the RA-34 data layer:** map each HKWorkout → `Run`, `id` = HealthKit workout UUID, save with `writeChange('runs', 'insert', runToRow(run))` (insert-if-missing: never overwrites type/notes/edits), then `useRunStore.getState().load()` + `syncNow()`. HealthKit is read-only.
- **Replace the dev seed:** remove the `__DEV__` "Load sample runs" button (Settings) + `seedSampleRuns` / `seedRows` / mock import in `useRunStore` — this also drops `MOCK_RUNS` from the prod bundle.
- **Decide early:** `runs.date` is a `date` (no start time). Consider `timestamptz` before real data arrives — touches every screen that uses `run.date` and needs a Supabase migration (the cloud `runs` table only holds sample data now, so dropping/recreating it is cheap).
- Metric columns are `double precision`, so fractional HealthKit values are fine. Splits / segments / zones / weather come from HealthKit samples — decide what is computed at import time vs on demand (raw HR/GPS streams are not stored, Phase 3 decision).
- (Done in RA-11) `MOCK_HR_MAX` replaced by `effectiveHrMax` in `src/utils/profile.ts`.

Open items carried over: RA-24 white flash on logout (below); first TestFlight build must check offline app start (see RA-34 section).

## Open bugs — RA-24 Bug Fixes (`feature/bug-fixes`, not started)

- **White flash on logout (found 2026-11-20).** Logging out shows a white screen for a moment before the login screen. Cause: when the tabs are removed, the app briefly falls back to `app/index.tsx` (which redirects to login); during that switch the bottom layer is React Navigation's default theme background (`#f2f2f2`), because only the screens paint `colors.bgApp`. Fix: in `app/_layout.tsx` wrap the `Stack` in `<ThemeProvider value={{ ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bgApp, card: colors.bgCard } }}>` (`import { DarkTheme, ThemeProvider } from 'expo-router'` — Expo 58 bundles React Navigation inside expo-router; there is no separate `@react-navigation/native` package). JS-only, no rebuild. Not caused by RA-34 (navigation untouched there).

## Current task: RA-11 + RA-10 — `feature/add-personal-info`

Claude session name: `feature/add-personal-info`.

- Spec `docs/superpowers/specs/2026-11-21-personal-info-design.md`, plan `docs/superpowers/plans/2026-11-21-personal-info.md` (10 tasks). Decisions with Bar: RA-9 gets its own spec; metric only until RA-6; profile goes through the sync layer (offline); signup has First + Last name; required fields marked with a red `*` text (not an icon); Sex dropdown Male / Female / Prefer not to say; label "VO2max (if known)".
- **2026-11-21:** Tasks 1–9 implemented (Sonnet implementers, Opus review per batch; no Critical/Important left). tsc clean; `profile.check`, `sync.check`, `import.check` pass. Review fixes applied: offline-created profile gets `unit = 'km'`; Health screen opened from Settings goes back instead of stacking a second tab bar; the Health prompt no longer waits for the profile sync; opening the DOB picker no longer fills 1 Jan 1990 by itself.
- **Bar to do:** (1) run `supabase/migrations/2026-11-21-profile.sql` in the SQL Editor **before** opening the new code — a profile push rejected for missing columns is marked `failed` for good and the edit is lost; (2) JS only, no rebuild: `npx expo start --dev-client`; (3) device test = plan Task 10.
- **Device-tested 2026-11-21 (dev build), all pass:** existing account → form once (name split, Health prefill) → dashboard; edit from Settings + HRmax on the zones screen; new `+alias` signup with first/last name. A second account on the same phone skips the Health screen: iOS shows its Health prompt once per install, not per account (`needsHealthPrompt` = false). Expected; the new account still imports this phone's Health runs (clearAll resets the anchor).
- **Known limits (accepted):** the first full import runs before the form, so past runs keep zones from 190 / 220 − age until RA-21. In edit mode an optional field left empty is prefilled from Health again. Google names are split from `full_name` at the first space (editable).

## Done: RA-39 Set Run Type Manually — `feature/run-type` (merged 2026-11-25)

Claude session name: `feature/run-type`.

- Spec `docs/superpowers/specs/2026-11-22-run-type-design.md`, plan `docs/superpowers/plans/2026-11-22-run-type.md`. Mockups (gitignored) `.superpowers/brainstorm/886-1795350874/content/` (`run-type-picker.html`, `new-run-prompt-v2.html`, `bulk-set-type.html`). Jira RA-39 updated with the added acceptance criteria (Bar approved).
- **Decisions with Bar:** picker = native iOS sheet (option A, reuses the All runs filter's `pick()`; no colours); classifying old runs is optional; **runs that started after the account was created must be answered** (a type or Unclassified) via a lime Dashboard card (option B, never a forced pop-up); a run made while logged out also asks after the next login; bulk **Select** mode in All runs with Select all + an **Unclassified** filter option, and "Set all N ›" on the card for users back from a long logout.
- **Implementation (Sonnet implementers, Opus review per batch):** `runs.needs_type` (SQLite v7 + cloud), `needsType()` (trims Supabase microseconds so Hermes can parse), `useRunStore.setType(ids, typeId)`, `pickRunType()`, Run Detail pill, Dashboard `NewRunCard`, All runs mode `none | compare | bulk`. Checks: `sync.check` (needs_type round-trip + re-import tripwire), `import.check` (`needsType` cases), tsc clean.
- **Bar to do:** (1) run `supabase/migrations/2026-11-22-needs-type.sql` in the SQL Editor **before** opening the new code (a push rejected for the unknown column is marked `failed` for good); (2) `npx expo start --dev-client` (JS only, no rebuild); (3) device test = plan Task 8.
- **Known limits (accepted):** one outbox op + one HTTP update per run in a bulk set; after `delete from public.runs;` (dev re-import) every run since the account was created asks again.
- **Device-tested 2026-11-22 (Bar):** pill, Unclassified filter, bulk Set type, offline change, card via faked `needs_type`, re-login: all pass. Real new Watch run tested 2026-11-24: the card appeared by itself. All tests pass.
- **Search** in All runs is a placeholder (RA-35), not an RA-39 bug.
- **Follow-up:** RA-3's left-over test "an edit and the type are kept after a re-import" can now be run.

## Done: RA-8 Shoes — `feature/shoes` (merged 2026-11-25)

Claude session name: `feature/shoes`. Stacked on `feature/run-type` (needs its SQLite v8 and `setType`).

- Spec `docs/superpowers/specs/2026-11-23-shoes-design.md`, plan `docs/superpowers/plans/2026-11-24-shoes.md` (13 tasks; Task 13 = Bar's device test). Design summary in `architecture.md` → Shoes, UI in `FRONTEND_SPEC.md` → Shoes.
- **Decisions with Bar (spec):** own catalogue in Supabase, 21 brands / 284 models (brand sites + RunRepeat; Karhu from memory); recommended km by kind of shoe (max-cushion 750, daily 700, trail 650, tempo 550, race 400), editable per shoe; shoe colour for pairs of the same model; alerts: 90% pop-up + Dashboard card, 100% pop-up (Retire / Close) + card; default shoe per run type only fills a run with no shoe; past-runs step with an editable distance → `extra_km`; no delete, no photos.
- **Changes vs the plan:** `ShoeCard` lives in `src/components/ShoeCard.tsx`. `editShoe()` (`src/shoes/alerts.ts`) is the one save path for editing an existing shoe (lowers remembered alert levels, then runs the 90 / 100% check). The store refuses invalid shoe writes (`shoeProblem` in `shoes.ts`), so a bad op never enters the outbox. `setType` writes the default shoe as its own outbox op. HealthKit inserts leave `shoe_id` out when null. The catalogue fetch times out after 8 s. `compare.check` runs with `npx tsx src/utils/compare.check.ts`.
- **State (2026-11-24):** implemented, Opus review twice with fixes applied, `npx tsc --noEmit` clean, all self-checks pass. **Not committed, not device-tested.**
- **Bar to do:**
  1. Run `supabase/migrations/2026-11-24-shoes.sql`, then `2026-11-24-shoe-catalogue.sql`, in the Supabase SQL Editor **before** opening the new code. The first is **not re-runnable** (creates fail the second time); a push rejected for a missing table / column is marked `failed` for good.
  2. Optional: upload brand PNGs to Storage bucket `brand-logos` (file = brand name lowercase, non-alphanumerics → `-`: `nike.png`, `new-balance.png`, `inov-8.png`, `la-sportiva.png`). Without them the app shows initials.
  3. No new dev build (JS only): `npx expo start --dev-client`.
  4. Device test = plan Task 13.
- **Merge order:** the `feature/run-type` PR first (normal merge commit, **not squash**, since shoes is stacked on its commits), then the `feature/shoes` PR against `main`.
- **Device test round 1 (2026-11-24, Bar):** looks good. Changes asked and made: (1) after adding a shoe, a "Default for which runs?" checklist (future runs only), shown again when the shoe on a run changes (replaces the single yes/no prompt); (2) Delete shoe on the Edit screen and by swiping a row left in My Shoes (`ReanimatedSwipeable`; outbox gets a `delete` op kind, shoes only); (3) the keyboard no longer hides the Limit field (`automaticallyAdjustKeyboardInsets`). Opus-reviewed; blank page after deleting from a Dashboard-opened shoe page fixed. Re-test these three.
- **Round 2 (2026-11-24, Bar):** the red Delete showed behind a tapped card (the card dims on press) → opaque backing, now only visible on swipe; Edit shoe gets a "Default for" row that opens the defaults checklist to add/remove types; full swipe (past half the row) asks to delete on release, iOS-style. Re-test all three.
- **Logos (2026-11-25):** 21 brand logos in `assets/brand-logos/` (Hoka and Topo Athletic added by Bar), shown on a white circle (`ShoeLogo`). Bar uploaded 19 PNGs; hoka.png and topo-athletic.png still to upload to the `brand-logos` bucket.
- **Follow-ups (minor):** a deleted shoe stays on a second signed-in device until logout/in (no tombstone). Metro "Require cycle" warning between `useRunStore` and `src/shoes/alerts.ts` (harmless). Moving a run off a shoe does not lower the shoe's alert levels.

## Current task: RA-9 Custom HR Zones — `feature/hr-zones`

Claude session name: `feature/hr-zones`.

- Spec `docs/superpowers/specs/2026-11-21-hr-zones-design.md`, plan `docs/superpowers/plans/2026-11-21-hr-zones.md` (8 tasks). Mockup (gitignored) `.superpowers/brainstorm/372-1795260023/content/zones-full-v6.html`.
- **Key decision (Bar approved):** runs store `hr_hist` (seconds per bpm) instead of zone totals; zones are computed on screen from it + the profile's zone settings, so changing the method updates every past run instantly (offline, every device). This covers RA-21's recalculation without re-reading Apple Health.
- **UI decisions with Bar:** always-vertical 4 columns (% Max "Default", Reserve, LTHR, Manual) with radio dots; card shows ranges for presets, "starts at" −/+ controls for Manual (hint text: only "Set the heart rate (bpm) where each zone starts."); confirm pop-up with the ranges + "All your past runs will be updated…". Onboarding: Health + import → Personal info → HR zones → Dashboard.
- **Refinement vs spec:** resting HR (Reserve) and LTHR fields are always shown, prefilled (else a saved LTHR couldn't be edited).
- **2026-11-21:** Tasks 1–7 implemented (Sonnet implementers, Opus review per batch). tsc clean; `zones.check`, `import.check`, `sync.check`, `profile.check`, `compare.check` pass. SQLite v5 migration runs in one transaction.
- **Bar to do:** (1) run `supabase/migrations/2026-11-21-hr-zones.sql` in the SQL Editor **before** opening the new code; (2) `delete from public.runs;` (old runs have no histogram); (3) `npx expo start --dev-client` (JS only), log out and in; (4) device test = plan Task 8.
- **Fitness match (2026-11-21, device):** first test was ~1 min off per zone. Two fixes in `hrStats` (`mapWorkout.ts`), found with a temp import log comparing 4 counting rules: (1) HR during pauses is not counted (the Watch keeps measuring while paused); (2) bpm is **floored**, not rounded, in `hr_hist` (Watch HR is often fractional; 156.6 must stay below a zone starting at 157). Now within 3 s per zone of Fitness on the 15 Nov 13.51 km run (9:32 / 1:24:44 / 19:27 vs 9:30 / 1:24:41 / 19:26). Forward weighting confirmed. Zone time column widened for times over 1 h.
- **Jira RA-9 + RA-21 edited 2026-11-21** (Bar approved the drafts).
- **Bug fixed 2026-11-22 — Run Detail HR chart showed fake data:** `hrSeries` (`src/utils/chart.ts`) was a mock-data leftover that stretched a random seeded line between min/max HR, so it looked too low. Now the import saves `hr_curve` (80 × [min, max] bpm over active time, paused HR left out) and both HR charts draw it. No HR → no chart. `hrSeries` / `genSeries` removed. SQLite v6, `supabase/migrations/2026-11-22-hr-curve.sql`; checks in `import.check.ts`.
  - **Bar to do:** (1) run `2026-11-22-hr-curve.sql` in the SQL Editor before opening the new code; (2) `delete from public.runs;`; (3) `npx expo start --dev-client`, log out and in (re-import); (4) check the HR chart on Run Detail and the Heart Rate screen looks like the Fitness HR chart.

## Current task: RA-29 Health Data on Insights — `feature/health-data`

Claude session name: `feature/health-data`.

- **2026-11-23 brainstorm with Bar:** spec `docs/superpowers/specs/2026-11-23-health-data-design.md`, mockup `.superpowers/brainstorm/insights/insights-v2.html` (gitignored). 25 Apple Health metrics on the Insights tab, read live (nothing stored except the hide/order choice in `profiles.insights_layout`), all on by default, Edit on the tab hides/reorders. One colour per group from existing tokens; lime kept for future calculated insights. Figma "01 Data & insights" (2:226) is a weekly summary, so only its heading + card style are used; Bar will redesign later.
- **Jira created 2026-11-23:** RA-43 Cadence + Stride Length on Run Screen (split out of RA-29), RA-44 First-Run App Tour.
- **Spec approved 2026-11-23.** Plan `docs/superpowers/plans/2026-11-23-health-data.md` (12 tasks; Task 12 = Bar's device test). Its pure code + `summary.check.ts` were dry-run in a scratch copy: all pass. Deliberate simplifications listed at the top of the plan (sleep detail = bars, "All" = 10 years).
- **Jira 2026-11-23:** RA-45 Smart Insights (subtask of RA-38): two sections, Running insights + Health insights, lime cards, facts only. Calculated metrics moved there from RA-29 (comment on RA-29).
- **Tab restructure idea (Bar, 2026-11-23, not decided; noted in RA-45):** Insights = insights only (RA-45) · Dashboard = health data (the RA-29 cards) + basic running data · Running = extended running data + last runs · More (replaces You) = Compare, Settings, the rest. If adopted, the RA-29 cards move from the Insights tab to the Dashboard. This branch still builds them on the Insights tab.
- **Execution (subagent-driven):** tasks 1–11 done (screens, docs), Opus review fixes applied; tsc clean, all self-checks pass. Task 12 (device test) is Bar's.
- **Device fixes 2026-11-23 (Bar confirmed both):** (1) Edit → Done failed with `no such column: insights_layout` — the phone was at user_version 7 without the column (fast refresh mid-edit); `schema.ts` now checks the real column (`PRAGMA table_info`) and adds it if missing. (2) Native iOS `Switch` hung from the top of each Edit row; it now sits in a fixed-height centred box (`switchBox`). Bar wants the native iOS switch, not a custom toggle.
- **Bar to do:**
  1. Run `supabase/migrations/2026-11-23-insights-layout.sql` in the Supabase SQL Editor **before** opening the new code.
  2. Build a new dev client: `eas build --profile development --platform ios` (new Health types in `app.json`), install, `npx expo start --dev-client`.
  3. Device test: plan Task 12 steps 3–8 (`docs/superpowers/plans/2026-11-23-health-data.md`).

## Personal Info feature (RA-11 + RA-9) — earlier notes

Bar's request: right after signup the user fills a personal-details form. Everything available from Apple Health is prefilled and editable. Includes running HR zones — automatic (from age / HRmax) or built manually. Must be stored in the cloud DB so another device doesn't need to refill it. Many features depend on this data.
- HealthKit can provide: DOB, biological sex, height, weight, resting HR, VO2max. No HRmax — can estimate from the highest HR in past workouts (often better than `220 − age`).
- (Done) `MOCK_HR_MAX` replaced by the per-user value (`effectiveHrMax`).
- Resume this brainstorm only after RA-18, RA-34 and RA-3 are done.
