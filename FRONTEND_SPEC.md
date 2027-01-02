# Soleprint: Frontend Spec

What the app looks like. Values live in `src/utils/tokens.ts`; the reasons are in `docs/superpowers/specs/2026-12-18-design-refresh-design.md`. Behaviour and data are in `architecture.md`. Rewritten 2026-12-18 with the design refresh (RA-4): the old dark theme is in git history.

## Principles

- Apple Health style, light first (dark = RA-7, same roles). Grey page, flat white cards, no borders, no shadows.
- Importance comes from order and size: the most important card is first and has the biggest number. There is no highlight colour for cards.
- One filled button per screen or card. Every other action is Tartan text. A question with two answers has two equal buttons side by side (`Answers` + `Big`, 46 pt): grey left, filled right (Decline | Accept, No thanks | I'm in, Other type | Confirm).
- Real iOS controls everywhere: bars, back / Cancel / Save, switches, search, menus, date pickers. Liquid Glass only on controls that float over content.
- Labels in sentence case. Exception: the small label of an insight ("EFFICIENCY · 7 DAYS"), which comes from the phrase table.
- No fixed widths for layout (RA-56), no fixed heights on text that can grow. Touch areas 44 pt or more. Every icon-only button has an accessibility label.

## Tokens

### Colours (`palette`)

| Role | Value | Use |
|---|---|---|
| `page` / `card` | `#F2F2F7` / `#FFFFFF` | Page, cards |
| `ink` | `#1C1C1E` | Text, numbers |
| `inkSecondary` | `#6E6E73` | Supporting text, labels |
| `inkTertiary` | `#86868B` | Close icons, hints (3:1, not for running text) |
| `inkQuaternary` | `#AEAEB2` | Chevrons, empty check circles |
| `separator` / `separatorStrong` | `#E5E5EA` / `#D1D1D6` | Bar lines / dividers in cards |
| `fill` / `fillSoft` | `#E3E3E8` / `#EFEFF4` | Chips / tracks and inputs inside cards |
| `running` | `#E2401F` | Bars, dots, symbols of running data |
| `runningStrong` | `#C8361A` | Links, active tab, filled button, chosen chip |
| `runningSoft` / `runningPale` / `runningTint` | `#F08A70` / `#F6C4B6` / `#FBE3DC` | Quieter chart marks / other bars / light backgrounds |
| `runningDeep` | `#8F2412` | Darkest heatmap step |
| `danger` / `success` | `#D70015` / `#1F7A36` | Errors and delete / met password rules |
| `gold`, `goldFill`, `goldText` | `#C99A06`, `#FBF0CC`, `#9A7400` | Only earned badges and podiums |

- **Run data** (`runColors`): heart rate line `#d74f49`, elevation `#3bac68`, warning `#dc6600`. The pace chart is blue (constants in `Chart.tsx`); its average line and number are ink.
- **Tables:** number columns and their headers are centred, names and row numbers left-aligned. A step's planned amount is a grey caption line under its name.
- **Units (Bar, 2026-12-18):** a step's planned amount in a table writes the whole word ("800 meters", "3:30 minutes", "45 seconds"); sub-types and filter buttons write m, km, min, sec ("5 × 1 km / 2:30 min"). A sub-type shows one row per block and is never cut; only the small filter chips on All runs keep it on one line. One unit per time: seconds under a minute, else minutes. Everywhere else the short units, never "m" for minutes: "1 h 5 min", "8 sec/km", "min:sec".
- **Coloured numbers in tables** (`runText`): pace and warnings `#AD5000`, heart rate `#C93A34`; distance and time are ink.
- **Zones** (`ZONE_COLORS`, Z1 to Z5): `#e8c200` `#e89a00` `#e06f00` `#dc4a28` `#d21f1f`. Only fills, never text.
- **Run types** (`runTypeColor(hue)`): computed from `RunType.hue`: `oklch(0.66 0.17 hue)`; +360 = light (`0.83 0.16`), +720 = dark (`0.43 0.12`). Start colours: Race 20, Tempo 70, Hills 120, Easy 170, Long 220, Fartlek 270, Interval 320; the user picks others from the 28 in `typePalette`. Only dots, fills and tints; the type name is ink. A number on the colour is ink, white on the dark ones (`runTypeInk`).
- **Health groups** (`groupColors`, label text in the darker `groupLabelColors`): heart pink, fitness green, form Tartan, sleep sky, body purple, activity indigo.
- **Effort** (`effortColors`, 1 to 10): green, yellow, orange, red. Only steps and the chip; the number on it is ink up to 8, white on 9 and 10 (`effortInk`).
- **Sleep stages** (`sleepColors`): awake grey, REM, core and deep in three steps of sky.
- **Badges** (`badgeColors`): one colour per family; gold, silver, bronze for podium places; grey when locked.
- **Shoe colours** (`shoeColors`): the 11 choices in Add shoe; "multi" is a split dot.

Contrast is checked by `node src/utils/tokens.check.ts`: text 4.5:1, marks 3:1.

### Type (`font`, SF Pro, digits of equal width)

| Style | Size / weight | Use |
|---|---|---|
| `hero` | 34 / 700 | First card on Home, distance on the run screen |
| `number` | 28 / 600 | The number of a card |
| `stat` | 20 / 600 | Stat tiles, run screen values |
| `section` | 20 / 600 | Section titles |
| `body` / `bodyStrong` | 17 / 400, 600 | Rows, inputs / names |
| `support` | 15 | Supporting lines, units, table values |
| `caption` | 13 | Labels, dates, hints, table headers |
| `chart` | 11 | Only inside charts |
| `link` | 15 / 600 Tartan | Text actions |

### Shapes (`shape`), buttons, shared parts

- Card: radius 14, padding 16. Page: 16 pt sides, 12 pt between cards. Field: radius 10, white on the page, `fillSoft` in a card.
- `buttons.primary`: Tartan fill, radius 10, white 15 / 600; 50 pt high on sign-in screens. `buttons.link`: text only.
- `src/components/ui.tsx`: `Section` (title + optional link), `Group` (white inset list with title and note), `Row` (44 pt, optional coloured symbol tile, value, chevron), `Chevron`, `Check`.
- `src/components/headers.ts`: the native bar options. `Segmented`: the native switch; it needs a column parent or a `width`.
- Icons: SF Symbols through `src/components/Icon.tsx`. Pictures that stay: app icon (also on sign-in), Apple Health, Google, medal, badges, brand logos.

### Charts and progress

- **Track oval** (`TrackOval`): progress towards a target, clockwise from the top, Tartan; what is left is hatched. Home: 124 pt high with the number inside. Target rows: 48 × 28. It is the only decorative shape in the app.
- **Bars:** rounded top, flat base; the current period solid, past ones at 40 %. Gridlines dotted. Badge progress stays a bar, hatched when 8 pt high.
- **Reading a chart:** touch or drag; a dark label shows the value and what it covers (a date, "Week of Dec 7" or "Dec 2026").
- **Run screen charts** keep their own colours.
- **Heatmap steps** (`heatColors`): grey for no run, then four steps of Tartan; white numbers from step 3. By run type: the type's colour, `inkQuaternary` for a run without a type.
- **Digits:** equal width everywhere numbers change or sit in columns; normal width (`listDigits`) for names listed under each other, such as blocks ("15 min", "5 min").
- **Words (Bar, 2027-01-01, from the "unslop your UI" videos):** headings name the thing, no slogans; no arrow or triangle after the words on a button (a `Chevron` on a row stays); every running time is written 1:16:08, also totals over several runs (`fmtMMSS`); words ("10 h 5 min", `fmtDuration`) only in the year recap, messages and VoiceOver; the main facts of a card stand in columns (`Facts` in `ui.tsx`), not on one line with dots. Buttons say what they do ("Confirm type", not "Confirm"); errors say what failed; a wrong form field gets a red border and the reason under it (`wrongField`, `FieldError`), not a pop-up; no capitals in labels. Buttons have radius 10, cards 14; gaps are 2, 4, 6, 8, 10, 12, 16, 20 or 24. The comment button stays for now although it does nothing yet (Bar).
- **Motion:** five things move by themselves. The countdown to a race: its digits roll every second. A new run while Home is open: its three big numbers roll and the oval fills (0.9 s). An achievement the runner earned: on the full-screen moment the badge springs in and the lines follow, with confetti only for a new 1st place; on the badge page the podium rises once, bronze, silver, gold; the medal of a reached target falls in and swings on its ribbon, at most 12°. Loading: the runner and the light on a skeleton, only while something loads. A route: the first time a run with a map on top is opened (once per run while the app is open), its line draws itself in 1.4 s. Everything else moves only as an answer to a touch (a race card that lands, a race just added); the year recap counts as one: the story plays when it opens, a card the first time it is in the middle and again on a tap. Giving kudos is a touch too: the thumb pops with seven small sparks, taking them back is still. Reduce Motion shows the final state.
- **Loading a page** (RA-87): grey shapes (`palette.fill`) in the layout of the real cards, after 0.3 s, with one soft band of white light crossing the page every 1.5 s. VoiceOver says "Loading". Reduce Motion: no light. Apple's spinner stays for pull to refresh and short actions (saving a photo, a share picture, login links).
- **Loading runs** (RA-74): known progress = the runner does one lap of the track, the count inside ("120 of 312 runs"); an import ends with a green check for 0.6 s. Small inside a card for a video. Unknown = the runner from behind on a track that never ends, "Getting your runs", no percentage. Both after 0.5 s. Reduce Motion: the lap fills without a runner, the endless track stands still.
- **Vibration** (`src/utils/haptics.ts`): light when a run type is confirmed or chosen on the New run card, when a race is chosen, and when the recap changes cards; success when an achievement or reached target appears full screen. The live map has its own light one when the route is grabbed. Nowhere else.

## Tabs

Home · Runs [Runs | Progress] · Health [Health | Insights] · People [Friends | Trainees] · More. Apple's tab bar, opens on Home.

## Screens

### Home
New run card, shoe alerts, main target, the distance card, Recent runs.
- **Distance card** (Bar, 2027-01-01): a switch Week | 30 days changes all of it: title and dates, the distance, arrow and percent against the time before, bars (days, or calendar weeks; the longest solid), then runs, time and average pace in three columns. 30 days also has an arrow and the difference under each (pace: up = faster) and the five zone rows with their type filter. The last side is remembered.
- **New run:** `figure.run` + "New run", "1 of 3" when several wait. Name, meta, then the suggested type (dot + name, reason) and detected blocks (3 at most, then "+ N more blocks"). Two bars on top show the steps, type and effort. Other type | Confirm, below them Edit blocks (Add blocks when none were found). After the type (and sub-type) "How hard was it?" with ten coloured buttons, 1–10 (`EffortGrid`): one tap saves, the effort then stands for 4 s with "Change or add a note". Skip and "Set all" are links; "Set all" doesn't ask for the effort. No runs: "Your first run from Apple Health will show up here."
- **Shoe alert:** from 90 % and again at 100 %, until dismissed. Orange warning symbol, title, text with a Retire link, close button.
- **Main target:** number and what is left inside the track oval; a one-run target has its name above; a timed distance has no oval. A reached target leaves Home.

### Runs
- **Run row** (`RunCard`, used everywhere; Bar chose it on 2026-12-18): an 84 pt street map with the route in the type's colour; type pill and date; name; the sub-type on its own line when there is one; distance, time, pace and the best badge (30 pt, "+2" when there are more). No GPS: a runner symbol in place of the map. Selected: a check on the map + `runningTint`. A trainee's row has no map. Always the map, also when the run has a photo: a small camera sign at its corner says so; the photo itself only when there can't be a map (Bar, 2027-01-02). Own rows also show the number of kudos and comments. **Holding** a row on Runs and Home opens the iPhone's menu: Change type (the run then has no blocks), Change shoe, Share, Compare (`useRunMenu()`).
- **Month header:** month, then runs, distance and time in three columns, "● Filtered" when filters are on, and the top two zones (the second only from 1 %).
- **Bar:** Filters on the left, the … menu (or Done) on the right. Never two buttons on one side next to a switch: they push it out of the middle, and it jumps when the side changes.
- **Search:** typed terms become removable chips. **Filters:** native sheet with groups for type, sub-type, distance and time.
- **Select runs bar:** floating glass: All / None, the number ticked, Merge (text), Set type (filled). Merge is grey while the runs don't fit; a tap then says why. Closed with Done in the bar at the top.
- **Merge preview (RA-66):** full page, "Merge 3 runs", Cancel and Merge in the bar. Distance, time, average pace and heart rate; Type and Shoe (both can be changed) and Breaks; structure; splits. Nothing is saved before Merge.
- **Compare bar:** floating glass, "date vs date", Compare and close.

### Run
Order (Bar, 2027-01-01 and 02): photo or map with the main numbers, kudos and comments, tiles, details, insights, achievements, splits, target pace, structure, pace, heart rate, map, How it felt, "Synced from Apple Health". **Bar:** Share, and a ••• menu with words: Compare, Edit, Add / Change photo.
- **Kudos and comments** (`MyReactions`, own run): one line without a background: thumb, the last two people as circles (26 pt), "+3"; bubble, two circles, "+1". Kudos opens the list of people (`app/kudos/[run].tsx`), comments the comments page. Only what there is; nothing = no line.
- **Tiles** (`RunTiles`): Type (dot in its colour), Workout, Shoe; a tap changes it, "Choose" / "Add" in Tartan when empty. A workout that doesn't fit a third (pyramid, sets, several blocks: `fitsTile()`) gets the whole width under Type and Shoe, a row per block with its rest on the right, five at most. Large text: tiles under each other. A shoe's name has its colour only when its owner has two or more of that brand and model (`displayName(shoe, all)`), everywhere in the app. Then name and date (only without a header), source line, kudos, and on my own run a row "Comments" with their number (only when there are some).
- **Details** (`Details`): one card, groups Pace and heart / Conditions / Body, three columns each; what a run doesn't have is left out, missing cadence or stride = one line with "Why?".
- **Pace:** a switch Structure | Splits (remembered). Structure = the upright bars of the workout's steps. Splits (`SplitBars`) = a bar per km or mile, the longest is the fastest (`paceShare()`); nothing happens on a tap; all of them in one card, lower rows from 15 on. Two icons next to the title (`SegmentedIcons`, only for Splits, remembered) turn the bars upright: pace above, number below, all within the card, never scrolling. Few bars are 56 pt at most and stand in the middle; when a pace no longer fits, only the fastest and the one under the finger have it. A run without steps has only the splits.
- **Map card** (runs with a route; a friend's or trainee's only when shared): full width, 200 pt, the Apple Maps look, route in the type's colour, start = green dot (`routeStart`), end = smaller red dot (`routeEnd`) on top, both with a white ring. The place name is under the map ("Tel Aviv, Israel"); no name, no line. The whole card opens the live map.
- **Live map:** Apple Maps in full screen with a close button, the place name as title ("Route" without one) and round glass buttons at the bottom right, one tap each: replay speed (1× → 2× → 4× → 0.5×, as text), Satellite, Replay (Stop while it runs), Show whole route. A replay takes 30 s at 1×, however long the run was; a new speed goes on from where the dot is. A button that is on is filled with ink.
  - **Menu in the bar** (set once, remembered): Route colour = Run type, Pace or Fastest km (one of three); Show = Km markers, Hold for details. Greyed out when the route's times can't be read.
  - **Pace colours** (`paceColors`): five blues, light = slower, dark = faster, with a legend at the bottom left. Never green or red: those are start and end. Fastest km: that km in `running`, the rest grey.
  - **Box** at the bottom left, for a held finger and the replay: distance, then time · pace · heart rate. Ink on a white card, so it reads on satellite too.
- **Treadmill:** an indoor run without a route shows the treadmill symbol and "Treadmill" where the map would be: a white card of 100 pt here (not tappable), the 84 pt box on a run card, 100 pt in the feed.
- **How it felt** (the last card): effort chip (44 pt, number on its colour) with name and description, a line, the note in full; a missing part is left out. Empty: one row "How did it feel?". A trainee's: no Edit, no card when empty. The page (full screen) has ten steps to slide or tap (narrow at 1, wide at 10), Clear, and Notes (1,000 characters). It can't be swiped away; Cancel with changes asks.
- **Merged run (RA-66):** a run inside it without steps of its own is called "Run 1", "Run 2"…, with a small up-down chevron in Tartan: a tap offers Work, Warm-up, Recovery, Cool-down or no label; name and colour follow in the table, the pace chart and the Segments filter. At the very end a card: "Merged from" with the distances, and Undo merge, which asks first. A friend or coach sees neither the chevron nor the card.
- A run without photo and map has a white card with distance, time, pace and heart rate instead of the header.
- Run insights: the top fact is a card with a bolt, up to two plain rows below. Then achievements, splits, structure, pace chart, heart rate chart.
- Splits, Segments, Zones and Sub-type are pages or sheets of their own. The bar or dot carries a colour, text stays ink.
- Swipe back is off, because dragging reads the charts.
- **Hold and slide (RA-63):** holding the route for about 0.2 s grabs it with a light vibration; the dot and the box follow the finger along the route, the map stands still, letting go hides both. Holding the same spot again shows the next pass. Not during a replay.
- **Share run (RA-62):** Share in the bar of the user's own runs opens a full page: a switch Map | Sticker | Numbers | Video, the four as cards to swipe through (the next one shows at the edge, turned 8°), then Copy, Save and More (the iPhone's share menu) as round white buttons with a word under each. Only the route, distance, time and pace, plus a small "Soleprint". Map = street map with a white strip below it; Sticker and Numbers = white on see-through, shown on grey; Video = the replay at 1× with the Map layout. A choice that doesn't work says why in place of the preview.
  - **Since 2027-01-02:** the names of the cards are buttons that scroll sideways (the chosen one filled, in the middle). After Video come Splits, Achievement, Workout and Race, each only when the run has it (`src/share/cards.ts`). The video plays in its card after a tap on the play button; another tap pauses, the iPhone's slider below moves it. Never a photo card: that is what the sticker is for.
- **A friend's map** (`simple`): the same live map with close, satellite and whole route only. Line in the type's colour when shared, else Tartan.
- **Map in the feed card:** full card width, 140 pt, between the name and the distance; only runs with a shared route, no empty box. A tap opens the run.
- **New targets** (under the bell): the target's name, "Set by Dana" or "Changed by Dana"; tap opens Targets.
- **Maps of your runs** (from the bell, asked once): one sentence on what a map shows, Your coach (text, opens their page), Friends (a switch each, off), Done.
- **A trainee's run:** the same screen, read-only: the map (title "Route", no place name) once the trainee was told, no menus on the pills, no Edit or badges. Compare at the top right, as on a friend's run.
- **A friend's run:** Compare at the top right opens "Pick your run"; only what they share; what isn't shared isn't mentioned. Its numbers are in one Details card (`FactGroups`), as on the own run screen.

### Compare
Two run slots, pace by kilometre (A solid, B dashed; faster is higher), then a table of ten values. "Highlight better results" is off by default; the better value turns Tartan / 600. Higher is better for distance, elevation and cadence; lower for time, pace and heart rate; never for calories, primary zone and weather. The takeaway states a fact ("Nov 14 was 15 sec/km faster"), never a verdict.
- **With a friend or trainee (RA-53, Bar, 2027-01-02):** run A is always mine. "You" and the first name, with circles of 22 pt, take the place of the dates in the slots, the legend and the table head. No calories and no weather; only distance, time and pace can be highlighted. What isn't shared is "—", with one line below the table ("Dana doesn't share heart rate."); without splits a sentence takes the chart's place. Last line: "You were 12 sec/km faster than Dana".
- **The sheet to choose a run** (`PickSheet`): the switch My runs | People (only for run B), people under Friends and Trainees, then their runs. "Closest to 10.10 km" = the three nearest, above the months, for my runs (when the other run is someone else's) and a trainee's.

### Progress, targets, achievements
- **Consistency:** a square per day, darker for more distance. Month, 20 weeks (first shown) or Year. Tap a day for its date and distance, tap that row for the run. Below: weeks in a row, longest run, days run. A switch on top, **Distance | Run type** (opens on Distance): by type, a day has the colour of its longest run, the types in the period are listed under the map, and a tapped day also names the type ("Long + 1 more · 26.1 km").
- **Targets:** the main one is marked "Main" in Tartan; sections Date passed and Reached; `medal.png` is never tinted. Reached has one entry per time reached (name with its period, date), the latest 5, then "Show all"; ⋯ on a target waiting for its next period ("Back on Jan 1"), ✕ on a finished one. Swipe left: Edit (grey) + Delete (red, at the edge), only Delete on finished ones; a long swipe makes the red cover the row and asks on release. Suggestions in New target: + sets the target, the text fills the form. A coach's target says "From Dana" before its progress (on the main card after the small title); tap: Make main · Remove, swipe: Remove only, no Edit.
- **Badges:** white artwork tinted in one colour with the number drawn on it (always km; road and stopwatch have none). Three per row. A changing value is written under the badge, never on it.
- **Year recap (RA-69):** opens as a full-screen story on black (`story` in tokens), no bar. An opening, then every card plays, bars at the top, track lanes sweeping over between cards. Tap = next, left third = back, hold = pause, X on the card closes (Liquid Glass). Below: Save video (the one main button), share, and a native ••• menu: Bold / Light, Hide route, One card. **One card:** its own page over the story, with a bar and X, Bold | Light, the cards in the same deck as Share run, page dots (on Longest run with Hide route beside them), then Copy, Save, More. Up to nine cards: My 2026 (all numbers), Distance, New bests, Longest run, My average run, Time on your feet, Best month, When I run, Favorite type. Never an average pace. Bold changes its ground from card to card, `runningDeep` and `ink`, with white text and a yellow highlight; Light = white with Tartan (`recapGrounds`). Home: a card "Your 2026" with See your year and a close button. Progress: "Your years", a row per year.
- **Badge page:** podium silver · gold · bronze on steps of 140 / 172 / 116 pt, each holding its place, value, run name (one line) and date, or its period (two lines); the steps grow with the text size up to 1.3×; streaks and totals have a progress card.
- **Moment:** full screen, badge at half of the short side, one filled button, "Continue" as text.

### Health and insights
- **Cards:** group symbol and label in the group's colour, number, one line of context, small chart. Two per row; heart rate notifications, VO2max, sleep and other workouts full width. Lines for rates, bars for totals.
- **Detail:** period switch, chart, Min / Avg / Max, explanation, "From Apple Health. Read-only."
- **Edit:** drag handle, name, switch. Metrics without data are dimmed.
- **Insights:** one card per finding; the first has the larger headline. The small label and chart take the colour of the category.

### People
- **Bar:** bell on the left, Friends | Trainees in the middle, add person on the right, the same on both sides so the switch never moves. The feed / list button is on the page, at the right of the Friends side's first line (`ViewSwitch`). Something waiting = a small red dot on the bell (`Bell`, drawn by the app because toolbar symbols have one colour), and the same dot on the People tab's icon (`TabDot`: the symbol and the dot drawn into a picture, because iOS gives its own badge one big size). 8 pt, no edge around it (Bar, 2026-12-19).
- **Feed:** runs under their day (Today, Yesterday, Thu, Dec 17). Card: person and run type (only if shared), big distance (`font.number`), time and pace, reactions. Name = their page, the rest of the card = the run.
- **Reactions** (`Reactions`, under every run of someone else): thumbs-up with the number of kudos, which is also how they are given (filled = given), and a comment button with the number of comments (nothing when 0), which opens the comments page.
- **List:** Your coach, Friends (with their last run), Sent. Tap = their page, swipe left = remove.
- **Bell page:** requests (Decline | Accept; a declined one can be undone for 5 s; an accepted one becomes "You and Dana are friends", the two photos slide together), "Choose what Avi sees" after a friend stops coaching you, new comments and new kudos, each with one row per run.
- **Comments page** (RA-52), the same for the owner, a friend and a coach: a row at the top says whose run it is and opens it (my own with name and map; when the page was opened from the run, it goes back), comments oldest first and opened at the newest (photo, short name, "3 h", text). A tap on photo or name opens that person; my own are "You" and open nothing. Hold = the iPhone's action sheet with Delete / Report. At the bottom the ready-made comments (RA-75, `runningTint` buttons in one row that scrolls sideways, sent with one tap, gone once I sent them, none on my own run), a text field of up to five lines and a round send button. A coach reads "Noa's friends can see this too." above them.
- **Find people** (Bar, 2027-01-01): a list while typing, from the second letter, of everyone with those letters in their username; the letters in Tartan, the name below, how we are connected on the right. Tap = the **profile**: big photo, name, username, a card for Friends (Add friend, then ✓ Requested; a tap takes it back; Decline | Accept when they asked) and one for Coach (Ask to coach); a friend or trainee has a button to their own page there; each card with a line that says what it means. Sent requests and requests under the bell open it too.
- **Profile photo:** covers the initials in every person circle (rows and page tops); without one the initials stay. The big circle on a person's page opens the photo on the full screen; on More it is "View photo" in the menu. Small circles open the person. **Full screen** (`PhotoView`, also for a run's photo): pinch to zoom, pull down or tap to close.
- **Run photo (RA-70):** where a run has one, a friend's card shows it in place of the map (140 high); own and trainees' rows keep the map with a camera sign. The run screen, own, trainee's or friend's: a header as wide as the screen and 1.35 times as high, from the very top, with the photo or else the map, fading into the page only under the numbers and 44 pt above them; on the fade, centred: name · date, the distance large, time, average pace, average HR (no Distance card then). The map card goes to the end. No photo and no route: as before. A camera button in the bar (own runs) opens Take photo, Choose from library, Remove photo. Tap the photo → the whole photo.
- **Person page:** big initials that shrink while scrolling (then the bar shows the name), who they are to me, What Avi sees, their 3 latest runs as feed cards with "Show all runs", and Remove as coach / Remove friend in red at the end. The trainee page has the same top and end.
- Each person has one place: a coach who is also a friend shows under Your coach, a trainee only under Trainees.
- **Trainees:** one card per trainee with the 7-day distance and runs this week; a Tartan dot marks a run not opened yet; coach requests I sent at the bottom. Trainee page: "Also your friend" row when so, Last 30 days, This week, Last 8 weeks, Targets, Runs. **Targets** (only those this coach set), with the link Set target: progress, then one grey line ("Reached 3 times · 4 days left", "Reached on Dec 17 · Back on Dec 21", "Date passed"); tap: Edit · Remove. One the trainee removed says "Removed by Noa" and has a ✕. The form is New target with "Suggested for Noa". A magnifier at the top right opens **Noa's runs**: the search field, chips, Filters, Sort by, All time and month list of the Runs tab, with Filters and ••• both at the top right; no selecting, no comparing, no red dots.
- A trainee's run is read-only except the reactions.
- Removing someone: swipe left, red Remove, confirm.

### Calendar and races
- **Calendar** (More → Training, value "JLM in 83 days"): number on top (a past month: distance run; this month and later: time to my next race from that month on, so a race that is over or in an earlier month is skipped; without one the number of races still to come in the month; this month also says small what was run so far), then the page of a wall calendar with rings, always six weeks. Arrows, a swipe, Today or the calendar menu in the bar (every month from this one on, past months by year) turn it, always one page however far: it rolls up and away, or back down (0.55 s). The only place with shading (`paper` in tokens).
- **Tiles:** my race = its city code, filled Tartan (signed up) or outlined (interested); runs = distance in the type's colour; another race = code on grey, only from today on. The date is small at the bottom right, "+2" (more races that day) at the top right, never beside the date.
- **Below:** All races | the phone's country | Mine, a row of distance pills (Any distance, 5 km, 10 km, Half marathon, Marathon, Ultra, Other), then the races and runs of the month. The distance filter hides the other races in the page and the list (mine too, never runs); a row then shows only that distance with its start, and its page opens on it. An empty month offers "Next one". A race is a row on a line: its day in a circle (Tartan = signed up, outlined = interested, grey = another race), then a white card with the photo on the right. A tapped day shows a large picture card per race.
- **Race page:** the city's picture reaches under the bar, with the name and the days large on it and hours, minutes, seconds below, also for a race that isn't mine. The page has the colour of the light at the start (`skies`: night, dawn, day, dusk) and fades to another when the distance changes. Then a grey card, as wide as the screen and always down to its bottom edge, with four tabs: tiles with icon and label, a dark marker slides to the chosen one and its rows come up one after the other. Over the tabs: **Interested | Signed up** (star, check); the chosen one is filled, a tap on it takes the race off (asks first when a target time, friends or a race typed by hand would be lost), and for a race with several distances "Which distance?" with one button each.
  - **Distances:** one row each, start time in a tile (Tartan = the one I run), time limit under the name; a tap chooses it (light and countdown follow). "I'm signed up" (filled), Interested, the result after the race, Remove.
  - **Info:** place, start, finish, when the area opens, surface, website. **Sign-up:** registration state, price per distance with its steps, race kit (where, when), the day it was read, a button to the race's site. Each row has an icon on a pale Tartan square. What isn't known has no row. **Friends:** who runs, Add friends. Photo credit at the end of every tab.
- **Home bar:** the bell on the left (the same as in People, with its red dot, opens "Waiting for you"), my photo or initials on the right, 34 pt without glass behind it (opens More). Home can be pulled down to load new runs.
- **Home countdown:** under the New run card, only for races signed up for. One card per race: the city's photo fills it, name, date and the countdown in white on its dark lower part (Tartan when there is no photo). Swipe for the next, like the iPhone's widget stack but sideways: the frame stands still and cuts the cards off, one slides out at nearly full size, the next follows 12 pt behind it at 84 % and grows into the frame. Dots below show the place (none for one race). After the race: "Is this your race?" with the run of that day.
- **Added by a friend:** a card on Home over the countdown, and in its month and on its day in the calendar: city picture, "Dana added you to a race", name, date, place, "I'm in" (filled) and "No thanks". Its tile is outlined with a small dot. "I'm in" asks for the distance (menu of the race's distances; typed for a race by hand).
- **Friends in this race** (race page, my races): one row per friend with "Signed up · Marathon", "Interested", "Not answered yet" or "Not running" (the last two paler), then Add friends → sheet with a round check per friend.
- **Add a race** (+): a short native sheet over the calendar with name, date, distance and status; "More details" makes it full height and shows start time, target time, city and website. After Save the sheet goes down, the calendar turns to the race's month, its tile springs in and its row moves into the list. For a race of the list only status, distance and target time can be changed.

### More, preferences, forms
- **More:** big photo or initials (tap → iOS action sheet: Take photo, Choose from library, Remove photo; spinner while saving), name (tap → Personal info) and @username like the person page (no large title), then lists with coloured symbol tiles, the first one Personal info. Log out in ink, Delete account in red, both without a symbol. At the bottom the app icon, "Soleprint" and the version.
- **Run types** (More → Training): a row per type with its dot. A tap opens its 28 colours, seven in a row; a ring marks its own, two letters mark one another type uses. A free colour is set at once; a used one asks "Swap colors?" first.
- **Notifications (RA-59):** row with a bell above Preferences. Groups My runs, Friends, My coach, My trainees (only for a coach) and Soleprint, one iOS switch per message. My runs has one: Reminder to classify and rate. Buttons under a held message: Confirm type: Long and Open app to rate; Accept; I'm in and No thanks; Give kudos. Trainees' runs opens Per trainee | Daily review, and Daily review a time in steps of 15 minutes. When iOS doesn't allow notifications, a card on top says so with one button. The page of a friend or trainee has one switch, "Tell me when Dana runs". A message about a comment never shows its text.
- **Preferences:** one list with a switch per setting; until one is picked it follows the phone's region.
- **Personal info:** label left, value right. Sex is a native menu; date of birth opens the wheel under its row. Errors in red under the list.
- **HR zones:** four methods, a comparison, and 44 pt steppers for own values.

### Shoes
Card with logo, colour dot, name, default types and a wear bar that turns orange from 90 % (never for a retired shoe). Add / Edit: brand, model, colour, name, in use from, limit with the recommended value. Offline: typed brand and model. Pop-ups once per level per shoe, at 90 % and 100 %.

### Sign-in
The app icon, "Soleprint", white fields, one filled button, Google and Apple buttons in their own style. Password rules turn green when met.
