# Design refresh — Phase 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The whole app turns light in the Tartan palette with readable text everywhere, SF Symbols work, and the native build is done once for the whole refresh. Layouts stay as they are.

**Architecture:** `src/utils/tokens.ts` gets a `palette` of the spec's colour roles. The old token names (`bgApp`, `textPrimary`, `lime`…) stay and now point at light roles, so the ~950 existing uses switch in one edit. Then a short list of places is fixed where the old meaning no longer fits: former lime and lavender highlight cards become white cards, and text that sits on a Tartan fill becomes white. `expo-symbols` plus a small `Icon` component bring SF Symbols; light mode goes into `app.json`, which needs the new build anyway.

**Tech Stack:** Expo SDK 58, expo-router, React Native StyleSheet, `expo-symbols`, Node self-checks (`node <file>.check.ts`).

**Spec:** `docs/superpowers/specs/2026-12-18-design-refresh-design.md` (approved by Bar 2026-12-18). This plan covers the spec's build-order phase 1 and the token part of phase 3. Phases 2–4 (tabs, screen polish, new pieces) get their own plans.

**Line numbers** are from the branch as it was when this plan was written. Task 1 shortens `app/(tabs)/dashboard.tsx` by about 3 lines, so for that file (and anywhere an earlier task changed the file) find each place by the style name given in the table, not the number.

**Git rule (CLAUDE.md):** don't commit per task. At the end (Task 9) Claude shows Bar the commit split and messages and waits for his OK.

---

## File map

| File | Change |
|---|---|
| `package.json`, `package-lock.json` | `expo-symbols` added |
| `app.json` | `version` 1.0.0 → 1.1.0, `userInterfaceStyle` dark → light |
| `src/components/Icon.tsx` | **new**: SF Symbol wrapper |
| `src/utils/tokens.ts` | `palette` added; `colors` values remapped; `buttons`, `groupColors`, `groupLabelColors`, `badgeColors.locked`, `fonts` updated |
| `src/utils/tokens.check.ts` | **new**: contrast self-check |
| `app/_layout.tsx` | light navigation theme, dark status bar text |
| `app/(tabs)/dashboard.tsx` | trend arrows → `Icon`; highlight cards; button text; ink washes |
| `app/(tabs)/insights.tsx`, `app/run/[id].tsx`, `app/trainee/[tid].tsx`, `src/components/CompareView.tsx`, `src/components/TargetCard.tsx`, `app/(tabs)/more.tsx` | highlight cards → `colors.highlight` |
| `app/(tabs)/runs.tsx`, `app/preferences.tsx`, `app/run/[id]/sub-type.tsx`, `app/shoes/defaults.tsx`, `app/shoes/past-runs.tsx`, `app/targets/edit.tsx`, `src/components/FiltersSheet.tsx`, `src/components/RunsFromPicker.tsx`, `src/components/RunCard.tsx`, `app/(tabs)/_layout.tsx` | text and icons on Tartan → `colors.onAccent` |
| `app/signup.tsx`, `app/reset-password.tsx` | success green readable on white |
| `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md` | tokens and lime rule updated |

---

### Task 1: SF Symbols and the native settings (the one build)

**Files:**
- Modify: `package.json`, `app.json`
- Create: `src/components/Icon.tsx`
- Modify: `app/(tabs)/dashboard.tsx:146-150, 160, 544`

- [ ] **Step 1: Install expo-symbols**

Run: `npx expo install expo-symbols`
Expected: `package.json` gets `"expo-symbols": "~58.0.x"`.

- [ ] **Step 2: Raise the version and switch to light in `app.json`**

`runtimeVersion` follows `appVersion`, so a native change needs a new version or the new build would accept old updates. Change:

```json
    "version": "1.1.0",
```
and
```json
    "userInterfaceStyle": "light",
```

- [ ] **Step 3: Create `src/components/Icon.tsx`**

```tsx
// SF Symbols (spec 2026-12-18 §8). Tinted like text; Android (Phase 3) will need a fallback per symbol.
import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import type { ColorValue } from 'react-native'

export type IconName = SymbolViewProps['name']

export function Icon({ name, size = 20, color, weight = 'regular' }: {
  name: IconName
  size?: number
  color: ColorValue
  weight?: SymbolViewProps['weight']
}) {
  return <SymbolView name={name} size={size} tintColor={color} weight={weight} type="monochrome" />
}
```

If `tsc` reports that `SymbolViewProps` isn't exported, read `node_modules/expo-symbols/build/index.d.ts` for the props type name and use that.

- [ ] **Step 4: Use it for the Dashboard trend arrows (proves the build)**

In `app/(tabs)/dashboard.tsx` replace the `ARROW` map (lines 146–150):

```tsx
const ARROW: Record<DeltaDir, IconName> = { up: 'arrow.up', down: 'arrow.down', flat: 'arrow.right' }
```

Replace line 160 `<Image source={ARROW[dir]} style={s.deltaIcon} />` with:

```tsx
        <Icon name={ARROW[dir]} size={11} color={colors.ink} weight="semibold" />
```

Delete the `deltaIcon` style (line 544). Add the import below the other component imports:

```tsx
import { Icon, type IconName } from '../../src/components/Icon'
```

Keep `Image` in the `react-native` import only if the file still uses it elsewhere (`grep -n "<Image" "app/(tabs)/dashboard.tsx"`).

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

---

### Task 2: Contrast self-check (failing first)

**Files:**
- Create: `src/utils/tokens.check.ts`

- [ ] **Step 1: Write the check**

```ts
// Run: node src/utils/tokens.check.ts — every text / mark pair of the light palette meets its contrast minimum.
import assert from 'node:assert/strict'
import { palette as p } from './tokens.ts'

const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// [foreground, background, minimum, what]. 4.5 = normal text, 3 = icons, chart marks, hints.
const pairs: [string, string, number, string][] = [
  [p.ink, p.card, 7, 'ink on card'],
  [p.ink, p.page, 7, 'ink on page'],
  [p.inkSecondary, p.card, 4.5, 'secondary text on card'],
  [p.inkSecondary, p.page, 4.5, 'secondary text on page'],
  [p.inkTertiary, p.card, 3, 'times and hints on card'],
  [p.runningStrong, p.card, 4.5, 'link on card'],
  [p.runningStrong, p.page, 4.5, 'link on page'],
  [p.runningStrong, p.fillSoft, 4.5, 'link on a soft tile'],
  [p.onRunning, p.runningStrong, 4.5, 'button text on Tartan'],
  [p.running, p.card, 3, 'chart mark on card'],
  [p.danger, p.card, 4.5, 'destructive text'],
  [p.success, p.card, 4.5, 'success text'],
  [p.goldText, p.goldFill, 3, 'badge icon on gold'],
]

for (const [fg, bg, min, what] of pairs) {
  const r = contrast(fg, bg)
  assert.ok(r >= min, `${what}: ${fg} on ${bg} is ${r.toFixed(2)}, needs ${min}`)
}
console.log(`tokens.check: ${pairs.length} contrast pairs pass`)
```

- [ ] **Step 2: Run it and see it fail**

Run: `node src/utils/tokens.check.ts`
Expected: FAIL. `palette` isn't exported yet (a SyntaxError about the missing export, or `Cannot read properties of undefined`).

---

### Task 3: The light palette and the remap

**Files:**
- Modify: `src/utils/tokens.ts` (the `colors` object at the top, `fonts`, `buttons`, `groupColors`, `groupLabelColors`, `badgeColors`)

- [ ] **Step 1: Replace the `colors` object (from `export const colors = {` to its `} as const`) with**

```ts
// Light Tartan palette (spec docs/superpowers/specs/2026-12-18-design-refresh-design.md §2).
// running = charts, oval, dots, bars. runningStrong = anything that is text or carries text (links,
// active tab, the main button): white on running is only 4.2:1. Checked by tokens.check.ts.
export const palette = {
  page:            '#F2F2F7',
  card:            '#FFFFFF',
  ink:             '#1C1C1E',
  inkSecondary:    '#6E6E73',
  inkTertiary:     '#8E8E93',
  inkQuaternary:   '#AEAEB2',
  separator:       '#E5E5EA',
  separatorStrong: '#D1D1D6',
  fill:            '#E3E3E8',
  fillSoft:        '#EFEFF4',
  running:         '#E2401F',
  runningStrong:   '#C8361A',
  runningSoft:     '#F08A70',
  runningPale:     '#F6C4B6',
  runningTint:     '#FBE3DC',
  onRunning:       '#FFFFFF',
  gold:            '#C99A06',
  goldFill:        '#FBF0CC',
  goldText:        '#9A7400',
  danger:          '#D70015',
  success:         '#1F7A36',
} as const

// The old dark-theme names stay so every screen keeps compiling; they now point at light roles.
// New code uses `palette` directly. The old names go screen by screen in phase 3.
export const colors = {
  bgApp:          palette.page,
  bgCard:         palette.page,        // nav bars
  bgSurface:      palette.card,        // cards
  bgElevated:     palette.fillSoft,    // tiles, pills inside cards
  bgChart:        palette.card,

  borderSubtle:   palette.separator,
  borderDefault:  palette.separator,
  borderStrong:   palette.separatorStrong,
  borderFocus:    '#C7C7CC',

  textPrimary:    palette.ink,
  textSecondary:  palette.inkSecondary,
  textMuted:      palette.inkSecondary,
  textDim:        palette.inkTertiary,
  textFaint:      palette.inkTertiary,
  textGhost:      palette.inkQuaternary,

  accent:         palette.runningStrong, // links, active tab, selected states, fills
  lime:           palette.runningStrong, // old highlight colour: outlines, highlight text, chart max bar
  highlight:      palette.card,          // former lime / lavender highlight cards are white cards now
  ink:            palette.ink,           // text on white cards
  onAccent:       palette.onRunning,     // text and icons on a Tartan fill
  accentBg:       palette.runningStrong,
  accentHover:    palette.running,
  accentDim:      palette.runningTint,
  accentMuted:    palette.runningPale,

  danger:         palette.danger,
  hrLine:         '#d74f49',   // run screen HR line stays red (spec §2)
  elevLine:       '#3bac68',   // elevation stays green

  iconGold:    '#e8a900',   // run stat icon tints: checked on white in phase 3
  iconTeal:    '#00a6b8',
  iconOrange:  '#dc6600',
  iconSky:     '#6db8e8',

  zone1: '#e8c200',   // zones keep yellow → red (Bar, 2026-12-18)
  zone2: '#e89a00',
  zone3: '#e06f00',
  zone4: '#dc4a28',
  zone5: '#d21f1f',
} as const
```

- [ ] **Step 2: System font**

Replace the `fonts` object:

```ts
// SF Pro, the iPhone system font (spec §3). Inter / JetBrains Mono were never loaded, so screens
// already fell back to it; tabular figures for numbers come with the phase 3 screen polish.
export const fonts = {
  body: 'System',
  mono: 'System',
} as const
```

- [ ] **Step 3: Buttons**

Replace the comment above `buttons` and the `primaryText` line:

```ts
// Button hierarchy: one solid Tartan primary per screen; everything else tappable is a Tartan outline.
```
```ts
  primaryText: { fontFamily: fonts.body, fontSize: 13, fontWeight: '700', color: colors.onAccent },
```

- [ ] **Step 4: Category colours**

Replace `groupColors` and `groupLabelColors` (with their comments):

```ts
// Health groups (spec §2): one colour per category, on the category name, icon and small chart.
export const groupColors = {
  heart:    '#FF2D78',
  fitness:  '#34C759',
  form:     palette.running,   // running form is running
  sleep:    '#32ADE6',
  body:     '#AF52DE',
  activity: '#5E5CE6',
} as const

// Card labels use the group colour as is on white (the dark theme blended it with lavender).
export const groupLabelColors = groupColors
```

- [ ] **Step 5: Locked badge colour**

In `badgeColors` change `locked: '#5c4b7d'` to `locked: '#C7C7CC'` and `distance: colors.accent` to `distance: palette.running`.

- [ ] **Step 6: Run the check**

Run: `node src/utils/tokens.check.ts`
Expected: `tokens.check: 13 contrast pairs pass`

- [ ] **Step 7: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors. (`groupLabelColors = groupColors` keeps the same keys, so its users still type-check.)

---

### Task 4: Former highlight cards become white cards

These cards were lime or lavender with ink text. With the remap they would turn Tartan with dark text, so they move to `colors.highlight` (white). Their ink text stays readable.

**Files:** as listed per step.

- [ ] **Step 1: Lime cards → highlight**

Change `backgroundColor: colors.lime` to `backgroundColor: colors.highlight` on exactly these lines:

| File | Line | Style |
|---|---|---|
| `app/(tabs)/dashboard.tsx` | 515 | `growthPill` |
| `app/(tabs)/dashboard.tsx` | 531 | `limeCard` |
| `app/run/[id].tsx` | 705 | `lime` |
| `app/trainee/[tid].tsx` | 131 | `lime` |
| `src/components/CompareView.tsx` | 254 | `takeaway` |
| `src/components/TargetCard.tsx` | 42 | `hero` |

In `app/(tabs)/insights.tsx:94` (`hero`) change both: `backgroundColor: colors.highlight, borderColor: colors.highlight`.

Leave these lime fills alone (Tartan is right for them): the max bars at `dashboard.tsx:97` and `trainee/[tid].tsx:85`, the tab dot in `_layout.tsx:25`, `ShoeLogo.tsx:33` (the multi-colour split), and the buttons handled in Task 5 (`newRunBtn`, `compareBtnOn`, `checkOn`, `buttons.primary`).

- [ ] **Step 2: Lavender cards → highlight**

Change `backgroundColor: colors.accent` to `backgroundColor: colors.highlight` on:

| File | Line | Style |
|---|---|---|
| `app/(tabs)/dashboard.tsx` | 507 | `weekCard` |
| `app/(tabs)/more.tsx` | 168 | `profile` |
| `app/run/[id].tsx` | 726 | `card` |
| `src/components/CompareView.tsx` | 231 | `chartCard` |

- [ ] **Step 3: More profile avatar**

`app/(tabs)/more.tsx:169`: the avatar was ink on lavender. Change `backgroundColor: colors.ink` to `backgroundColor: palette.runningTint`, and find the avatar's initials text style (`grep -n "avatar" "app/(tabs)/more.tsx"`). Set its `color` to `palette.runningStrong`. Add `palette` to the file's tokens import.

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

---

### Task 5: Text and icons on a Tartan fill turn white

**Files:** as listed.

- [ ] **Step 1: Change `colors.ink` to `colors.onAccent` on these lines**

| File | Line | Style / element |
|---|---|---|
| `app/(tabs)/dashboard.tsx` | 500 | `newRunBtnText` |
| `app/(tabs)/runs.tsx` | 387 | `sideTextOn` |
| `app/preferences.tsx` | 88 | `segTextOn` |
| `app/run/[id]/sub-type.tsx` | 292 | `segTextOn` |
| `app/run/[id]/sub-type.tsx` | 307 | `effortTextOn` |
| `app/shoes/defaults.tsx` | 72 | `tick` |
| `app/shoes/past-runs.tsx` | 72 | `tick` |
| `app/targets/edit.tsx` | 25 | inline `{ color: colors.ink }` on the selected pill |
| `src/components/FiltersSheet.tsx` | 114 | `tick` |
| `src/components/RunsFromPicker.tsx` | 38 | `textOn` |
| `src/components/RunCard.tsx` | 75 | `checkMark` |
| `app/(tabs)/_layout.tsx` | 38 | `tintColor` of the Home icon inside the filled circle |

- [ ] **Step 2: The Compare button on the Runs tab**

`app/(tabs)/runs.tsx:403` `compareBtnOn` is now Tartan. Find the icon inside it (`grep -n "compare" "app/(tabs)/runs.tsx"`; it's an `Image` of `assets/compare.png` with a `tintColor`). Make the tint `colors.onAccent` when `mode === 'compare'`, using the same condition that picks `s.compareBtnOn`.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

---

### Task 6: Hard-coded colours that assumed the dark theme

**Files:**
- Modify: `app/(tabs)/dashboard.tsx`, `src/components/TargetCard.tsx`, `app/signup.tsx:16`, `app/reset-password.tsx:63`

- [ ] **Step 1: Ink washes**

`rgba(29,23,44,…)` is the old ink (`#1d172c`) at low opacity, used for faint lines and tracks on lime cards. Replace `rgba(29,23,44,` with `rgba(28,28,30,` everywhere in `app/(tabs)/dashboard.tsx` (6 places) and `src/components/TargetCard.tsx` (1 place). The opacities stay.

Check: `grep -rn "29,23,44" app src` prints nothing.

- [ ] **Step 2: Success green**

`#4ade80` is 1.9:1 on white. In `app/signup.tsx:16` set `const MET   = palette.success`, and in `app/reset-password.tsx:63` replace `'#4ade80'` with `palette.success`. Add `palette` to both files' tokens import.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

Left on purpose for phase 3: `#3a2414` / `#ffb27a` / `#ffd0ad` in `dashboard.tsx` (shoe alert card), `rgba(10,7,20,0.7)` in `hr-zones.tsx` and `rgba(0,0,0,0.55)` in `signup.tsx` (overlays), `'#fff'` / `'#000'` (white text on red swipe actions, shadows), and `#f5eeff` on the login buttons (near-white on Tartan, still fine).

---

### Task 7: Light navigation theme and status bar

**Files:**
- Modify: `app/_layout.tsx:1-6, 22-26` and the closing of the `Stack`

- [ ] **Step 1: Imports**

```tsx
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router'
```
(replaces `import { Stack } from 'expo-router'`; expo-router 58 re-exports both from its bundled React Navigation.)

- [ ] **Step 2: Theme constant (above `export default function RootLayout`)**

```tsx
// Light navigation theme: whatever shows between screens is the page grey, not React Navigation's default.
const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.bgApp,
    card: colors.bgSurface,
    primary: colors.accent,
    text: colors.textPrimary,
    border: colors.borderSubtle,
  },
}
```

- [ ] **Step 3: Status bar and wrapper**

Change `<StatusBar style="light" />` to `<StatusBar style="dark" />`. Wrap the whole `<Stack …>…</Stack>` element in `<ThemeProvider value={navTheme}>` … `</ThemeProvider>`. `SplashGate` and `StatusBar` stay outside it.

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

---

### Task 8: Verify everything

- [ ] **Step 1: Every self-check**

Run (Git Bash): `for f in $(find src -name "*.check.ts"); do echo "== $f"; node "$f" || echo "FAILED: $f"; done`
Expected: every check passes, including the new `tokens.check.ts`. `src/utils/compare.check.ts` fails under plain node on `main` too (an import without `.ts`). Run it as `npx tsx src/utils/compare.check.ts` and expect a pass.

- [ ] **Step 2: Types and the iOS bundle**

Run: `npx tsc --noEmit` then `npx expo export --platform ios --output-dir C:/Users/bar_a/AppData/Local/Temp/claude/s/878188752769/scratchpad/ios-export`
Expected: no type errors; the export finishes with a bundle.

- [ ] **Step 3: Nothing still points at the dark palette by value**

Run: `grep -rnE "#1d172c|#271f39|#c4a3ff|#d9f879" app src`
Expected: no output.

---

### Task 9: Docs, commit split, Bar's build and device test

**Files:**
- Modify: `CLAUDE.md` (Design Tokens section; Conventions → the lime sentence), `FRONTEND_SPEC.md` (top of Design Tokens → Colors), `docs/HANDOFF.md` (new "Current task" block)

- [ ] **Step 1: CLAUDE.md**

Replace the Design Tokens section body with:

```markdown
Light Tartan palette (design refresh, spec `docs/superpowers/specs/2026-12-18-design-refresh-design.md`). Roles live in `palette` in `src/utils/tokens.ts` (contrast self-check `node src/utils/tokens.check.ts`); the old dark names in `colors` point at them until phase 3 removes them. Key values:
- Page `#F2F2F7`, cards `#FFFFFF` (flat, no shadow), ink `#1C1C1E`
- Tartan `#E2401F` for running data, the oval, dots and bars; `#C8361A` for anything that is text or carries text (links, active tab, the one main button), white text on it
- One colour per Health group (`groupColors`); gold only for earned badges and podiums
- Font: SF Pro (system). Icons: SF Symbols through `src/components/Icon.tsx` (`expo-symbols`)
```

In Conventions, replace from "lime fill marks the single most important card…" to the end of that sentence with: "importance comes from order and size: the most important card is first and has the biggest number (the lime rule ended with the design refresh)."

- [ ] **Step 2: FRONTEND_SPEC.md**

Directly under `## Design Tokens`, add:

```markdown
> **Design refresh (2026-12-18):** the colour, type and icon tables below describe the old dark theme. The current values are in `docs/superpowers/specs/2026-12-18-design-refresh-design.md` and `palette` in `src/utils/tokens.ts`. These tables are rewritten in phase 3.
```

- [ ] **Step 3: HANDOFF.md**

Add a "Current task: design refresh (RA-4), `feature/design-refresh`" block at the top of "Next session: start here". It covers: the spec and this plan; decisions (light first, tabs Home · Runs [Runs | Progress] · Health [Health | Insights] · People [Friends | Trainees] · More, Tartan, run screen layout unchanged with pace blue and zones yellow → red, SF Symbols, heatmap, chart style, one rolling-number moment); `runningStrong` added in planning for contrast; phase 1 state; what Bar must do (below).

- [ ] **Step 4: Show Bar the commit split and wait for his OK**

Proposed commits (no AI attribution line, CLAUDE.md):
1. `docs: design refresh spec and phase 1 plan (RA-4)`: the spec and this plan
2. `build: add expo-symbols, light mode, version 1.1.0 (RA-4)`: `package.json`, `package-lock.json`, `app.json`, `src/components/Icon.tsx`
3. `feat: light Tartan palette and contrast check (RA-4)`: `src/utils/tokens.ts`, `src/utils/tokens.check.ts`, `app/_layout.tsx`
4. `feat: screens follow the light palette (RA-4)`: every screen and component touched in Tasks 1 and 4–6
5. `docs: tokens and handoff for the design refresh (RA-4)`: `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`

- [ ] **Step 5: Bar builds and tests**

Native change (new package + `app.json`), so `eas update` isn't enough:

```powershell
eas build --profile preview --platform ios
```

Device checklist:
1. Every tab opens on a light grey page with white cards; no lavender or lime anywhere.
2. Dashboard: the trend arrows next to This week / Last 30 days show (SF Symbols work), the New run card's Confirm button is Tartan with white text, and the former lime cards are white.
3. Runs: Mine / Friends / Trainees switch, Select mode check circles, and the Compare button all show white on Tartan when on.
4. Run screen: the top fact card is white; the pace chart is still blue, the HR line red, zones yellow → red.
5. Health and Insights: group names in their new colours; the Insights hero card is white.
6. Login / signup (log out first): the main buttons are Tartan with white text; password rules turn green.
7. Status bar text is dark everywhere; no white or black flash when going back or logging out.
8. Anything unreadable: send a screenshot. Those go into phase 3 (screen polish) or get fixed here.
