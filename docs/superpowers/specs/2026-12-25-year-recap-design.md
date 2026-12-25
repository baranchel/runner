# Year Recap (RA-69)

Five moving cards about a year of running, to swipe through and share as pictures. JS only, sent with `eas update` to build 1.5.0: no new package, no migration, no new build.

## Decisions

**Bar, 2026-12-25:** Year Recap goes first because it needs no build. Both looks, the user picks. More contrast than in the first mockup. Animated.

**Proposed by Claude, to confirm with this spec:** everything below, tried as a moving mockup in the session.

## 1. Where and when

- **Home:** a card "Your 2026" with one line ("116 runs, 777.5 km. Look back on your year."), the button "See your year" and a close button. From Dec 26 to Jan 14, below New run and shoe alerts. Closing it hides it for that year on this phone (`setMeta('recap_closed:2026')`); a logout brings it back.
- **Runs → Progress:** a last section "Your years", a row per year, newest first. The current year is there all year, from 5 runs on (Bar, 2026-12-25).
- A year needs at least 5 runs. Only runs the app shows count (`loadRuns()`: start date and edits applied).
- Until Dec 31 the title says "My 2026 so far"; the numbers follow new runs.

## 2. The cards

| Card | Shows | Left out when |
|---|---|---|
| **My 2026** | Distance, runs, whole hours, a dot per day (large = a run), "430.5 km more than in 2025" | Never. The last line only when this year has more and last year has at least 5 runs |
| **Best month** | Month name, its distance, a bar per month | Runs in fewer than 2 months |
| **Longest run** | Distance, time, date, the route | Never. Without a route: only the numbers |
| **Favorite type** | The type with the most runs, "15 of 39 runs with a type", a bar per type (7 at most) | Fewer than 10 runs with a type |
| **New bests** | 5K … 50K: new time and "50 s faster" or "first time", 4 at most, short to long; with more the longest 4, and the headline counts all | None, or no runs before this year |

- Ties: more distance wins, then the earlier one.
- Best times come from `timeForKm()`, as for the badges, compared with every earlier run the app shows.
- Distances follow the user's unit. 5K, 10K stay as names.
- Never on a card: heart rate, calories, weight or any other Health value, the runner's name, place names.

## 3. Looks

A switch Bold | Light above the cards, Bold first. The choice is remembered while the page is open.

| | Bold | on it | Light | on it |
|---|---|---|---|---|
| Background | `runningDeep` `#8F2412` | | white | |
| Text | white | 8.7:1 | ink | 17:1 |
| Second text | `runningPale` `#F6C4B6` | 5.6:1 | `inkSecondary` | 5.1:1 |
| Highlight | yellow `#FFD25E` (new) | 6.0:1 | `runningStrong` | 5.3:1 |
| Other bars | `runningSoft` `#F08A70` | 3.5:1 | `runningSoft` | 2.5:1 |
| Days without a run | `#D9735B` (new) | 2.7:1 | `inkQuaternary` | 2.2:1 |

- Text and highlights are held to 4.5:1 in `tokens.check.ts`. Quiet shapes are lighter on purpose; the number or the size says the same thing, so no information depends on their colour.
- Favorite type: Bold uses the highlight for the first bar; Light uses the run types' own colours.

## 4. Motion

A card plays the first time it comes to the middle, and again on a tap; coming back to it shows it finished. Swiping on never waits for it.

| Card | What moves | Length |
|---|---|---|
| My 2026 | The year fills day by day; distance, runs and hours count up with it; the comparison comes last | 2.4 s |
| Best month | Bars grow one after the other; the best one shoots up last and the month springs in | 1.7 s |
| Longest run | A dot runs the route and draws it; distance and time count along | 2.6 s |
| Favorite type | All bars start together and stop at their own number; the winner springs in | 1.9 s |
| New bests | Each new time lands and counts down from the old one; confetti at the end | 1.9–3.7 s, by the number of rows |

- The cards tilt at the sides, like the share cards (`tilt()`).
- Motion rule: this is an answer to a touch (opening, swiping), so the rule stays; `FRONTEND_SPEC.md` names the recap as a case.
- **Reduce Motion:** the finished card at once, no tilt, no confetti.

## 5. Sharing

- Copy, Save and More under the cards, as on Share run. They share the middle card, finished, as a 1080 × 1920 picture in the chosen look, with "Soleprint" at the bottom.
- **Hide route:** a switch, only on the Longest run card and off at first. On: card and picture show the numbers alone.
- Pictures only. A video of a recap card isn't possible with 1.5.0: its video part can only draw a route replay.

## 6. Code

| File | Job |
|---|---|
| `src/recap/recap.ts` + `recap.check.ts` | Pure: runs → the year's facts, which cards exist, which years, whether Home shows it |
| `src/recap/cards.ts` | Pure: facts + look + time → `Scene` (`src/share/scene.ts`). The finished scene is the picture; an earlier time is a frame. One source, so screen and picture can't differ |
| `src/components/RecapCard.tsx` | Draws a scene with react-native-svg and plays it |
| `src/components/CardDeck.tsx` | The swipe deck, moved out of `app/run/[id]/share.tsx`; both pages use it |
| `app/recap/[year].tsx` | The page, full screen like Share run |

Changed: `app/_layout.tsx`, Home, `ProgressView`, `share.tsx` (uses `CardDeck`; its behaviour stays), `tokens.ts`.

- `RunShare.swift` centres every text, so the type names stand centred in a column, not right-aligned as in the mockup. The bars have round ends.
- The page redraws a card up to 60 times a second while it plays. If the 365 dots stutter on a phone, the day dots are drawn once and only the filled part changes.
- Before 1.5.0 or in Expo Go (`canShare` false): the cards show, the share buttons don't.

## 7. Check

- `node src/recap/recap.check.ts`: totals, ties, a leap year, a year with one run a month, no earlier year, first bests, few typed runs, miles, the Home dates Dec 25 / 26 and Jan 14 / 15, and that every card's finished scene stays inside 360 × 640.
- `npx tsc --noEmit`, all self-checks, the iOS bundle.

**On Bar's phone:**
1. Home card → page; close the card, restart: it stays closed.
2. Each card plays, replays on a tap; swipe on while one plays.
3. Bold and Light; share one of each to a chat, and Save.
4. Longest run with and without its route.
5. 2025 and an earlier year from Progress.
6. Share run still swipes as before.
7. Reduce Motion once.

## Left out

Friends' recaps, a recap in the feed, a video, notifications (RA-59 lists "Year recap").
