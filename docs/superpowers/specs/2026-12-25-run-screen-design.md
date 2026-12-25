# Run screen: effort, notes, treadmill (RA-79, RA-80, RA-77)

Branch `feature/run-screen`. Layout chosen by Bar on 2026-12-25 (option A: one small card, editing in a sheet).

## Goal

The runner can say how hard a run felt and write a note about it, their coach can read both, and an indoor run is recognisable as one. The run screen gets one new card, not more.

## Not in this version

- Reading the Apple Watch's own effort rating: it needs a new Health permission, and new runs aren't imported until that prompt is answered. Matching a rating to its run is also untested.
- A photo on a run (RA-70), route drawing (RA-78), quick comments (RA-75), comparing with a friend's run (RA-53), merging runs (RA-66).
- Effort in Compare, Filters, Search or Insights.

## 1. The "How it felt" card

Placed on the run screen between the distance card and the stat grid.

| Situation | What shows |
|---|---|
| Own run, nothing filled in | One row: + icon, "How did it feel?", "Add effort and notes", chevron |
| Own run, effort and / or notes | Title "How it felt" with an Edit link; the effort chip (number on its colour) with name and description; a line; the note in full. A missing part is left out, with its line |
| Trainee's run, something filled in | The same card without Edit |
| Trainee's run, nothing filled in | No card |

Tapping the card or Edit opens the sheet.

## 2. The sheet

Route `/run/[id]/feel`, a full-screen page with Cancel and Save in the native bar, titled "How it felt". Not a real sheet: iOS moves a sheet with a finger that slides down, which would interrupt choosing the effort.

**How hard was it?**
- Ten steps, narrow at the bottom and wide at the top. Slide or tap. Steps up to the chosen one take that step's colour. Beside them: the number, its name and its description.
- Nothing is chosen at first: the steps are grey and the text says "Slide or tap a step".
- Clear shows once a step is chosen.
- While a finger is on the steps the page doesn't scroll. It can't be swiped away; Cancel and Save are the ways out.
- Cancel with unsaved changes asks "Discard changes?".
- Changing the step pops the number and moves the colours. With Reduce Motion only the colour and number change.
- VoiceOver: one adjustable control, "Effort, 6 of 10, Fairly hard"; swipe up and down changes it.

| | Name | Description | Colour |
|---|---|---|---|
| 1 | Very easy | Like a walk | `#7CCB8B` |
| 2 | Easy | I could go on all day | `#63BF76` |
| 3 | Easy | Full sentences, no trouble | `#8CC63F` |
| 4 | Moderate | Breathing a bit deeper | `#D9CB2E` |
| 5 | Moderate | Short sentences only | `#F5B921` |
| 6 | Fairly hard | Working, but in control | `#F79A1F` |
| 7 | Hard | A few words at a time | `#F47B20` |
| 8 | Very hard | Hard to keep going | `#EE5A24` |
| 9 | Extremely hard | Almost everything I had | `#DD3A22` |
| 10 | All out | Nothing left | `#B71C2E` |

The colours live in `tokens.ts`. The number on the chip is ink on 1–8 and white on 9–10, at 20 pt semibold; `tokens.check.ts` checks at least 3:1 (large text).

**Notes**
- A text field for several lines, up to 1,000 characters. Spaces at the ends are removed; an empty note is stored as none.
- While the user has a coach: "Your coach can see your effort and notes." The list of coaches is only in memory, so offline after a fresh start the line may be missing.

Save writes only what changed, works offline and syncs like every other edit.

## 3. Home

After a type is confirmed on the New run card (including the sub-type step, if there is one), the card asks "How hard was it?" for that run, with **Rate** (opens the sheet) and **Skip**. Either answer ends the step and the next waiting run shows. The step isn't stored: it stays until it is answered or the app restarts, and the run screen still offers it. "Set all" doesn't ask.

The existing 0.8 s guard against double taps also covers this step.

## 4. Treadmill

- Apple Health marks indoor workouts (`HKIndoorWorkout`). The import saves it.
- What takes the map's place: a route → the map; no route and indoor → the treadmill; neither → as today (runner symbol on cards, nothing on the run screen).
- **Run screen:** a card with the treadmill symbol and "Treadmill", lower than the map card and not tappable. **Run cards:** the symbol with "Treadmill" under it in the 84 pt box. VoiceOver says "Treadmill".
- **Symbol:** Apple's `figure.run.treadmill`. It needs iOS 18; on older versions the runner symbol shows with the word.
- **Known limit:** the Watch marks every "Indoor Run" the same way, so an indoor track also says "Treadmill".
- **Earlier runs:** updated once from Apple Health. Only the workout itself is read, not its samples, and only indoor runs are written, so most runs cause no sync traffic.

## 5. Who sees what

| | Coach | Friend |
|---|---|---|
| Effort | Always | Only with the new switch "Effort", off by default, also for existing friends |
| Notes | Always (already sent today, now shown) | Only with the existing Notes switch |
| Treadmill | When maps are on for that coach | Only with the existing Map switch, because it takes the map's place |

- The friend's run page shows effort as chip, name and description, above Notes.
- `COACH_SEES` also names how hard a run felt.
- Effort isn't an Apple Health value: the user types it in. The rule that Health data is never shared stays as it is.

## 6. Data

New columns on `runs`, in the cloud and on the phone:

| Column | Type | Meaning |
|---|---|---|
| `rpe` | smallint, 1–10 or null | How hard it felt. Not called `effort`: the steps already use that word for Fast / Steady / Easy |
| `indoor` | boolean or null | From Apple Health; null = unknown, treated as outdoor |

`notes` exists already.

- **Phone:** SQLite adds both columns if missing, then pulls the runs again: an older app version may have pulled a run and dropped the new values.
- **Ownership:** `rpe` and `notes` belong to the user, so a Health import or backfill never writes them (tripwire in `sync.check.ts`). `indoor` belongs to Health.
- **Store:** one new action, `setFeel(id, { rpe?, notes? })`, through `writeChange`. It refuses an `rpe` outside 1–10.
- **Cloud:** `supabase/migrations/2026-12-25-run-screen.sql` adds the columns, allows the share name `effort`, and updates `private.shared_run()`, `public.friend_feed()` (treadmill in the feed), `private.coached_run()` and `public.trainee_data()` (no treadmill flag while maps are off). `schema.sql` gets the same.
- **Order:** the migration runs before the new code opens. A change pushed to a missing column is marked failed for good.

## 7. Code

| File | Job |
|---|---|
| `src/run/feel.ts` + `feel.check.ts` | Pure: the ten steps, position → step, note clean-up, what changed |
| `src/components/EffortSteps.tsx` | The control in the sheet |
| `src/components/FeelCard.tsx` | The card, and the effort line the friend page reuses |
| `app/run/[id]/feel.tsx` | The sheet |
| `src/components/Treadmill.tsx` | Symbol and word, for the card and the run screen |

Changed: `app/run/[id].tsx`, `RunCard`, `FriendRunCard`, the friend run page, Home, `mapWorkout.ts`, `importRuns.ts`, `merge.ts`, `queries.ts`, `schema.ts`, `useRunStore.ts`, `friends.ts`.

Also fixed on the way: Edit run says "Time must be min:sec or h:min:sec", like the sub-type editor.

JS only. No new package and no new build.

## 8. Testing

- Self-checks: `feel`, `sync` (new columns, import never touches `rpe` / `notes`), `import` (indoor), `friends`, `coach`, `tokens`.
- SQL: `friends.sql`, `people-links.sql`, `coach.sql`, `coach-targets.sql` and `routes.sql`. New cases: a friend without the Effort switch gets no effort; without Map no treadmill; the coach gets effort and notes.
- `npx tsc --noEmit` and the iOS bundle.
- On the phone: rate, change and clear; write a note offline and sync it; find the note in Search; Reduce Motion; VoiceOver; Rate and Skip on Home; an old treadmill run; the trainee's and the friend's view.

## 9. Before the App Store release (RA-33)

Friends can already be given Notes, but until now nobody could write one. With this, users can show each other free text, so check whether Apple's report and block rules apply. The privacy policy has to mention effort and notes.
