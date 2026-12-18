# Design Refresh Phase 2 (Native shell) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tabs become Home · Runs [Runs | Progress] · Health [Health | Insights] · People [Friends | Trainees] · More, and every bar, switch, menu, search field and date picker in the app is the real iOS one, with Liquid Glass where iOS uses it.

**Architecture:** `NativeTabs` (expo-router) holds one native `Stack` per tab. Pushed pages and modals stay in the root `Stack` and get its native header instead of hand-drawn buttons. Both sides of a switch stay mounted and the hidden one gets `display: 'none'`, so scroll positions survive. Nothing is stored.

**Tech Stack:** expo-router 58 (`expo-router/native-tabs`, `Stack`, `Stack.Toolbar`), react-native-screens, `@expo/ui`, `expo-glass-effect`, `expo-symbols`.

**Spec:** `docs/superpowers/specs/2026-12-18-design-refresh-design.md` §1, §4a, §8.

## Rules for every task
- Bar, 2026-12-18: use everything the iPhone has, in all places; a rebuild is fine; Liquid Glass where needed.
- Branch `feature/design-refresh`. **Do not commit, push or switch branches.** Bar approves the split first.
- Read the installed `.d.ts` files before using an API (`node_modules/expo-router/build/native-tabs`, `build/layouts/stack-utils`, `build/react-navigation/native-stack/types.d.ts`). Don't write from memory.
- Behaviour stays the same unless this plan says otherwise: same data, wording, confirmations, validation and accessibility labels.
- The run screen's content (stats, charts, zones, splits, order) does not change; only its floating buttons become native bar buttons.
- Glass only on controls that float over content, never on cards or text blocks.
- Every list keeps clear of the bars: `contentInsetAdjustmentBehavior="automatic"` on every `ScrollView`, `FlatList` and `SectionList` in a tab or under a transparent header.
- No device is available. Choose the well-supported option over the clever one, and list in your report anything only a phone can confirm.
- Check: `npx tsc --noEmit` with no errors, plus the self-checks of any pure module touched.

## Header rules
| Screen | Header |
|---|---|
| Home, More, pushed list pages | Large title, transparent, content scrolls under it |
| Runs, Health, People | Switch in the middle of the bar, opaque page grey (`headerTransparent: false`): two scroll views and sticky month headers don't work reliably under a transparent bar |
| Detail pages (run, badge, insight, shoe, friend's run, trainee) | Inline or empty title, native back button |
| Modals with a form | Native header: Cancel on the left, Save on the right (`variant="done"`) |
| Modals that only show something | Native header with a close button (`xmark`) |
| Onboarding use of `personal-info`, `hr-zones`, `health-access` | No header, as today; only their edit mode gets one |

Shared options live in `src/components/headers.ts`: tint `palette.runningStrong`, title colour `palette.ink`, no shadow, `headerBackButtonDisplayMode: 'minimal'`, and a `headerBlurEffect` only when `isLiquidGlassAvailable()` is false.

---

### Task A: Tabs and the screens in them

**Owns:** `app/(tabs)/**`, `app/targets/index.tsx`, `app/achievements/index.tsx`, `src/components/{headers.ts,Segmented,Side,TargetsList,AchievementsGrid,ProgressView,InsightsFeed,FriendsFeed,TraineesList}`, the comment in `src/store/useAuthStore.ts`, `assets/tab-*.png`

- [x] **A1 Shared pieces.**
  - `headers.ts`: `pageHeader`, `largeHeader`, `solidHeader` option objects per the table above.
  - `Segmented.tsx`: wrapper around the native control, `Segmented<K extends string>({ options, value, onChange, width? })` where `options: readonly { key: K; label: string }[]`. Light appearance, 32 pt high.
  - `Side.tsx`: `({ on, children })`, `flex: 1` when on, `display: 'none'` when off.
- [ ] **A2 Routes.** Each tab becomes a folder with `_layout.tsx` (a `Stack` with the shared options) and `index.tsx` (today's screen): `dashboard`, `runs`, `health`, `people`, `more`. Paths don't change, so `/runs?mine=1`, `?select=`, `?bulk=1` and `/(tabs)/dashboard` keep working. Remove the top `SafeAreaView` and the hand-drawn titles.
- [ ] **A3 Tab bar.** `NativeTabs` from `expo-router/native-tabs`: `tintColor` `palette.runningStrong`, `minimizeBehavior="onScrollDown"`. Home `house`, Runs `figure.run`, Health `heart`, People `person.2`, More `ellipsis`, with the `.fill` version when selected where one exists. People shows a small badge when `waiting`, with the accessibility label "People, something new". Keep `useMoment`, `useSavedZones` and `unstable_settings`.
- [ ] **A4 Targets and achievements.** Move the list body of `app/targets/index.tsx` to `TargetsList` and the badge grid of `app/achievements/index.tsx` to `AchievementsGrid`. Both pages stay (Home and the achievement moment open them), with native headers: large title; Targets has a `plus` button, Achievements an "x of y earned" line. A target's menu becomes an `ActionSheetIOS` sheet with Stop marked destructive.
- [ ] **A5 Runs | Progress.**
  - Remove Friends and Trainees from the screen. `mine`, `select` and `bulk` switch to the Runs side.
  - Search is the native bar (`headerSearchBarOptions`, placeholder "Search your runs", `hideWhenScrolling: false`), only on the Runs side. The token logic in `src/search/search.ts` stays: typed text goes through `onType`, and after a commit or a picked chip the field is set or cleared through the search bar ref. Pills and chips sit in a row under the bar. Cancel clears the search.
  - Filters is a bar button (`line.3.horizontal.decrease`) that shows when filters are active; the chips stay under the bar.
  - A `…` menu holds Select runs, Compare two runs, Sort by (submenu, current one ticked) and All time (ticked when on). In Select or Compare mode the menu becomes a Done button. The old filter row, sort pill, All time switch and compare button go away.
  - The floating Compare / Set type bar becomes a `GlassView` (plain card when `isLiquidGlassAvailable()` is false) and sits above the tab bar: `SafeAreaView` from `react-native-screens/experimental`, bottom edge.
  - Progress = Targets (with New target), then Achievements.
- [ ] **A6 Health | Insights.** Today's Insights screen moves to `InsightsFeed`, without its own loading effects (the Health tab loads for both sides). Edit is a bar button on the Health side.
- [ ] **A7 People.** Friends = `FriendsFeed`, Trainees = `TraineesList`, always shown. Bar button `person.badge.plus` opens `/friends`. Both lists reload with `useFocusEffect`, because they now stay mounted. The feed gets a first row "Your friends (n)" to `/friends`, and "1 request is waiting for you" / "n requests are waiting for you" counting friend and coach requests. Trainees when empty: title "Coach a runner", text "Find them by username and send a coach request. Once they approve, you see all their runs here.", button "Find a runner" to `/friends`; its search field shows only when there are trainees.
- [ ] **A8 More.** Remove the Progress group and what only it used. Delete the four `tab-*.png` files once nothing uses them. Keep `runner.png`.

### Task B: Pushed pages, modals and controls

**Owns:** `app/_layout.tsx`, every other file under `app/`, `src/components/{CompareView,FiltersSheet,ListPicker,RunsFromPicker,RunPickerList,SegmentsTable}`. Uses Task A's `headers.ts` and `Segmented`.

- [ ] **B1 Root stack.** Give every pushed page and modal a native header per the table. `(tabs)`, auth screens, `index`, `auth-callback` and `achievements/new` stay without one. Swipe back must keep working.
- [ ] **B2 Replace the hand-drawn buttons**: `‹`, `‹ Back`, `✕`, Cancel, Save and Done in headers, plus the titles next to them and the `insets.top` padding they needed. Titles that depend on data are set from the screen. Save keeps its validation and its disabled state.
- [ ] **B3 Run screen.** Back, edit and compare buttons become native bar buttons over a transparent header. Read-only runs (trainee, friend) show only back. `to=achievements` and every other param keep working.
- [ ] **B4 Sheets.** `Modal` sheets (`FiltersSheet`, `ListPicker`, edit run, compare picker, `CompareView`) stay native page sheets. Only their switches change here.
- [ ] **B5 Switches.** Hand-drawn segmented controls with exactly one choice use `Segmented`: insight period, Preferences, sub-type, `RunsFromPicker`, and any other. Pills that allow none or several stay pills.
- [ ] **B6 Date pickers.** All `DateTimePicker`s are still `themeVariant="dark"`, which is unreadable on white. Use `themeVariant="light"` and `accentColor={palette.running}`. Birth date keeps the wheel; the others use `display="inline"`.

### Task C: Review, verify, docs
- [x] **C1** Review against this plan, then for code quality; fix; review again.
- [ ] **C2** All `*.check.ts` pass (except `compare.check.ts`, which failed before this branch), `npx tsc --noEmit`, `npx expo export --platform ios`.
- [ ] **C3** Update `CLAUDE.md`, `FRONTEND_SPEC.md`, `architecture.md`, `docs/HANDOFF.md`.
- [ ] **C4** Show Bar the commit split and wait for his OK. Then he builds (`eas build --profile preview --platform ios`) and goes through the device checklist.
