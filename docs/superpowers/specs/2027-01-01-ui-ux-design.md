# Loading and small animations: RA-87, RA-74, RA-78

Branch `feature/ui-ux`. JS only, sent with `eas update` to build 1.7.0: no new package, no migration, nothing stored.

## Decisions

**Bar, 2027-01-01** (moving mockups shown in the session):
- Known progress: the runner runs **on the track**, the count is in the middle (option A).
- Skeletons have a **light sweep** (option B, not the pulse).
- The route draws itself **once per run** while the app is running.
- Target medal drops in and swings, as shown.

**Bar, 2026-12-24:** unknown progress = the view from behind.

**Proposed by Claude, agreed by Bar (2027-01-01; 2 after seeing both endings side by side):**
1. The endless track looks like the preview approved on 2026-12-24 (`ra-74-mockups/endless-unknown-progress.html`, A: Tartan track, white lanes, dark runner), not like the quick redraw of 2027-01-01.
2. When the import is done, the lap closes and a check shows for 0.6 s before the next page. It is the only place where an animation makes anyone wait.
3. After login the app waits up to 15 s for the first sync instead of 5 s (§2, "After login").
4. The Trainees list gets a skeleton too. It shows nothing at all while it loads today.
5. No vibration for kudos: the rule allows it only in the places it lists.

## 1. Skeletons (RA-87)

**New:** `src/components/Skeleton.tsx`
- `Bone`: a grey shape (`palette.fill`). Either a text line that takes a `font` style, so it is as high as the real text and grows with larger text, or a box with a height and radius.
- `Skeleton`: wraps the bones of a page. Shows nothing for the first 0.3 s, then the shapes with one soft band of white light that crosses the whole page from left to right every 1.5 s. It is one moving layer over the page (a gradient from `react-native-svg`, moved on the drawing thread), so all shapes shine together; on the white cards it can't be seen. VoiceOver reads the whole as "Loading". Reduce Motion: no light, the shapes stand still.

| Page | While | Skeleton |
|---|---|---|
| Health | `loadedAt === 0` | Two groups: title, 2 × 2 cards |
| Insights | `loadedAt === 0` | Nothing calculated yet: one large card and three cards. Running insights already there: two cards below them |
| Insight detail | no data yet | The chart card |
| Friends feed | `feed == null` | Day title, two run cards (name, map, numbers) |
| Friends list | `home == null` | Group with four people |
| Trainees list | `home == null` | Three trainee cards |
| Person page | `runs == null` | Day title, two run cards without a name |
| Trainee page | no source | The three summary cards, "Runs", three run rows |
| A trainee's runs | no set | Month header, six run rows |
| Friend's run | `loading` | Header block in the size of `RunHeader`, name row, four stat cards |
| A trainee's run from a message (`TraineeRuns`) | `loading` | Header block, four stat cards |
| Add friends to a race (the "friends' calendar" of the ticket) | no friends yet | Group with four people |
| Maps of your runs | lists not there | Two lines of text, group with three people |

- Each skeleton uses the styles of the real card and lives in the same file as that card, so a later change to the card is seen next to it.
- **What can still move:** a card whose content differs (a friend's run without a map, a long insight) has another height than its skeleton. The usual case fits, and the top of the page never moves.
- **Errors stay as they are.** Every call to the server already gives up after 10 s, so the page then says what went wrong and pulling down tries again. Data that is already in memory shows at once, as today.
- **Apple's spinner stays** for pull to refresh, the login links, saving a photo and making a share picture: short actions, not pages.

## 2. Runner (RA-74)

**New files**
- `src/utils/runner.ts`, pure: the limbs for a step phase (side view and from behind), where the runner stands on the lap and which way it faces, the bars of the endless track. Check: `node src/utils/runner.check.ts`.
- `src/components/RunnerLap.tsx`: known progress. Full size 300 × 150 with the count inside, small 96 × 46.
- `src/components/RunnerEndless.tsx`: unknown progress, 240 × 150.

**How it looks**
- The figure is drawn in code: dark limbs with a white edge, so it stays clear on the Tartan lap. Always upright; on the lower straight it faces left.
- The lap is the oval of the target on Home (`stadium()`, the same hatching).
- The runner keeps running between two counts. The lap glides to each new value in 0.4 s and never goes back.

**It has to run smoothly while the app works.** Importing keeps the JavaScript side of the app busy, and an animation driven from there would stutter. So the movement runs on the phone's drawing thread (Reanimated worklets, as the podium does); JavaScript only sends the new count.

**Where**

| Place | What shows |
|---|---|
| Connect Apple Health, after Apple's question is answered | The page changes to the loader. First the endless runner ("Getting your runs"), because the app syncs before it knows the number. Then the lap: "120 of 312 runs", "Importing your runs" |
| After login | Endless runner, "Getting your runs", in place of today's empty page |
| Making a video (`Making.tsx`, run and recap) | The small lap in place of the ring, with the percentage. Cancel stays |

- It appears after 0.5 s, so quick loads don't flash.
- **Import:** `importRuns.ts` reports the total as soon as it knows it and then every 5 runs (now 20). No new runs: no lap, the app goes on.
- **After login:** the app waits for the first sync when the phone has no complete profile. Today it gives up after 5 s and then asks for personal details, even when they only hadn't arrived yet. Now that something shows, it waits up to 15 s; after that it goes on as today. New users don't notice, their sync is short.
- **When it fails:** the runner leaves. A video shows its usual message. The import and the sync have no message of their own today: the app goes on with what it has and tries again at the next opening. That stays.
- **Reduce Motion:** the lap fills without a runner; the endless track is a still picture.
- **VoiceOver:** the lap is a progress bar with its percentage and label; the endless one reads "Getting your runs".

## 3. Small animations (RA-78)

**Kudos** (`Reactions.tsx`: feed, person page, friend's run, trainee's run)
- Giving: the thumb dips, grows to 1.35 with a small turn and settles (0.45 s); seven small sparks in Tartan and gold fly out (0.5 s).
- Only on my tap. Taking back, or a kudos that couldn't be saved, has no movement.

**Route drawing** (`RunHeader` → `RouteMap`, new `draw` prop)
- Once iOS has slid the page in (`PAGE_IN`), the line runs from start to finish in 1.4 s; then the finish dot pops in.
- Once per run until the app is closed. For own runs, a friend's and a trainee's.
- Only when the map is the top of the page. Not with a photo, not in lists, not on the map card further down.
- It doesn't wait for the street picture; a map made for the first time may appear under the line.
- The header's buttons and a tap on the map work from the first moment.

**Target reached** (`app/achievements/new.tsx`, `dropIn()` in `Pop.tsx`)
- `medal.png` falls in from above, swings on its ribbon around the top edge, at most 12° and less each time, and hangs still after about 2 s. The lines follow as today. No confetti.
- The ribbon in the picture is cut off at its top edge. At 12° that cut should hardly show; to check on the phone.

**Reduce Motion:** all three show their final state at once.

## 4. Motion rule (`FRONTEND_SPEC.md`)

"Three things move by themselves" becomes five. New: **loading** (the runner and the light on a skeleton, only while something loads) and **a route, the first time its run is opened**. The medal belongs to "an achievement the runner earned". Kudos is an answer to a touch.

## 5. Checks

- `node src/utils/runner.check.ts`: limbs keep their length, a step repeats, the runner is on the lap and faces the right way at the top, bottom and both ends, 0 % and 100 %.
- `npx tsc --noEmit`, all self-checks, the iOS bundle.
- An independent review before the phone test.

**Phone test (Bar)**
- [ ] Every page in the table of §1 on a slow connection: the shapes match, nothing jumps at the top.
- [ ] The same in aeroplane mode: the message comes, no endless skeleton.
- [ ] Log in on a phone without data (or delete and install again): endless runner, then the lap with the count, then the check.
- [ ] The runner doesn't stutter during the import.
- [ ] Save a run video and a recap video; Cancel.
- [ ] Kudos: give, take back, in the feed and on a run.
- [ ] Open a run with a map twice; a run with a photo; a friend's run.
- [ ] Reach a target: the medal swings, the ribbon looks right.
- [ ] All of it with Reduce Motion (close and open the app after switching it), and the loaders with VoiceOver.
- [ ] A long run on the older phone: the route draws smoothly.

## Not in this work

Charts that draw when the period changes, the consistency map lighting up, the shoe bar filling, circles sliding together (ideas in RA-78 for later). Speed itself is RA-85.
