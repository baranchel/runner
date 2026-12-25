# Recap video, vibrations and build 1.6.0

The year recap (RA-69) as one video to watch in the app and save, small vibrations, and then the one build that brings these and the notifications (RA-59) to the phone.

Branch: `feature/video-recap`, from `main` after PR #60 (notifications, merged). Builds on `2026-12-25-year-recap-design.md`.

## Decisions

**Bar, 2026-12-25**
- The recap page opens on **Full video**; **One card** (the page as it is now) is the second option. Changed the same day: it opens as a full-screen story, One card is in its menu (§1).
- The video has a preview in the app: all cards in a row.
- More details on the cards: total time, average time, average distance and so on, but **no average pace**. Very cool animations, in the video and in One card.
- The video, the vibrations and the notifications go into the same build, 1.6.0. It is made only after this PR is merged too: builds per month are limited.

**Proposed by Claude, approved by Bar 2026-12-25:** everything else below.

## 0. The cards (approved by Bar 2026-12-25 on a moving preview, order by Bar)

Replaces §2 and §4 of the year recap spec. The same nine cards in the video and in One card.

| Card | Shows | What moves |
|---|---|---|
| My 2026 (new) | Distance, runs, total time, days with a run, average distance and time, longest run, best month | Tiles fly in from all sides |
| Distance in 2026 | Distance, runs, more than last year | Every day with a run goes round a track, then flies to its day in the calendar |
| New bests | As before | Each time slams in; confetti |
| Longest run | As before | The route lies flat, stands up and is run with a trail |
| My average run (new) | Average distance and time | Every run falls onto its distance; the average lands on them |
| Time on your feet (new) | Total time, as days without a break | A runner fills the track lane by lane; 1 lap = 24 hours (fewer or more by the total) |
| Best month | As before | Solid blocks grow out of the floor, the best one last |
| When I run (new) | Early bird … Night owl, favorite day | A hand sweeps over the day, the hours burst out behind it |
| Favorite type | As before | A race of the types, each in its lane |

- When I run needs 10 runs with a start time and uses this phone's clock.
- Bold changes its ground from card to card: deep red, near black. Light stays white.
- One card draws the same frames, so its confetti is in the frame too.

## 1. The recap as a story (Bar, 2026-12-25, after a clickable preview)

- `app/recap/[year].tsx` opens as a full-screen story on black, without a bar: exactly the video that can be saved. It replaces the switch Full video | One card.
- It opens with runners on a track and the year (1.9 s), then plays every card in order, each with its own motion (`at(t)`) and 1.5 s of rest on the finished card. With all nine cards about 44 s. Fewer cards = a shorter video.
- Bars at the top, one per card, fill as in stories. They are part of the video.
- **Tap** = next card; on the left third = back (this card from its start, or the one before when it only just began). **Hold** = pause. At the end it stops on the last card; a tap plays it again from the start.
- **X** on the card closes it. It and the buttons below are not in the video.
- Below: **Save video**, share (iPhone's menu) and **•••**: Bold / Light, Hide route (when the longest run has one), One card. The story plays on under the open menu, because iOS doesn't say when a menu opens.
- **One card** = the cards to swipe through, with Bold | Light, Copy, Save, More, and Hide route on the Longest run card. A page of its own over the story (`app/recap/[year]/cards.tsx`), because iOS rebuilds a full-screen page whose bar comes or goes. It opens with the story's look and Hide route; X returns to the story, which waited.
- Bold / Light and Hide route apply to the whole video. Changing either starts it again. New data in the background (a sync, a new run) doesn't: it plays on from where it is.
- Between two cards, coloured track lanes sweep over the screen (0.4 s in, 0.4 s out), once from each side.
- The confetti of New bests is in the video as well. No sound.
- Leaving the app pauses it; coming back it plays on. Under the share menu it pauses too, with a play button: the next tap goes on.
- **Reduce Motion:** nothing plays. The cards show finished, and a tap goes to the next one.
- **VoiceOver:** the story says the card on screen (`Card.says`) and "3 of 9"; swiping up or down changes the card.

## 2. Saving and sharing

- The file is made only on **Save** or **More**: 1080 × 1920, 30 frames a second, H.264, like the replay video of Share run. **Copy** is off for a video, as there.
- While it is made: ring, "Making the video", Cancel; the story waits and the buttons are locked. Same look as Share run.
- Made once per look and route choice while the page is open. A change makes a new one.
- Leaving the app while it is made ends it (the page cancels it; iOS stops the encoder in the background anyway): "The video couldn't be made. Try again."
- One card keeps sharing pictures, unchanged.
- The rule of the recap stays: no health data, no runner's name, no place names.

## 3. How it is made

**One source.** `src/recap/film.ts` (pure): cards → the film, with its length and `at(t)` → a `Frame`. The preview and the file both draw it, so they can't differ. The bars and the confetti are lines in the frame, not React views; a piece of confetti fades through its colour (`#RRGGBBAA`). The part of `RecapCard` that draws a frame is shared with the video.

**Swift draws only what it is told.** `RunShare.video()` can only film a route replay, so `modules/route-map/ios/RunShare.swift` gets a second, general way:

| Function | Does |
|---|---|
| `filmStart(name, width, height, scale, fps)` | Opens the file |
| `filmAdd(frames)` | Draws some frames and adds them. Each frame = a scene + how many times it is shown |
| `filmEnd()` | Closes the file, returns its URL |

- JS sends a few frames at a time and waits for each `filmAdd()`, so memory stays small and progress is known. Cancel uses the existing `cancelShareVideo()`.
- A resting card is one frame shown many times. The bars don't move while it rests: a card's bar is full when its motion ends.
- The looks stay in JS and can change with `eas update`. After this build only the drawing primitives are fixed: lines, dots, texts, a map.
- `ShareText` gets `opacity` and `scale` (default 1), because arriving texts use both.
- `ShareLine` gets `parts`: how many points each part of the line has. Empty = one line, as today. See below. It also gets `fill`: a closed shape instead of a line (blocks, tiles).
- `ShareScene` gets `over`: lines on top of the texts (the sweep, the bars).
- The writer code (H.264 settings, colours, pixel buffers, waiting, cancelling) is moved out of `video()` and shared, not copied. The route replay must come out as before.
- `src/share/share.ts`: `makeFilm()` and `canFilm` (the native function exists). Without it, as in Expo Go, the story plays, and Save and share are hidden.

**Settled: a line may have several parts.** The finished year card with 122 running days is 487 lines, two colours. Expo turns every line into a Swift record one field at a time, on the JavaScript thread, so sending hundreds per frame would hold up the page (ring, Cancel). Neighbours with the same colour and width are therefore joined before sending, as `RecapCard` already does for the screen: 487 lines become 2. `film.ts` does the joining, for the screen and the file. Points stay one flat list; `parts` says where to lift the pen.

## 4. Vibrations

New package `expo-haptics` (`npx expo install expo-haptics`). One file, `src/utils/haptics.ts`, loads it lazily like `src/notify/native.ts`; without the native part nothing happens.

| When | Feel |
|---|---|
| A run type is confirmed or chosen on the New run card (Confirm, Change, Choose type, Edit blocks) | light |
| The recap changes cards: a swipe in One card, the next card in the story | light |
| A new badge, 1st place or reached target appears full screen, each screen once | success |

- Nowhere new besides these, and never while the app is in the background. The live map keeps its own when the route is grabbed (RA-63).
- iOS follows the user's own System Haptics setting. No switch in the app.

## 5. Checks before the PR

Nobody can compile Swift on this PC, and the build is the first time it runs. So:
- `node src/recap/film.check.ts`: length, order, one frame before and after every change of card, the last frame = the finished last card, bars, everything inside 360 × 640, joined lines draw the same as single ones, fewer cards, no route.
- All self-checks, `npx tsc --noEmit`, the iOS bundle, and the native config (`npx expo config --type introspect`).
- `node plugins/background-start.check.js`.
- An independent review of the Swift alone: `RunShare.swift`, `RouteMapModule.swift`, and once more what `plugins/background-start.js` writes. Every call is compared with the installed headers in `node_modules` or Apple's documentation.
- `npx expo-doctor`, so that its findings are fixed in this PR and not on the day of the build.
- `expo-haptics` must be in `package.json` **and** `package-lock.json`.

## 6. The build (Bar, after this PR is merged)

`app.json` already says 1.6.0; don't raise it again.

1. **Database first.** In the Supabase SQL Editor run `supabase/migrations/2026-12-25-notifications.sql`, then the six files in `supabase/tests`. Without the migration, notification settings are not saved.
2. On `main`, up to date, with nothing uncommitted: `npm install`
3. `npx expo-doctor`: read what it reports before spending a build.
4. `eas build --profile preview --platform ios`
   - Yes when EAS offers to create the Apple push key.
   - The app gets two new rights (push, Health in the background), so EAS may ask for the Apple login to renew the profile. Bar enters it, never Claude.
5. If the build fails: copy the first `error:` lines of the log into the session. Fix, check again, then build again.
   - An error in `AppDelegate.swift` or `SceneDelegate.swift` comes from `plugins/background-start.js`. Taking it out of `app.json` is the way out: runs then load early only while iOS keeps the app in memory.
6. Install it over the old app (same app, data stays). From now on JS changes go out with `eas update --branch preview --environment preview` and reach 1.6.0 only.

## 7. Phone test

In this order; the first three can only be fixed with another build.

1. **App opens** normally, also from a link and after a restart.
2. **Loading in the background:** use other apps for some hours until iOS closes Soleprint (don't swipe it away), finish a run, wait for the message, then open the app. It must show normally, with sharp text and lines and the right layout (the review couldn't rule out a wrong screen scale after such a start). More → Notifications → "Loading times" (bottom) shows when the run came in.
3. **Recap video:** save Bold and Light, look at both in Photos, send one to a chat. Cancel once. Then save a **route replay** in Share run: it must look as before.
4. **Story:** tap right and left, hold, play again at the end, X, every line of the ••• menu, One card and back (the story must be where it was), a year with fewer cards, Reduce Motion.
5. **Notifications:** spec `2026-12-25-notifications-design.md` §8, two accounts.
6. **Vibrations:** the three places above.

## Left out

Sound or music, choosing which cards are in the video, a video of one card, friends' recaps, a switch for vibrations.
