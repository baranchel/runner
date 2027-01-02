# Compare with a friend (RA-53)

Design approved by Bar on 2027-01-02 from a clickable mockup. Branch `feature/friend-compare`. JS only: no migration, no new build (1.7.0).

## 1. What it does
- I compare one of my runs with a run of a friend or a trainee.
- **Run A is always mine.** Only Run B can be someone else's, so two other people are never compared with each other.
- Only what they share is compared. The server already decides that (`friend_run()`, `trainee_data()`); nothing changes there.
- Comparing two of my own runs stays as it is today.

**Not in this task:** two runs of one trainee, two other people, and adding a friend to a run (next task).

## 2. Where it starts
| From | What happens |
|---|---|
| A friend's run | "Compare" at the top right → "Pick your run" → result |
| A trainee's run | The same |
| My own run → ••• → Compare | Today's sheet "Compare with…" gets the switch **My runs / People** |
| The result | A tap on Run A: my runs. A tap on Run B: the switch My runs / People |

Selecting two runs in the Runs tab is unchanged; Run B can then be changed in the result.

## 3. Choosing
- **Pick your run:** first "Closest to 10.10 km", my three runs nearest in distance (the newer one first when equal), then the normal list by month with its type filter.
- **People:** sections Friends and Trainees, each only when it has someone. Someone who is both is only under Trainees, as in the People tab.
- **A friend's runs:** newest first, loaded 30 at a time. A row has the map, type and date when shared, distance, time and pace. No "Closest" section, because not all runs are loaded.
- **A trainee's runs:** the normal list by month, with their types and colours, and "Closest" on top. No type filter.
- No friends and no trainees: no switch.
- Loading: bones. Offline: "Couldn't load Dana's runs. Check your connection and try again." with a tap to retry. No runs: "No runs from Dana to show yet."

## 4. The result with someone else
- **Names:** "You" and the first name, with their circles, in the slots, the chart legend and the table head. The date stays in the slot.
- **Pace chart:** as today. Without their splits a sentence takes its place: "Dana doesn't share splits, so there is no pace by kilometer." (by mile for miles), "Dana's run has no splits." when they are shared but missing, or "Your run has no splits."
- **Table:** distance, time, average pace, average and max heart rate, elevation, cadence, primary zone. Calories and weather are left out, for trainees too.
- **A missing value is "—".** Below the table one line names what a friend doesn't share, for example "Dana doesn't share heart rate or cadence." Shared but not recorded is "—" without that line.
- **Primary zone:** each person's own zones.
- **Highlight better results:** only distance, time and pace. Off by default, as today.
- **Last line:** "You were 12 sec/km faster than Dana", "… slower than Dana" or "Same average pace".
- A tap on a name in the table head opens that run.
- Not available any more: "This run isn't available any more." Offline: a message with a tap to retry.

## 5. How it is built
- **Route:** `/compare/result` gets `owner` and `from` (`friend` or `trainee`) next to `a` and `b`. Without them it is two own runs.
- **One side of the comparison** (`src/utils/compare.ts`, pure): `{ run, zones, person?, hidden? }`; `zones` = seconds in each zone, by the runner's own zones.
  - Own run: my zone starts. Trainee: theirs, from `useCoachStore`.
  - Friend: `asRun()`, with the `zones` the server sent, because their heart-rate histogram is never sent. `hidden` = what isn't shared: the fields are missing from the answer (`undefined`; `null` = shared without data).
- **`COMPARE_METRICS`** read a side in place of a run, and say whether a row is shown and highlighted between two people.
- **Loading the other run:** friend = `friendRun()`; trainee = `useCoachStore.trainees`, loaded first when missing. In memory only, never the run store, so it can't reach my totals, badges or targets.
- **Shared picker:** one sheet, `PickSheet` (the switch, people, their runs), used by the result and by the sheet of my own run. `RunPickerList` gets the "Closest" section and reads the runs through `useRunSource()`, so it also shows a trainee's.
- **`useRunsOf()`** moves out of `app/person/[id].tsx` into `src/friends/`, so the person page and the picker load a friend's runs the same way.

## 6. Checks
- `node src/utils/compare.check.ts`: the rows with and without a person; what is highlighted; `hidden` for missing and for empty fields; primary zone from the histogram and from the sent zones; the three nearest runs; the last line in km and miles.
- tsc, all self-checks, the iOS bundle. No SQL changes, so no SQL tests.

## 7. Test on the phone
1. Friend's run → Compare → one of my runs; the same from a trainee's run.
2. My run → ••• → Compare → People → friend, and trainee.
3. In the result: change Run A, change Run B to another person, back to my own run.
4. A friend who shares nothing extra, one who shares everything, and one without splits.
5. Two runs on the same day; the highlight switch; miles.
6. A friend with more than 30 runs: scroll down.
7. Aeroplane mode at each step; a friend who removes me meanwhile.
8. Two own runs: everything as before.
9. Large text, VoiceOver.

## 8. Docs at the end
`FRONTEND_SPEC.md` → Compare and A friend's / trainee's run ("no Compare" goes away), `architecture.md` → Friends, `CLAUDE.md`, `docs/HANDOFF.md`. Jira RA-53: new text only after Bar's OK (today it says "anyone who shares with me"; trainees and the highlight rule are new).
