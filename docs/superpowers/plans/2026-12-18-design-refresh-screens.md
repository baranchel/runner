# Design Refresh Phase 3 (Screens) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every screen uses one type scale, one card shape, one kind of list row and SF Symbols, and the old dark-theme names are gone from the code.

**Architecture:** One foundation task adds text styles, shapes and a few small list parts. Four screen tasks with separate file lists then move each screen onto them and off the old `colors` names. The last task deletes `colors`, so the type checker proves nothing was missed.

**Tech Stack:** React Native StyleSheet, `expo-symbols` through `src/components/Icon.tsx`. No new package, so it reaches the phone with `eas update` once the 1.2.0 build is installed.

**Spec:** `docs/superpowers/specs/2026-12-18-design-refresh-design.md` §2, §3, §4, §8, §9.

## Rules for every task
- Branch `feature/design-refresh`. **No commits, pushes, branch switches or installs.** Bar approves the split first.
- Looks only. Data, wording, order of actions, navigation, validation and accessibility labels stay, apart from the changes listed here.
- Import `palette`, `font`, `shape`, `buttons` from `src/utils/tokens.ts`. In the files you own, remove every use of `colors` and `fonts`, and every raw hex value.
- Delete styles and imports that end up unused. Keep reasons in comments, and drop mentions of lime, lavender, Inter and JetBrains Mono.
- Text that can grow (names, values) keeps `numberOfLines` or wraps; nothing gets a fixed height that would cut larger iPhone text sizes.
- Every icon-only button has an `accessibilityLabel`. Touch areas are at least 44 pt (`hitSlop` counts).
- No device is available: list in your report what only a phone can confirm.
- Check per task: `npx tsc --noEmit` clean for your files, plus the self-checks of any pure module touched.

## Not in this phase
Track oval, hatched bars, drag to read charts, heatmap, rolling numbers (phase 4). Dark mode (RA-7). New layouts for login and signup.

## How old sizes map to the new scale

| Today | New style | Use |
|---|---|---|
| 18–23, section titles | `font.section` 20 / 600 | "Recent runs", "Splits" |
| 25–28, 44, 56, hero numbers | `font.number` 28 / 600 | The number of a card. Exceptions: `font.hero` 34 / 700, for the first card on Home and the distance on the run screen |
| 14–17 | `font.body` 17, `font.bodyStrong` 17 / 600 | List rows, names, inputs |
| 12–13 | `font.support` 15 | Supporting lines, units |
| 9–11 | `font.caption` 13 | Labels, dates, hints |
| Chart axes, labels inside bars | `font.chart` 11 | Only inside charts |

Dense tables (splits, segments, compare) use `font.caption` 13 for headers and 15 for values.

**The run screen keeps its layout** (Bar, 2026-12-18): same cards, same order, same two-column grid. Its small text grows only to 13 and its stat values to 20, so nothing moves to another row.

---

### Task 1: Foundation (one person, before the others)

**Files:** Modify `src/utils/tokens.ts`, `src/utils/tokens.check.ts`; create `src/components/ui.tsx`

- [ ] **Step 1: Extend the check so it fails.** Add to `tokens.check.ts`, importing `runText` and `runTypeColor`:

```ts
// run tables: coloured numbers are text, on white cards
for (const [name, hex] of Object.entries(runText)) assert.ok(contrast(hex, p.card) >= 4.5, `runText.${name}`)
// every default run type has its own colour (they fell back to one grey before)
const typeHues = [20, 70, 120, 170, 220, 270, 320]
assert.equal(new Set(typeHues.map(runTypeColor)).size, typeHues.length, 'run types share a colour')
for (const h of typeHues) assert.match(runTypeColor(h), /^#[0-9a-f]{6}$/)
```

  `contrast` is the file's own function. Run `node src/utils/tokens.check.ts`. Expected: FAIL, `runText` is not exported.

- [ ] **Step 2: Tokens.** Add to `tokens.ts`:

```ts
const num = { fontVariant: ['tabular-nums'] as ('tabular-nums')[] }   // digits keep their width, so numbers don't jump

// Type scale (spec §3). The system font needs no fontFamily.
export const font = {
  hero:       { fontSize: 34, fontWeight: '700', color: palette.ink, ...num },
  number:     { fontSize: 28, fontWeight: '600', color: palette.ink, ...num },
  stat:       { fontSize: 20, fontWeight: '600', color: palette.ink, ...num },
  section:    { fontSize: 20, fontWeight: '600', color: palette.ink },
  body:       { fontSize: 17, color: palette.ink, ...num },
  bodyStrong: { fontSize: 17, fontWeight: '600', color: palette.ink, ...num },
  support:    { fontSize: 15, color: palette.inkSecondary, ...num },
  caption:    { fontSize: 13, color: palette.inkSecondary, ...num },
  chart:      { fontSize: 11, color: palette.inkSecondary, ...num },
  link:       { fontSize: 15, fontWeight: '600', color: palette.runningStrong },
} as const

// Shapes (spec §4): flat white cards on the grey page, no border, no shadow.
export const shape = {
  screen: { flex: 1, backgroundColor: palette.page },
  content: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  card:   { backgroundColor: palette.card, borderRadius: 14, padding: 16 },
  field:  { backgroundColor: palette.card, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, fontSize: 17, color: palette.ink },
  fieldInCard: { backgroundColor: palette.fillSoft, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, fontSize: 17, color: palette.ink },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.separatorStrong },
} as const

// Run data. *Text = coloured numbers in tables; the others fill chart shapes.
export const runColors = { hr: '#d74f49', elevation: '#3bac68', warn: '#dc6600' } as const
export const runText = { distance: palette.ink, time: palette.ink, pace: '#AD5000', hr: '#C93A34', warn: '#AD5000' } as const
```

  - `StyleSheet` can't be imported here, because the check runs in plain Node: write `height: 0.5` instead of `StyleSheet.hairlineWidth`.
  - Distance and time become ink: gold is 2.1:1 and teal 2.9:1 on white, and pace and heart rate are what the colours need to tell apart.
  - `buttons`: `primary` radius 10, padding 10 / 16, text 15 / 600; `outline` becomes a plain Tartan text button (no border, padding 6 / 0, text 15 / 600), renamed `link` / `linkText`. Keep `outline` / `outlineText` as aliases until Task 6.
  - `runTypeColor(hue)`: replace the hex table with the OKLCH formula, and delete the unused `HUE_SWATCHES`:

```ts
// oklch(0.66 0.17 hue) → hex. React Native can't read oklch().
export function runTypeColor(hue: number): string {
  const a = 0.17 * Math.cos(hue * Math.PI / 180), b = 0.17 * Math.sin(hue * Math.PI / 180)
  const l = (0.66 + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (0.66 - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (0.66 - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map(x => Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)))
  return '#' + rgb.map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')
}
```

  Expected for the default types: Race `#e75f66`, Tempo `#d27b00`, Hills `#86a000`, Easy `#00b282`, Long `#00a7d9`, Fartlek `#6b89f9`, Interval `#bf6bd2`.

- [ ] **Step 3: `src/components/ui.tsx`.** Small parts used by several screens:

```tsx
// Shared list and section parts (spec §4): iOS inset groups, section titles, check circles.
import { Children, Fragment, isValidElement, type ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { font, palette, shape } from '../utils/tokens'
import { Icon, type IconName } from './Icon'

/** Title above a card or list, with an optional link on the right. */
export function Section({ title, link, onLink }: { title: string; link?: string; onLink?: () => void }) {
  return (
    <View style={s.section}>
      <Text style={font.section} accessibilityRole="header">{title}</Text>
      {link && <TouchableOpacity onPress={onLink} hitSlop={12} accessibilityRole="button"><Text style={font.link}>{link}</Text></TouchableOpacity>}
    </View>
  )
}

/** White inset group: optional small title above, rows split by a line inset to the text, optional note below. */
export function Group({ title, note, inset = 16, children }: { title?: string; note?: string; inset?: number; children: ReactNode }) {
  const rows = Children.toArray(children)
  return (
    <View>
      {title && <Text style={s.groupTitle} accessibilityRole="header">{title}</Text>}
      <View style={s.group}>
        {rows.map((r, i) => (
          <Fragment key={isValidElement(r) ? r.key : i}>
            {i > 0 && <View style={[shape.divider, { marginLeft: inset }]} />}
            {r}
          </Fragment>
        ))}
      </View>
      {note && <Text style={s.groupNote}>{note}</Text>}
    </View>
  )
}

/** One row, 44 pt or more. tile = the white symbol on a coloured square, as in iOS Settings. */
export function Row({ label, tile, left, value, right, danger, chevron, onPress }: {
  label: string; tile?: { name: IconName; color: string }; left?: ReactNode; value?: string; right?: ReactNode
  danger?: boolean; chevron?: boolean; onPress?: () => void
}) {
  const body = (
    <>
      {tile && <View style={[s.tile, { backgroundColor: tile.color }]}><Icon name={tile.name} size={17} color={palette.card} /></View>}
      {left}
      <Text style={[font.body, s.label, danger && { color: palette.danger }]}>{label}</Text>
      {value && <Text style={[font.body, { color: palette.inkSecondary }]} numberOfLines={1}>{value}</Text>}
      {right}
      {chevron && <Chevron />}
    </>
  )
  return onPress
    ? <TouchableOpacity style={s.row} activeOpacity={0.6} onPress={onPress} accessibilityRole="button">{body}</TouchableOpacity>
    : <View style={s.row}>{body}</View>
}

export const Chevron = () => <Icon name="chevron.right" size={13} color={palette.inkQuaternary} weight="semibold" />

/** Round check, ticked or empty: selection lists, filters, bulk mode. */
export const Check = ({ on }: { on: boolean }) => (
  <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? palette.runningStrong : palette.inkQuaternary} />
)

const s = StyleSheet.create({
  section:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12 },
  group:      { backgroundColor: palette.card, borderRadius: 14, overflow: 'hidden' },
  groupTitle: { ...font.support, marginLeft: 16, marginBottom: 6 },
  groupNote:  { ...font.caption, marginHorizontal: 16, marginTop: 6 },
  row:        { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 10, paddingHorizontal: 16 },
  tile:       { width: 29, height: 29, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  label:      { flex: 1 },
})
```

- [ ] **Step 4:** Run `node src/utils/tokens.check.ts` and `npx tsc --noEmit`. Expected: both pass.

---

### Task 2: Home, Runs, Progress and shared run cards

**Owns:** `app/(tabs)/dashboard/**`, `app/(tabs)/runs/**`, `app/achievements/**`, `app/targets/**`, `src/components/{RunCard,RunPickerList,TargetCard,TargetsList,AchievementsGrid,ProgressView,ProgressBar,Badge,FiltersSheet}.tsx`

- [ ] **Order on Home** (spec §1): New run card, shoe alerts, main target, Last 30 days, This week, Recent runs. Today the target comes first.
- [ ] **New run card:** white card, no border. First line "New run" with `figure.run` in Tartan, and "1 of 3" at the right when several wait; under the name the rest of today's label in sentence case ("Suggested type", "Needs a type", "Sub-type"). Name `bodyStrong`, meta `support`, type dot + `bodyStrong`, blocks `support` in ink, reason `caption`. Confirm / Choose type is the card's one filled button; Change, Edit, Edit blocks, Skip and Set all are `link`.
- [ ] **Shoe alert:** white card, `exclamationmark.triangle.fill` in `runColors.warn`, title `bodyStrong`, text `support`, Retire as `link`, close `xmark` 13 in `inkTertiary` labelled "Dismiss". Same two texts and the same confirmation.
- [ ] **Target card:** title line with `target` in Tartan, number `hero` when it is a total, else the name `section` and `stat`. Bar in `palette.running` on `runningTint` (the oval replaces it in phase 4).
- [ ] **Last 30 days:** title "Last 30 days" as `support` / 600. Distance `number`, "vs. … prev 30 days" `caption`. The percentage sits right in `stat`. Stats in a two-column grid, not three: at 13 and 17 pt, "Faster 0:12/km" no longer fits a third of the card. Cell = label `caption`, value `bodyStrong`, arrow + change `caption`.
- [ ] **Time in zones:** title in sentence case, the type pill becomes a `link` with `chevron.up.chevron.down`. Zone number and percentage `caption` in ink; track `fillSoft`.
- [ ] **This week:** number `number` + unit `support`; `arrow.up` / `arrow.down` with the percentage and "vs. last week" as plain text, without a pill. Bars `runningPale`, today or the longest day `running`, track `fillSoft`, letters `font.chart`. Footer `caption`.
- [ ] **Recent runs:** `Section` with the link "All runs".
- [ ] **Run card:** radius 14, padding 12 / 16, gap 12. The 48 pt colour tile becomes a 10 pt type dot in front of the second line. Name `bodyStrong` one line; second line date · type · sub-type `caption`; third line distance · time · pace `support` in ink. Badge 34 stays at the right; an empty badge column no longer takes space. Selected: `Check` and a `runningTint` background instead of a border. The new-run dot (trainee) keeps `running`, with "New" added to the card's accessibility label.
- [ ] **Month header:** title `section`, numbers `caption`; the filter and zone lines align left under the title instead of right.
- [ ] **Runs chips and floating bar:** chips `fill` background, `caption` / 600 in ink, with an `xmark` icon where they can be removed; the suggested first chip `runningTint` with `runningStrong` text. Bar buttons use `buttons.primary` / `link`.
- [ ] **Filters sheet:** Run type and Sub-type as `Group` with `Row` + `Check`; Distance and Time as groups with two `fieldInCard` boxes; titles in sentence case ("Distance (km)"). Reset and Done `link`.
- [ ] **Targets and achievements:** cards `shape.card`, the main target marked "Main" in `runningStrong` rather than by a border. New / Edit target: `Group` rows and `shape.field`. Badge grid: name `caption` / 600 in ink, value `caption`. `assets/medal.png` is never tinted; podium and badge colours stay.
- [ ] **`Badge.tsx`:** only the comment changes ("Inter Bold" → rough widths that also fit SF Pro Bold). The sizes have room to spare, so the numbers stay inside the icons.
- [ ] Run the `search`, `filters`, `targets` and `achievements` checks.

### Task 3: Health, Insights, People, More and Preferences

**Owns:** `app/(tabs)/{health,people,more}/**`, `app/insight/**`, `app/insight-run/**`, `app/insights-edit.tsx`, `app/preferences.tsx`, `app/friends/**`, `app/trainee/[tid].tsx`, `src/components/{InsightsFeed,FriendsFeed,TraineesList,Person,SwipeToRemove,RunsFromPicker}.tsx`

- [ ] **Category icons.** In `src/components/groupIcons.ts`: heart `heart.fill`, fitness `lungs.fill`, form `shoeprints.fill`, sleep `bed.double.fill`, body `figure`, activity `figure.walk`, typed `Record<Group, IconName>`.
- [ ] **Health cards:** the group header becomes `Section` (title, note as `caption`); the 9 pt square goes. Card `shape.card`, padding 14; top line icon 13 in `groupColors` + label `caption` / 600 in `groupLabelColors`, sentence case; value `number` with the unit `support`; meta `caption`. Values that don't fit half a card shrink (`adjustsFontSizeToFit`, `minimumFontScale={0.7}`). Sleep colours are re-chosen as four steps of sky that are visible on white: awake `palette.separatorStrong`, REM `#A6D8F5`, core `#32ADE6`, deep `#0B6E99`.
- [ ] **Metric detail and running insight:** stat tiles `shape.card` with `stat` numbers; readings as a `Group`; the explanation card `support`. No all-caps labels.
- [ ] **Insights feed:** white cards without borders; the first card has `section` for its headline, the others `bodyStrong`; eyebrow and sparkline in the category's colour (running insights `runningStrong`), meaning `support`, guideline `caption`, `Chevron` at the right. Wording from `phrases.ts` is untouched; if the eyebrow arrives in capitals from there, leave the text.
- [ ] **More:** `Group` + `Row`. Zones `heart.text.square.fill` on `groupColors.heart`, My shoes `shoe.fill` on `running`, Preferences `slider.horizontal.3` on `inkSecondary`; Apple Health keeps its own picture, 29 pt; Log out plain ink without an icon; Delete account `danger` without an icon. Titles in sentence case. Profile card: avatar 56, name `section`, username `support`, `Chevron`.
- [ ] **Preferences:** `Group` with `Row` and `Segmented` at the right; its notes as the group's `note`.
- [ ] **Edit metrics:** `line.3.horizontal` as the handle, `Switch` in `running`, hint "Hold the handle and drag to reorder. Switch off to hide."
- [ ] **People:** feed card: person row, then distance `stat` with time and pace `support`; kudos as `hand.thumbsup` / `hand.thumbsup.fill` + the same words as today. News rows: `runningTint` background instead of an outline. Friends page: titles in sentence case ("Waiting for you", "Sent", "Your coach", "Your friends"), people in `Group`s, one filled button per card, Decline and Cancel as `link`.
- [ ] **Trainees and trainee page:** row km `bodyStrong`, "3 runs this week" `caption`; cards as on Home, the tallest week `running`, the others `runningPale`.
- [ ] **Person row:** avatar 40, name `bodyStrong`, second line `caption`.
- [ ] Run the `summary`, `rules`, `phrases`, `friends` and `coach` checks.

### Task 4: Forms, shoes and signing in

**Owns:** `app/{personal-info,hr-zones,health-access,login,signup,forgot-password,reset-password,auth-callback}.tsx`, `app/shoes/**`, `src/components/{ShoeCard,ShoeLogo,ListPicker}.tsx`

- [ ] **Personal info:** groups "Name", "About you" and "Heart and fitness". Fields are rows: label left, input right-aligned, unit in `inkSecondary`. Required fields keep the red star. The hand-made Sex list becomes the native pull-down `MenuView` (`@expo/ui/community/menu`) with the current choice ticked; date of birth shows its value and opens the wheel under the row. Icons `calendar` and `chevron.up.chevron.down`. Same validation, notes and errors (`caption`, errors in `danger`).
- [ ] **HR zones:** method cards as `Group` rows with `Check`; numbers `body`, steppers 44 pt; the confirmation veil becomes `rgba(0,0,0,0.4)`, as in the signup hint.
- [ ] **Shoes:** cards `shape.card`; wear bar `running`, `runColors.warn` from 90 %, track `fillSoft`; the warning tag `runText.warn` text on its light tint. Add / Edit shoe and the run lists use `Group`, `Row` and `Check`. Shoe page stats `stat` + `caption`. Links in sentence case.
- [ ] **Connect Apple Health and the auth screens:** tokens only, same layout: `shape.field`, `buttons.primary` at 50 pt high, text from the scale, `info.circle`, `eye` / `eye.slash`, `checkmark`, `xmark`. White text on buttons comes from `palette.onRunning`. `google-icon.png`, `runner.png` and the Apple button stay as they are.
- [ ] Run the `shoes`, `profile`, `zones` and `authErrors` checks.

### Task 5: Run screens, compare and charts

**Owns:** `app/run/**`, `app/compare/**`, `app/friend-run/**`, `app/trainee/[tid]/run/**`, `src/run/RunSource.tsx`, `src/components/{CompareView,SplitsTable,SegmentsTable,Chart,MapPlaceholder}.tsx`

- [ ] **Layout stays** (see above). Only these change:
  - Stat icons become symbols in `inkSecondary`, 14 pt: distance `ruler`, time `stopwatch`, pace `speedometer`, heart rate `heart`, elevation `mountain.2`, calories `flame`, weather `cloud.sun`; cadence `metronome` and stride `shoeprints.fill` (today they borrow the pace and distance icons).
  - Labels `caption` in sentence case, values `stat`, distance `hero`. Cards radius 14, no borders. The date is no longer in capitals.
  - Type pill: ink text on a light tint of the type colour, with the coloured dot and `chevron.down`. The coloured text was under 4.5:1 for six of the seven types.
  - Sub-type and shoe pills: white, ink text, `chevron.down`.
  - Top fact: white card, `bolt.fill` in `running`; every fact ends with `Chevron`.
- [ ] **Colours that stay:** pace chart blues, HR line red (`runColors.hr`), elevation green (`runColors.elevation`), zones yellow → red. In Splits and Segments, pace uses `runText.pace` and heart rate `runText.hr`; distance and time are ink.
- [ ] **Chart.tsx:** only names move to `palette` / `runColors`; bubbles that show a value become ink with white text; axis text `font.chart`. New shapes and drag to read come in phase 4.
- [ ] **Segments pills and sub-type chips:** `fill` background, chosen `runningStrong` with white text. Inputs `fieldInCard`.
- [ ] **Compare:** "Run A" / "Run B" in sentence case, better value in `runningStrong` / 600, close button `xmark`. Edit run sheet: `Group` rows; Cancel and Save as `link`.
- [ ] **Friend's run:** same cards as the run screen; the type name in ink behind a coloured dot.
- [ ] Run the `runinsights`, `subtypes`, `segFilter`, `step` and `zones` checks.

### Task 6: Remove the old names, then verify

- [ ] **Step 1:** Delete `colors`, `fonts`, `spacing`, `buttons.outline` / `outlineText` from `tokens.ts`; move what is left (`app/_layout.tsx`, `headers.ts`, `(tabs)/_layout.tsx`, zones, badges) to `palette`. `npx tsc --noEmit` lists any screen that was missed.
- [ ] **Step 2:** Delete the PNGs nothing uses any more: `calendar, calories, counter, delete, distance, down-arrow, edit, elevation, heart-rate, hide-password, hint, logout, pace, shoe, show-password, straight-arrow, time, up-arrow, weather`. Check each name with `grep -rn "<name>.png" app src` first. `icon, runner, medal, apple-health, google-icon`, `badges/` and `brand-logos/` stay.
- [ ] **Step 3:** These searches in `app` and `src` find nothing: `fontSize: (9|10)\b`, `'#[0-9a-fA-F]{6}'` in `.tsx` files other than `Chart.tsx`, `toUpperCase()` outside initials and `REM`, `textTransform`, `fonts\.`, `[^a-zA-Z]colors\.`.
- [ ] **Step 4:** All `*.check.ts` (except `compare.check.ts`, which failed before this branch), `npx tsc --noEmit`, `npx expo export --platform ios`.
- [ ] **Step 5:** Two reviews: first against this plan and the spec, then for code quality. Fix and review again.
- [ ] **Step 6: Docs.** `FRONTEND_SPEC.md`: replace the old colour, type and icon tables with the new ones and correct the screen sections. `CLAUDE.md`: Design Tokens (`font`, `shape`, `ui.tsx`) and the run type colour line. `architecture.md` and `docs/HANDOFF.md`.
- [ ] **Step 7:** Show Bar the commit split and wait for his OK:
  1. `docs: phase 3 plan, screens (RA-4)`
  2. `feat: type scale, card shapes and run type colours (RA-4)` — Task 1
  3. `feat: Home, Runs and Progress in the new style (RA-4)`
  4. `feat: Health, People and More in the new style (RA-4)`
  5. `feat: forms, shoes and sign-in in the new style (RA-4)`
  6. `feat: run screens and compare in the new style (RA-4)`
  7. `refactor: remove the dark theme names and old icons (RA-4)`
  8. `docs: new tokens and screens (RA-4)`
- [ ] **Step 8: Phone.** `eas update --branch preview --environment preview`, then:
  1. Each tab: readable text, nothing cut off, cards lined up 16 pt from the edges.
  2. Run types show seven different colours.
  3. The run screen has the same order as before and no value wraps.
  4. Settings → Display → Text Size two steps up: Home, a run and Personal info still work.
  5. Personal info, New target, Add shoe, Filters and Edit run save as before.

**Order:** Task 1 first. Tasks 2–5 own separate files and can run at the same time. Task 6 last.
