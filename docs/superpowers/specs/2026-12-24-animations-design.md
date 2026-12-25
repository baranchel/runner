# Four animations: new badge, podium, profile header, share cards

Ideas from Bar's X bookmarks, tried as moving mockups in the session (2026-12-24). JS only, sent with `eas update` to build 1.5.0: no new package, no migration, nothing stored.

## Decisions

**Bar, 2026-12-24:** all four; the run's details go inside the podium steps.

**Proposed by Claude, to confirm with this spec:**
- Confetti only for a new 1st place. A new badge or a reached target gets the spring alone.
- The podium plays once each time the badge page opens.
- More gets the same big centred picture as the person pages, and a "Personal info" row.
- No vibration: it needs a package and a new build. Add it with the next native build.

**New motion rule** (replaces §7 "One moment" of `2026-12-18-design-refresh-design.md`): only two things animate on their own, a new run on Home and an achievement the runner earned. Everything else moves only as an answer to a touch.

**Reduce Motion on:** the final state shows straight away. No confetti, no tilt.

## 1. New badge (`app/achievements/new.tsx`)

| Time | What happens |
|---|---|
| 0 s | Badge or medal springs in from small, slightly turned, and overshoots a little |
| 0.3 s | New 1st place only: 22 small pieces fly out and fade, 1.1 s, in Tartan shades and gold |
| 0.45 s | Title, then the lines under it, each 0.1 s after the one before |

- The times count from when iOS has slid the page in (0.35 s); the same goes for the podium.
- "New 1st place" = `NewsItem.kind === 'best'`. The summary ("You earned 4 achievements") springs its three badges in one after another and has no confetti.
- Both buttons are there and work from the first moment. Nobody waits for an animation.
- Continue to the next screen plays it again for that one.
- Confetti is hidden from VoiceOver and doesn't take touches.

## 2. Podium (`app/achievements/[key].tsx`)

Each step holds its place, value, run name and date, instead of the text standing under it.

| Place | Step height now | New |
|---|---|---|
| 1 | 120 | 172 |
| 2 | 84 | 140 |
| 3 | 60 | 116 |

- The name takes one line and is cut with "…"; the full name is on the run. A streak or month has no name, so its period may use both lines ("Sep 28, 2026 – Nov 1, 2026").
- Tapping anywhere on the column opens the run, or the runs of the period, as today.
- An empty place keeps its step, faded, with its number and "—".
- Large text: step heights grow with the text size, up to 1.3×, and the text stops growing there too.
- Order: bronze rises at 0 s, silver at 0.2 s, gold at 0.45 s (0.55 s each, small overshoot). A step's badge pops on top 0.3 s after it starts, its text fades in at 0.4 s. All done after about 1.3 s.
- Coming back from the run doesn't play it again.

## 3. Profile header (More, `app/person/[id].tsx`, `app/trainee/[tid].tsx`)

- While scrolling up, the initials circle shrinks towards the top and fades. It follows the finger both ways.
- Once the big name has gone under the bar, the bar shows the name as its title (the system's own title).
- **Different from the mockup:** the name doesn't travel into the bar; one fades out, the other appears. The bar is Apple's, and nothing of ours can be drawn above it. For the same reason the circle goes under the bar, not into the Dynamic Island.
- Person and trainee pages already have the big circle (`PersonTop`): only the movement is new.
- **More:** the profile card and the large title "More" go. In their place `PersonTop` with name and @username, then a first group with the row "Personal info". Tapping the picture opens Personal info too. No name yet: "Your profile" and "?". The bar has no title until the name is gone; the tab still says More.

## 4. Share cards (`app/run/[id]/share.tsx`)

- Map · Sticker · Numbers · Video become cards side by side. The chosen one is in the middle; the next one shows at the edge, turned 8° and slightly smaller.
- Swipe or tap the switch on top; the two always agree. One swipe moves one card.
- The see-through pictures (Sticker, Numbers) keep their grey background on the card.
- First the picture of the chosen card is made, then its neighbours'. One map and one other picture at a time: a slow map doesn't hold up Sticker and Numbers. A card that is not ready shows the spinner. Video uses the Map picture, as today.
- A card that can't be made shows its reason on the card ("This run has no route."), and can still be swiped to.
- While a video is being made, swiping and the switch are off, as the switch is today.
- Copy, Save and More act on the middle card, and are off while the cards are moving.
- VoiceOver reads only the middle card; the switch changes it.
- Reduce Motion: cards stay straight and the same size; swiping still works.

## Code

- `src/components/Pop.tsx`: Reanimated `entering` animations (`popIn`, `lineIn`, `riseIn`, `textIn`) and `Confetti`. Used by 1 and 2. Reduce Motion skips them by itself.
- `src/components/Person.tsx`: `PersonTop` takes an optional scroll position and shrinks with it. A small hook next to it gives the scroll handler and sets the bar title. The lists start at minus the bar's height (`useHeaderHeight()`, as on the run screen).
- `app/run/[id]/share.tsx`: one horizontal scroll view with snapping; the picture effect also makes the neighbours.
- Pure and checked: `src/utils/motion.ts` with the podium times and heights, the tilt of a card by its distance from the middle, and which picture to make next. Check: `node src/utils/motion.check.ts`.
- Docs: motion rule in `FRONTEND_SPEC.md`, `architecture.md` and `CLAUDE.md`; §7 of the design refresh spec points here.

## Left out

- Animated tab icons: the tab bar is Apple's and stays (Bar, 2026-12-18).
- The calendar from the bookmarks: the heatmap does this.

## Check

`npx tsc --noEmit`, all self-checks and the iOS bundle.

**On Bar's phone:**
1. New badge, new best (confetti), reached target, "You earned N achievements"; tap Continue at once.
2. Podium with three, two and one place; a week streak (long period); a long run name; tap each step, come back.
3. More, a friend, a coach, a trainee: scroll slowly, fast, pull down past the top; a long name; a person with few runs, where the page barely scrolls.
4. Share: swipe both ways, the switch, a run without a route, a video with Cancel, Save right after a swipe.
5. All of it once with Reduce Motion on and once with large text.
