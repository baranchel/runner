# Design refresh — light, Apple Health style (RA-4)

Branch `feature/design-refresh`. Brainstormed with Bar on 2026-12-18, with mockups shown in the session. This spec replaces the dark Strides look (lavender `#c4a3ff` and lime `#d9f879` on `#1d172c`) and the tab layout from `2026-11-27-tab-layout-design.md`.

## Goal

The app should look like a carefully designed iOS app in the spirit of Apple Health, not like a generated template. Bar likes seven things about Apple Health and wants all of them: pinned summary cards, one colour per category, plain light surfaces, large bold titles, charts with a period switch, Highlights (a sentence plus a small chart), and a short tab bar where everything else sits one level down.

## Decisions (Bar, 2026-12-18)

1. **Light first.** Dark mode comes later (RA-7), built from the same colour roles.
2. **Tabs: Home · Runs · Health · People · More.** A tab can hold two screens behind a switch at the top.
3. **Palette: Tartan.** Running is the red-orange of a track surface, `#E2401F`, on Apple's cool grey.
4. **Run screen layout stays as it is.** Only its colours change. The pace chart keeps its blue.
5. **Icons: Apple's SF Symbols**, through `expo-symbols`. Bar's own art stays: badges, medal and brand logos.
6. **Three ideas from the reference sites** Bar sent (evilcharts, boardui, bencho, transitions): a consistency heatmap, one chart style, and one rolling-number moment.

## 1. Where everything lives

| Tab | Switch | What's on it |
|---|---|---|
| **Home** (opens here) | none | New run card, shoe alerts, main target, Last 30 days, This week, Recent runs (4) |
| **Runs** | Runs · Progress | **Runs:** today's All runs (search, filters, select, set type, compare). **Progress:** consistency heatmap, Targets (main target, list, add), Achievements (badges, podiums) |
| **Health** | Health · Insights | **Health:** today's Health tab (RA-29 cards by group, Edit, detail charts). **Insights:** today's Insights feed (RA-45) and its detail screens |
| **People** | Friends · Trainees | **Friends:** friends' runs feed and kudos, Your friends, friend requests (one row at the top), Your coach. **Trainees:** trainee list, coach requests, trainee page. Always shown, so a coach can start a request; when empty it invites "Coach a runner" |
| **More** | none | Profile card, Heart-rate zones, My shoes, Apple Health, Preferences, Log out, Delete account |

- What moves: Insights goes into Health; Friends and Trainees leave Runs for People; Targets and Achievements leave Home and the profile card for Progress. Home keeps the main target card.
- The switch is the native iOS segmented control. Each side keeps its own scroll position, and the tab remembers the side last shown while the app is open (not stored).
- Unchanged: the run screen and everything it opens (splits, zones, segments, sub-type), and a trainee's read-only run screens.
- The friends dot on the Runs tab icon moves to the People tab.

## 2. Colour

### Base

| Role | Value | Use |
|---|---|---|
| `page` | `#F2F2F7` | Screen background (iOS grouped grey) |
| `card` | `#FFFFFF` | Cards and grouped lists. Flat: no border, no shadow |
| `ink` | `#1C1C1E` | Main text and numbers |
| `inkSecondary` | `#6E6E73` | Supporting text, units |
| `inkTertiary` | `#8E8E93` | Times, inactive tabs, hints |
| `separator` | `#E5E5EA` | Lines between list rows |
| `fill` | `#E3E3E8` | Search field, segmented control track |

### Tartan (running and the app's tint)

| Role | Value | Use |
|---|---|---|
| `running` | `#E2401F` | Running data in charts, the track oval, dots and bars |
| `runningStrong` | `#C8361A` | Anything that is text or carries text: links (Edit, See all, Add), the active tab, the one main button on a screen. Added while planning: white on `#E2401F` is only 4.2:1 and links on the grey page 3.8:1, under the 4.5:1 text minimum; `#C8361A` gives 5.3:1 and 4.7:1 |
| `runningSoft` | `#F08A70` | Second level in charts and the heatmap |
| `runningPale` | `#F6C4B6` | Past periods in charts |
| `runningTint` | `#FBE3DC` | Track oval background, avatar circles |
| `onRunning` | `#FFFFFF` | Text on a Tartan button |

Tartan is the only accent. Everything that isn't running data or an action stays ink on white.

### Categories (Health groups and Insights)

| Group | Value |
|---|---|
| Heart | `#FF2D78` |
| Fitness (VO2max…) | `#34C759` |
| Running form | `#E2401F` (Tartan: it is running) |
| Sleep | `#32ADE6` |
| Body | `#AF52DE` |
| Activity | `#5E5CE6` |

They replace `groupColors` in `src/utils/tokens.ts`. A category colour appears on the category name and icon at the top of a card, and in that card's small chart. Numbers stay ink.

### Fixed colours that stay

- **Progress gold** `#C99A06` (fill `#FBF0CC`, text `#9A7400`): earned badges and podium places only. Locked badges are `#EFEFF4` with an `#AEAEB2` icon. `assets/medal.png` is never tinted.
- **Run types** keep `oklch(0.66 0.17 <hue>)`, shown only as small dots and pills, never as coloured text, so a type close to Tartan can't be mistaken for a link.
- **Run screen:** the pace chart keeps its blues (`#3b82f6`, `#2f6fe0`, `#7db0ff`), with the average line and number in ink, the HR line stays red, elevation stays green, and zones Z1–Z5 keep today's yellow → red. The stat icon tints (gold, teal, orange, sky) are checked on white during the build; the pace orange may move slightly away from Tartan.
- **Danger** `#D70015`: Delete account and other destructive actions only. Log out is plain ink.

### What goes away

- The lime card rule ("lime fill marks the single most important card"). Importance now comes from order and size: the most important card is first and has the biggest number. On the run screen, the lime top fact becomes a white card with a Tartan icon.
- The lavender text scale (`textPrimary` … `textGhost`) and the `bgSurface` / `bgElevated` steps.
- JetBrains Mono for numbers (see Type).

## 3. Type

- **SF Pro**, the iPhone system font (no font loading). Inter and JetBrains Mono are removed.
- Numbers use tabular figures (`fontVariant: ['tabular-nums']`) so they don't jump as they change.
- Scale: large title 34 bold (shrinks into the bar on scroll, the native header), section title 20 semibold, card number 28 semibold with the unit at 15 regular in `inkSecondary`, body 17, list row 17, supporting 15, caption 13. Sentence case everywhere. No all-caps labels.

## 4. Shapes and layout

- Cards: radius 14, padding 16, 12 between cards, 16 from the screen edges.
- Grouped lists (iOS inset style): rows 44 high minimum, a separator inset to the text.
- One main action per screen, as a filled Tartan button (radius 10). Other actions are Tartan text.
- **Signature element:** progress toward a target is drawn as a **track oval** (a stadium shape filling clockwise in Tartan on `runningTint`), on Home and in Progress. It is the one decorative element; nothing else gets ornament.

## 4a. Native iPhone parts (Bar, 2026-12-18)

Bar: use everything the iPhone has, in all places; a rebuild is fine; Liquid Glass where needed.

- Tab bar, navigation bars, back / Cancel / Save buttons, menus, search field, segmented controls, sheets and date pickers are the real iOS ones. On iOS 26 and later they get Liquid Glass from the system; older versions show their normal look.
- Glass is for controls that float over content (the Compare / Set type bar on Runs). Cards stay flat and white, so numbers stay readable.
- On Runs, Health and People the switch sits in the middle of the navigation bar, in place of a large title. Home, More and pushed list pages have large titles.
- On Runs, sort, All time, Select and Compare move into a menu on the right of the bar; the Filters button is on the left, so the switch stays in the middle.

## 5. Charts

One style everywhere except the run screen's charts, which keep their colours and only get the shapes:

- Bars with rounded tops, the current period solid, past periods pale.
- What's left to a target is **hatched**, not empty.
- Gridlines dotted `separator`; a target line dashed `ink` with its label.
- Touch and drag to read a bar or point: a small dark label shows the value and the date.
- Periods switch with the segmented control (for example W · M · 6M · Y), as Apple Health does.
- Charts still draw real stored data only (CLAUDE.md rule).

## 6. Consistency heatmap (new, Progress)

- One square per day, five levels by km (none, then four Tartan steps); a legend "Less … More km".
- Views: Month · 20 weeks · Year. The week starts on the user's week start (RA-6).
- Below it, three small stats: Top streak (weeks), Longest run, Days run in the view.
- Tap a day → that day's run; with several runs that day, the Runs list filtered to it.
- Computed from the runs on screen; nothing stored.

## 7. Motion

> Changed on 2026-12-24: an earned achievement animates too. See `2026-12-24-animations-design.md`.

- **One moment:** when a new run arrives, Home's numbers roll to their new value and the target's track oval fills. Nowhere else animates on its own.
- Motion that answers a tap stays native: sheets, pushes, the segmented control.
- When iOS Reduce Motion is on, numbers and the oval appear at their final value.
- Built with `react-native-reanimated` (already installed).

## 8. Icons — SF Symbols

- New package `expo-symbols` (native → one new EAS build, raise `version` in `app.json`). On Android (Phase 3) each symbol needs a fallback.
- Symbols are tinted like text. In More, icons sit white on a small coloured square, as in iOS Settings.
- Apple allows SF Symbols in an app's screens, not in the app icon or logo.

| Where | Symbol |
|---|---|
| Tabs | `house`, `figure.run`, `heart`, `person.2`, `ellipsis` |
| Target | `target` |
| Health groups | Heart `heart`, Fitness `lungs`, Running form `shoeprints.fill`, Sleep `bed.double`, Body `figure.stand`, Activity `figure.walk` |
| Run stats | distance `ruler`, time `stopwatch`, pace `speedometer`, calories `flame`, elevation `mountain.2`, heart rate `heart`, weather `cloud.sun` |
| Runs | search `magnifyingglass`, filters `line.3.horizontal.decrease`, compare `arrow.left.arrow.right` |
| People | friend request `person.badge.plus`, kudos `hand.thumbsup` |
| Run top fact | `bolt` |
| More | zones `heart.text.square`, shoes `shoe`, preferences `slider.horizontal.3` |
| Other | edit `pencil`, trends `arrow.up` / `arrow.down` / `arrow.right` (same directions as today's PNGs), calendar `calendar`, hint `info.circle`, password `eye` / `eye.slash`, chevrons `chevron.down` |

- **Kept as Bar's art:** `assets/badges/*` (6), `assets/medal.png`, `assets/brand-logos/*` (21), `google-icon.png`, `apple-health.png`.
- **Removed:** `tab-insights.png`, `tab-dashboard.png`, `tab-health.png`, `tab-more.png`, `counter.png`, `edit.png`, and every PNG replaced by a symbol above (the `HOME_NUDGE` workaround goes with `tab-dashboard.png`).

## 9. Copy

Sentence case, plain verbs, no "please", no exclamation marks. Insight wording is unchanged (fact → meaning → guideline, from `phrases.ts`). "Target", never "goal".

## Build order

Too big for one change, so it lands in phases on this branch. Each phase gets its own plan and Bar's device test before the next one.

1. **Foundation:** new colour roles and type in `src/utils/tokens.ts`, `expo-symbols` + new EAS build, a shared `Icon` component, light navigation theme (also fixes the RA-24 white-flash cause).
2. **Tabs:** the five tabs and the segmented switches (Runs · Progress, Health · Insights, Friends · Trainees), the People tab, More without achievements.
3. **Screens:** restyle every screen to the new roles, run screen colours last (layout untouched).
4. **New pieces:** track oval, chart style, consistency heatmap, the rolling-number moment.

## Out of scope

- Dark mode (RA-7): it reuses these roles with dark values later.
- Login and signup screens: restyled with the tokens, no new layout.
- iPhone Duo layouts (RA-56): nothing here uses fixed widths, which keeps that open.
- The first-run tour (RA-44).

## Docs to update when this lands

`CLAUDE.md` (Design Tokens, Tabs, the lime rule under Conventions), `FRONTEND_SPEC.md` (tokens, app shell, tab layout), `architecture.md`, `docs/HANDOFF.md`.
