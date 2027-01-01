# Merge runs (RA-66): design

Date: 2027-01-01 · Branch: `feature/merge-runs` (from `feature/comments`) · Status: spec approved (Bar, 2027-01-01)

Mockup: `.superpowers/brainstorm/merge/index.html` (not in Git)

## Goal

Runs that were recorded in several parts become one run, and can be taken apart again.

In the longest history in the database, 23 pairs of runs are less than 15 minutes apart, the next pair more than an hour. Some look like a warm-up, a main run and a cool-down (28 December: 2.00 + 5.05 + 1.51 km).

**Decided (Bar, 2027-01-01):**

- One run, with splits from the start to the end and all numbers worked out together.
- The structure is the runs. A run that has its own structure brings its steps instead of being one segment.
- Split 3 after a first run of 2.4 km = its last 400 m + the first 600 m of the second run.
- A run without structure can be called Work, Warm-up, Recovery or Cool-down.
- All charts are there, for the whole run.
- Best times count across a break only when it is under 1 minute.
- What the user set himself: the table under "The user's own fields".

One Supabase migration, then an `eas update` to 1.7.0. No new build.

## Which runs can be merged

Two or more, next to each other in time, each starting at most 30 minutes after the one before ended. No limit on the number. Otherwise Merge is grey, and a tap says why:

| When | Text |
|---|---|
| Fewer than two ticked | Select two or more runs. |
| A break over 30 minutes | These runs are more than 30 minutes apart. |
| One in between isn't ticked | There's another run between these. Select it too. |
| One is merged already | One of these is already merged. Undo that first, then merge them all. |
| One is a race result | This run is your result for Tel Aviv Marathon. Merging would change your race time. |
| A part isn't in Apple Health on this phone, or Health can't be read | Couldn't read these runs from Apple Health. Nothing was changed. |

The last one can only be known after tapping Merge; it is an alert, and no preview opens.

## Screens

**Runs tab → ••• → Select runs:** the bar at the bottom gets "Merge" next to "Set type".

**Preview**, a page with Cancel and Merge in the bar, title "Merge 3 runs":

- Distance, time, average pace, average heart rate.
- Type and Shoe, both can be changed. Breaks: "0:12, not counted".
- Structure and Splits.
- "Apple Health stays as it is. You can undo this later."

Nothing is saved before Merge. Then the merged run opens, in place of the preview.

**Structure:** each run without structure is one row, "Run 1", "Run 2"… by its place. A tap opens the iPhone's menu: no label, Work, Warm-up, Recovery, Cool-down. Name and colour change in the table, the pace chart and the Segments filter. It works in the preview and later on the merged run (own run only). Steps of a run with structure keep their names and have no menu. The app never guesses a label.

**Merged run:** the normal run screen. Its last card has "Merged from 2 km + 5.05 km + 1.51 km" (user's unit) and under it "Undo merge". Friends and the coach see a normal run without these two rows. If the run is a race result, the question also says that the race time changes.

**Undo:** "Undo merge? The 3 runs come back as they were. Type, shoe, effort and notes you changed on the merged run are lost." Then the Runs list.

## Numbers

Worked out again from Apple Health, not from the rounded saved values.

| | |
|---|---|
| Distance, moving time, climb, calories | Sum of the parts. Empty only when no part has it |
| Pace | Total time ÷ total distance |
| Heart rate | Average weighted by time; lowest and highest of all parts |
| Cadence, stride | Over the whole run |
| Splits, km and miles | One list. Each part's distance-over-time line goes through its own Apple km marks; the lines are joined and read at every km and mile |
| Fastest 5K … 50K | From the same joined line. A stretch may cross a break only when the break is under 1 minute (an accidental stop); with a longer one it must lie inside one part. A distance reached only across a longer break has no best time, and the app must not work one out from the splits or the total instead |
| Zones, heart rate chart | All parts, on active time |
| Date, start, weather, indoor | The first part's. Weather: the first part that has it. Indoor only when every part is |
| Map | All routes in order, km markers counting on, the break marked like a pause |

A break is a pause: in no time, pace or chart. Steps and heart rate during it don't count.

## The user's own fields

| | In the merged run |
|---|---|
| Type, shoe | From the longest part, changeable in the preview |
| Workout (sub-type) | Empty, so the app detects it from the new structure |
| Effort | Kept when only one value was set or all are equal, else empty |
| Notes | All, in order, each on its own paragraph |
| Distance, time, heart rate, climb corrected by hand | The corrected values go into the totals, stored as edits of the merged run. As today, splits and charts keep the recorded data |
| Name | The longest part's, if the user changed it; else "Run: 8.6km" |
| Photo, kudos, comments | The first run's. Those on the other parts are hidden and come back with Undo |

The merged run still asks for a type only when it has none and a part was waiting for one.

## Data

**The first run becomes the merged run.** Its id stays, so links, kudos and comments keep working. Two new columns on `runs`, in the cloud and in SQLite:

- `merged_into` (run id): set on the other parts. Such a run is hidden everywhere, never deleted.
- `merge` (JSON): on the merged run only: the parts in order (Health id and distance), and the first run's own values from before.

A segment made from a whole run carries its number, so its label can be changed later.

**Undo** writes the values from before back, clears both columns, and reads the parts once more from Health at the next import, in case the Watch had sent more since. The photo isn't put back: a changed photo's old file is gone.

**Considered and not chosen:** a new row for the merged run (kudos, comments, photo and race links would have to move, and back), and merging only on screen (every statistic, friend and coach function would need to know about it).

### On the phone

- `src/merge/merge.ts`, pure: which runs fit, joining the parts, the user's fields, the label of a part. Self-check `node src/merge/merge.check.ts`.
- `loadRuns()` leaves hidden parts out, so every statistic, target, badge and list is right without changes.
- A merge or an undo is one local transaction, and one update for the cloud: the merged run's row. The database hides or shows the parts itself, so a refused or interrupted upload can't lose a run or count it twice. (Changed after the review, 2027-01-01.)
- Two phones: the second merge that touches the same run is refused, and that phone takes the runs as they are in the cloud.
- **Import:** hidden parts still count as saved, so they and copies of them from other apps are never imported again.
- **Second read and one-time backfills:** they read one workout per run and would overwrite the merged numbers. The second read joins all parts; backfills skip merged runs, which are complete already.
- **Routes:** readers take the list of Health ids instead of one. A merge or undo, also one that arrives by sync, drops the saved route and its picture, and they are made again.
- A waiting reminder to classify or rate a part goes to the merged run.

### In Supabase

- Migration `2027-01-01-merge-runs.sql`: the two columns, and the rules below. Same change in `schema.sql`.
- `private.friend_runs`, `private.trainee_runs()` and the own-run part of `private.sees_run()` leave hidden parts out. The bell and the daily review don't count them.
- When a run is merged or undone, its copy in `routes` is deleted, so the phone sends the new one.
- Merging sends no message to friends or the coach.

## Known limits

- A second phone with an older app version shows the parts and the merged run until it is updated.
- The phone that merges needs the parts in its own Apple Health. Afterwards every phone shows the result.
- A run from an app that saved no distance samples leaves the merged run without splits. Nothing is made up.

## Not now

- The app suggesting a merge by itself.
- Splitting one run into two.
- Moving a photo from a later part to the merged run.

## Checks

- `merge.check.ts`: the 2.4 km example (split 3 = 400 m + 600 m, without the break), mile splits, sums equal the parts, best times across a break of 59 s and of 60 s, a workout in the middle keeps its steps, each rule of "Which runs", the user's fields, edited values, labels, undo gives back the same rows.
- `sync.check.ts` and `import.check.ts`: new columns; hidden parts aren't imported again.
- SQL: `friends.sql`, `coach.sql`, `comments.sql`, `routes.sql`, `notifications.sql` get a hidden run each; the new `merge.sql` has one update, two phones and undo; then all nine files.
- Real data: the three runs of 28 December against Apple Fitness: 8.56 km and 58:08, and each part's km times.
- **On the phone:** merge, look at every chart and the map, change a label, undo; a run with a Watch workout; a friend's and the coach's view; aeroplane mode; miles; VoiceOver.
