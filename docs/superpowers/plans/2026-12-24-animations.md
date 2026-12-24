# Four Animations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Subagents: Sonnet or better, never Haiku.

**Goal:** A new badge springs in, the podium rises with the run's details on its steps, the big initials shrink into the bar, and the share choices are cards to swipe through.

**Architecture:** Times, heights, the tilt and the order of pictures are pure functions in `src/utils/motion.ts`. What plays once uses Reanimated `entering` animations (`src/components/Pop.tsx`), which Reduce Motion skips by itself. What follows the finger reads a scroll position on the UI thread.

**Tech Stack:** Expo 58 / React Native 0.88, react-native-reanimated 4.7. No new package, no Supabase migration, no new build: `eas update` to 1.5.0.

**Spec:** `docs/superpowers/specs/2026-12-24-animations-design.md`

**Tested while planning (scratch copy, 2026-12-24):** with every code change below, `npx tsc --noEmit` is clean, all 35 self-checks pass (one new) and the iOS bundle builds. All six patches apply to this branch. **Not tested:** nothing has run on a phone, so how it looks and feels, and the timings, are still to be seen.

**Rules for this branch**
- Branch `feature/animations`. Nothing is committed until Bar has seen each commit's files and message and said OK (Task 7). No AI attribution in commit messages. No push without Bar.
- The patches named below were applied on 2026-12-24 and then deleted. **The code in the repo is the truth:** after the review it got what the blocks below don't show: share pictures in two lines (a slow map doesn't hold up Sticker and Numbers), cards that always end on a card (`stopped()`), the tallest bar height for the profile header, a long podium period that shrinks to fit, and a VoiceOver label on More.
- Native code and `version` in `app.json` stay as they are, or the update won't reach 1.5.0.

## Files

| File | What it is for |
|---|---|
| `src/utils/motion.ts` (+ check, new) | times, step heights, confetti places, tilt, which picture next |
| `src/components/Pop.tsx` (new) | the animations that play once |
| `app/achievements/new.tsx` | badge moment |
| `app/achievements/[key].tsx` | podium |
| `src/components/Person.tsx` | `usePersonScroll()`, the shrinking `PersonTop` |
| `app/person/[id].tsx`, `app/trainee/[tid].tsx`, `app/(tabs)/more/` | use it |
| `app/run/[id]/share.tsx` | cards instead of one preview |

Task 1 comes first. Tasks 2 to 5 don't touch each other's files.

---

### Task 1: Times, places and the animations that play once

- [x] **Step 1: Apply the patch**

```bash
git apply docs/superpowers/plans/2026-12-24-animations-drafts/1-motion.patch
```

```diff
diff --git a/src/components/Pop.tsx b/src/components/Pop.tsx
new file mode 100644
index 0000000..70aa36f
--- /dev/null
+++ b/src/components/Pop.tsx
@@ -0,0 +1,51 @@
+// What an achievement does when it appears (spec 2026-12-24-animations). These are Reanimated `entering` animations:
+// they play once, when the view is first shown. With Reduce Motion iOS shows the view as its style says, straight away.
+import { StyleSheet, View } from 'react-native'
+import Animated, { Easing, FadeIn, FadeInDown, Keyframe } from 'react-native-reanimated'
+import { confetti, HOP, STEP_MS } from '../utils/motion'
+import { palette } from '../utils/tokens'
+
+const out = Easing.out(Easing.cubic)
+
+/** A badge springs in: small and turned, a little too big, then right. */
+export const popIn = (delay: number) => new Keyframe({
+  0:   { opacity: 0, transform: [{ scale: 0.2 }, { rotate: '-14deg' }] },
+  55:  { opacity: 1, transform: [{ scale: 1.1 }, { rotate: '4deg' }], easing: out },
+  78:  { opacity: 1, transform: [{ scale: 0.97 }, { rotate: '-1deg' }] },
+  100: { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
+}).duration(750).delay(delay)
+
+/** A line of text comes up. */
+export const lineIn = (delay: number) => FadeInDown.duration(350).delay(delay)
+/** Text on a podium step. */
+export const textIn = (delay: number) => FadeIn.duration(300).delay(delay)
+
+/** A podium step rises from the floor and hops. The step is HOP taller than it looks, so the floor stays covered. */
+export const riseIn = (height: number, delay: number) => new Keyframe({
+  0:   { transform: [{ translateY: height }] },
+  70:  { transform: [{ translateY: -HOP }], easing: out },
+  100: { transform: [{ translateY: 0 }] },
+}).duration(STEP_MS).delay(delay)
+
+const COLORS = [palette.running, palette.runningSoft, palette.gold, palette.runningPale]
+const PIECES = confetti(22)
+
+/** For a new 1st place. Lies over the badge, takes no touches; each piece ends invisible, as its style is. */
+export function Confetti({ delay }: { delay: number }) {
+  return (
+    <View style={[StyleSheet.absoluteFill, s.middle]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
+      {PIECES.map((p, i) => (
+        <Animated.View key={i} style={[s.piece, { backgroundColor: COLORS[p.color % COLORS.length] }]} entering={new Keyframe({
+          0:   { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
+          15:  { opacity: 1, transform: [{ translateX: p.x * 0.4 }, { translateY: p.y * 0.4 }, { rotate: `${p.turn * 0.3}deg` }] },
+          100: { opacity: 0, transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.turn}deg` }], easing: out },
+        }).duration(1100).delay(delay)} />
+      ))}
+    </View>
+  )
+}
+
+const s = StyleSheet.create({
+  middle: { alignItems: 'center', justifyContent: 'center' },
+  piece:  { position: 'absolute', width: 7, height: 11, borderRadius: 2, opacity: 0 },
+})
diff --git a/src/utils/motion.check.ts b/src/utils/motion.check.ts
new file mode 100644
index 0000000..073fef6
--- /dev/null
+++ b/src/utils/motion.check.ts
@@ -0,0 +1,37 @@
+// Run: node src/utils/motion.check.ts
+import assert from 'node:assert/strict'
+import { confetti, nextToMake, STEP_AT, STEP_H, stepHeight, tilt } from './motion.ts'
+
+// podium: gold is the tallest and the last to rise
+assert.ok(STEP_H[1] > STEP_H[2] && STEP_H[2] > STEP_H[3], 'heights follow the places')
+assert.ok(STEP_AT[3] < STEP_AT[2] && STEP_AT[2] < STEP_AT[1], 'bronze, silver, gold')
+assert.equal(stepHeight(1, 1), 172)
+assert.equal(stepHeight(3, 0.8), 116, 'small text keeps the height')
+assert.equal(stepHeight(3, 1.2), 139)
+assert.equal(stepHeight(3, 3), stepHeight(3, 1.3), 'stops growing at 1.3')
+
+// confetti: the same every time, all round, never too far
+const bits = confetti(22)
+assert.equal(bits.length, 22)
+assert.deepEqual(bits, confetti(22))
+assert.ok(bits.some(b => b.x < -50) && bits.some(b => b.x > 50) && bits.some(b => b.y < -30) && bits.some(b => b.y > 60), 'flies to all sides')
+assert.ok(bits.every(b => Math.hypot(b.x, b.y) < 200))
+
+// share cards
+assert.deepEqual(tilt(0), { turn: 0, down: 0, scale: 1 }, 'the middle card is straight')
+assert.equal(tilt(1).turn, 8)
+assert.equal(tilt(-1).turn, -8)
+assert.equal(tilt(3).turn, 8, 'far cards turn no further')
+assert.equal(tilt(1).scale, tilt(-1).scale)
+assert.ok(tilt(1).scale < 1 && tilt(1).down > 0)
+
+// which picture next: the chosen card, then right, then left; Video uses the Map picture
+const map = {}, sticker = {}, numbers = {}, cards = [map, sticker, numbers, map]
+assert.equal(nextToMake(0, cards, new Set()), map)
+assert.equal(nextToMake(0, cards, new Set([map])), sticker)
+assert.equal(nextToMake(0, cards, new Set([map, sticker])), null, 'not further than the neighbours')
+assert.equal(nextToMake(1, cards, new Set([sticker])), numbers)
+assert.equal(nextToMake(1, cards, new Set([sticker, numbers])), map)
+assert.equal(nextToMake(3, cards, new Set([map])), numbers)
+assert.equal(nextToMake(2, [null, null, numbers, null], new Set([numbers])), null, 'a run without a route')
+console.log('motion.check: all passed')
diff --git a/src/utils/motion.ts b/src/utils/motion.ts
new file mode 100644
index 0000000..6f7b644
--- /dev/null
+++ b/src/utils/motion.ts
@@ -0,0 +1,39 @@
+// When, how far and in which order things move. Spec 2026-12-24-animations. Pure. Check: node src/utils/motion.check.ts
+
+/** iOS slides a new page in first; what plays on it waits for that. */
+export const PAGE_IN = 350
+
+// Podium: bronze, silver, gold (ms after PAGE_IN)
+export type PlaceNo = 1 | 2 | 3
+export const STEP_H = { 1: 172, 2: 140, 3: 116 } as const
+export const STEP_AT = { 1: 450, 2: 200, 3: 0 } as const
+export const STEP_MS = 550
+export const BADGE_AFTER = 300
+export const TEXT_AFTER = 400
+export const HOP = 6              // how far a step goes over its height
+export const LARGEST_TEXT = 1.3   // text on the steps grows up to here, and the steps with it
+export const textScale = (fontScale: number): number => Math.min(LARGEST_TEXT, Math.max(1, fontScale))
+export const stepHeight = (place: PlaceNo, fontScale: number): number => Math.round(STEP_H[place] * textScale(fontScale))
+
+/** Where each piece ends (points from the middle of the badge), its turn in degrees and its colour number. */
+export interface Piece { x: number; y: number; turn: number; color: number }
+export const confetti = (n: number): Piece[] => Array.from({ length: n }, (_, i) => {
+  const angle = i / n * 2 * Math.PI, far = 95 + (i * 37) % 50   // uneven, but the same every time
+  return { x: Math.round(Math.cos(angle) * far), y: Math.round(Math.sin(angle) * far + 40), turn: i * 47 % 360, color: i }
+})
+
+/** A share card `away` cards from the middle (negative = left). */
+export function tilt(away: number): { turn: number; down: number; scale: number } {
+  'worklet'
+  const a = Math.max(-1, Math.min(1, away)), far = Math.abs(a)
+  return { turn: a * 8, down: far * 14, scale: 1 - far * 0.07 }
+}
+
+/** The next picture to make: the chosen card's, then its neighbours'. null = nothing to do. */
+export function nextToMake<T>(at: number, cards: readonly (T | null)[], made: { has(t: T): boolean }): T | null {
+  for (const i of [at, at + 1, at - 1]) {
+    const t = cards[i]
+    if (t != null && !made.has(t)) return t
+  }
+  return null
+}
```

- [x] **Step 2: Run the check**

```bash
node src/utils/motion.check.ts
```

Expected: `motion.check: all passed`

- [x] **Step 3: Typecheck**

```bash
npx tsc --noEmit
```

Expected: no output.

---

### Task 2: New badge

The first screen waits `PAGE_IN` (350 ms), because iOS is still sliding the page up. `key={i}` makes Continue play it again. The buttons are outside the animated part, so they work at once.

- [x] **Step 1: Apply the patch**

```bash
git apply docs/superpowers/plans/2026-12-24-animations-drafts/2-badge.patch
```

```diff
diff --git a/app/achievements/new.tsx b/app/achievements/new.tsx
index 0966493..6bdb4fa 100644
--- a/app/achievements/new.tsx
+++ b/app/achievements/new.tsx
@@ -1,19 +1,22 @@
 // RA-37 + RA-23: the full-screen moment. Reached targets first, one screen each; then the badges: 1–2 = one screen each,
 // more = one summary. Opened by app/(tabs)/_layout.tsx.
 import { useEffect, useState } from 'react'
-import { Image, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
+import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
 import { useRouter } from 'expo-router'
+import Animated from 'react-native-reanimated'
 import { useSafeAreaInsets } from 'react-native-safe-area-context'
 import { badgeOf } from '../../src/achievements/badges'
 import type { Moment, NewsItem, TargetNews } from '../../src/achievements/news'
 import { useAchievements, useNews } from '../../src/achievements/useAchievements'
 import { momentText } from '../../src/achievements/words'
 import { Badge } from '../../src/components/Badge'
+import { Confetti, lineIn, popIn } from '../../src/components/Pop'
 import { useUnits } from '../../src/store/useProfileStore'
 import { useRunStore } from '../../src/store/useRunStore'
 import { useTargetStore } from '../../src/store/useTargetStore'
 import { nameOf } from '../../src/targets/words'
 import { fmtDate, fmtDistance } from '../../src/utils/format'
+import { PAGE_IN } from '../../src/utils/motion'
 import { buttons, font, shape } from '../../src/utils/tokens'
 
 type Step = { target: TargetNews } | { item: NewsItem } | { sum: Extract<Moment, { kind: 'sum' }> }
@@ -60,19 +63,23 @@ export default function NewAchievements() {
   const next = () => (i + 1 < steps.length ? setI(i + 1) : close())
 
   const title = target ? 'Target reached' : item ? `New ${item.kind === 'new' ? 'badge' : 'best'}: ${badges[0]?.name}` : `You earned ${sum?.count ?? 0} achievements`
+  const start = i === 0 ? PAGE_IN : 0   // Continue changes the step on the same page
+  const line = (n: number) => lineIn(start + 450 + n * 100)
   const button = target ? 'See your targets' : item ? (badges[0]?.family === 'total' ? 'See the badge' : 'See the podium') : run ? 'See them on the run' : 'See all achievements'
 
   return (
     <View style={[shape.screen, s.screen, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 }]}>
-      <View style={s.mid}>
+      {/* key: every step plays its own animation */}
+      <View key={i} style={s.mid}>
         <View style={s.fan}>
-          {target && <Image source={require('../../assets/medal.png')} style={{ width: size, height: size }} />}
-          {badges.map(b => <Badge key={b.key} badge={b} size={item ? size : size * 0.55} />)}
+          {item?.kind === 'best' && <Confetti delay={start + 300} />}
+          {target && <Animated.Image entering={popIn(start)} source={require('../../assets/medal.png')} style={{ width: size, height: size }} />}
+          {badges.map((b, n) => <Animated.View key={b.key} entering={popIn(start + n * 120)}><Badge badge={b} size={item ? size : size * 0.55} /></Animated.View>)}
         </View>
-        <Text style={[font.number, s.center]}>{title}</Text>
-        {target && goal && <Text style={[font.support, s.center]}>{nameOf(goal, units.dist, goal.kind === 'run' ? undefined : target.from)}</Text>}
-        {item && byKey[item.key] && <Text style={[font.support, s.center]}>{momentText(byKey[item.key], units.dist)}</Text>}
-        {run && <Text style={[font.caption, s.center]}>{run.name} · {fmtDate(run.date)} · {fmtDistance(run.distanceKm, units.dist)}</Text>}
+        <Animated.Text entering={line(0)} style={[font.number, s.center]}>{title}</Animated.Text>
+        {target && goal && <Animated.Text entering={line(1)} style={[font.support, s.center]}>{nameOf(goal, units.dist, goal.kind === 'run' ? undefined : target.from)}</Animated.Text>}
+        {item && byKey[item.key] && <Animated.Text entering={line(1)} style={[font.support, s.center]}>{momentText(byKey[item.key], units.dist)}</Animated.Text>}
+        {run && <Animated.Text entering={line(2)} style={[font.caption, s.center]}>{run.name} · {fmtDate(run.date)} · {fmtDistance(run.distanceKm, units.dist)}</Animated.Text>}
       </View>
       <TouchableOpacity style={[buttons.primary, s.btn]} activeOpacity={0.82} onPress={see}>
         <Text style={buttons.primaryText}>{button}</Text>
```

- [x] **Step 2: Typecheck**

```bash
npx tsc --noEmit
```

Expected: no output.

---

### Task 3: Podium

A step comes up behind the lower edge of a window that cuts it off. It is 6 points taller than it looks, so the hop never shows a gap at the floor.

- [x] **Step 1: Apply the patch**

```bash
git apply docs/superpowers/plans/2026-12-24-animations-drafts/3-podium.patch
```

```diff
diff --git a/app/achievements/[key].tsx b/app/achievements/[key].tsx
index ac6847a..11f7233 100644
--- a/app/achievements/[key].tsx
+++ b/app/achievements/[key].tsx
@@ -1,20 +1,23 @@
 // RA-37: one badge — its value and the gold / silver / bronze podium. Each place opens its run (or the runs of its period).
-import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
+import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
+import Animated from 'react-native-reanimated'
 import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
 import type { Place, Standing } from '../../src/achievements/badges'
 import { useAchievements } from '../../src/achievements/useAchievements'
 import { fmtValue, periodText, progressText, underText } from '../../src/achievements/words'
 import { Badge, familyColor, placeColor } from '../../src/components/Badge'
+import { popIn, riseIn, textIn } from '../../src/components/Pop'
 import { ProgressBar } from '../../src/components/ProgressBar'
 import { Chevron } from '../../src/components/ui'
 import { useUnits } from '../../src/store/useProfileStore'
 import { useRunStore } from '../../src/store/useRunStore'
 import { fmtDateFull } from '../../src/utils/format'
+import { BADGE_AFTER, HOP, LARGEST_TEXT, PAGE_IN, STEP_AT, stepHeight, TEXT_AFTER } from '../../src/utils/motion'
 import { font, palette, shape } from '../../src/utils/tokens'
 import type { DistUnit } from '../../src/utils/units'
 
 const COLUMNS = [2, 1, 3] as const            // silver, gold, bronze from left to right
-const HEIGHT = { 1: 120, 2: 84, 3: 60 } as const
+const BADGE = 64
 
 export default function BadgePage() {
   const { key } = useLocalSearchParams<{ key: string }>()
@@ -58,9 +61,11 @@ export default function BadgePage() {
   )
 }
 
+// Each step holds its place, value and run. It rises once, when the page opens; the page stays below a run opened from it.
 function Podium({ st, unit }: { st: Standing; unit: DistUnit }) {
   const router = useRouter()
   const runs = useRunStore(s => s.runs)
+  const { fontScale } = useWindowDimensions()
   const open = (p: Place) => ('runId' in p
     ? router.push(`/run/${p.runId}`)
     : router.push({ pathname: '/achievements/runs', params: { from: p.from, to: p.to } }))
@@ -70,17 +75,20 @@ function Podium({ st, unit }: { st: Standing; unit: DistUnit }) {
       {COLUMNS.map(n => {
         const p: Place | undefined = st.podium[n - 1]
         const run = p && 'runId' in p ? runs.find(r => r.id === p.runId) : undefined
+        const height = stepHeight(n, fontScale), at = PAGE_IN + STEP_AT[n]
         return (
           <TouchableOpacity key={n} style={[s.col, !p && { opacity: 0.45 }]} disabled={!p} activeOpacity={0.7} onPress={() => p && open(p)}>
-            <View style={s.stand}>
-              <Badge badge={st.badge} size={64} locked={!p} color={placeColor(n)} />
-              <View style={[s.step, { height: HEIGHT[n] }]}>
-                <Text style={[font.number, { fontWeight: '700', color: p ? palette.ink : palette.inkTertiary }]}>{n}</Text>
-              </View>
+            <Animated.View entering={popIn(at + BADGE_AFTER)}><Badge badge={st.badge} size={BADGE} locked={!p} color={placeColor(n)} /></Animated.View>
+            <View style={[s.window, { height: height + HOP }]}>
+              <Animated.View entering={riseIn(height, at)} style={[s.step, { height: height + HOP }]}>
+                <Text style={[font.number, s.place, { color: p ? palette.ink : palette.inkTertiary }]} maxFontSizeMultiplier={LARGEST_TEXT}>{n}</Text>
+                <Animated.View entering={textIn(at + TEXT_AFTER)} style={s.about}>
+                  <Text style={[font.support, s.amount]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={LARGEST_TEXT}>{p ? fmtValue(st.badge, p.value, unit) : '—'}</Text>
+                  {p && <Text style={[font.caption, s.center]} numberOfLines={run ? 1 : 2} maxFontSizeMultiplier={LARGEST_TEXT}>{'runId' in p ? run?.name : periodText(p)}</Text>}
+                  {run && <Text style={[font.caption, s.center]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={LARGEST_TEXT}>{fmtDateFull(run.date)}</Text>}
+                </Animated.View>
+              </Animated.View>
             </View>
-            <Text style={[font.support, s.time]}>{p ? fmtValue(st.badge, p.value, unit) : '—'}</Text>
-            {p && <Text style={[font.caption, s.center]} numberOfLines={3}>{'runId' in p ? run?.name : periodText(p)}</Text>}
-            {run && <Text style={[font.caption, s.center]}>{fmtDateFull(run.date)}</Text>}
           </TouchableOpacity>
         )
       })}
@@ -93,11 +101,13 @@ const s = StyleSheet.create({
   hero:     { alignItems: 'center', gap: 6, marginTop: 10, marginBottom: 16 },
   name:     { marginTop: 12 },
   value:    { textAlign: 'center' },
-  podium:   { flexDirection: 'row', gap: 8 },
-  col:      { flex: 1, alignItems: 'center', gap: 4 },
-  stand:    { height: 190, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' },  // badge 64 + tallest step 120: all on one floor
-  step:     { alignSelf: 'stretch', backgroundColor: palette.card, borderRadius: 14, alignItems: 'center', paddingTop: 8, marginTop: 6 },
-  time:     { fontWeight: '600', color: palette.ink, marginTop: 6 },
+  podium:   { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },   // all on one floor
+  col:      { flex: 1, alignItems: 'center' },
+  window:   { alignSelf: 'stretch', overflow: 'hidden', borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },   // the step comes up behind its lower edge
+  step:     { position: 'absolute', top: HOP, left: 0, right: 0, backgroundColor: palette.card, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: 'center', paddingTop: 8, paddingHorizontal: 6 },
+  place:    { fontWeight: '700' },
+  about:    { alignSelf: 'stretch', alignItems: 'center', gap: 1 },
+  amount:   { fontWeight: '600', color: palette.ink },
   center:   { textAlign: 'center' },
   now:      { ...shape.card, gap: 10 },
   first:    { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12 },
```

- [x] **Step 2: Typecheck**

```bash
npx tsc --noEmit
```

Expected: no output.

---

### Task 4: Profile header

The list rests at minus the bar's height, so `y` is the scroll position plus that. The circle shrinks towards its lower edge while the page moves up, so it seems to stay below the bar. More changes its layout: no profile card and no large title.

- [x] **Step 1: Apply the patch**

```bash
git apply docs/superpowers/plans/2026-12-24-animations-drafts/4-header.patch
```

```diff
diff --git a/app/(tabs)/more/_layout.tsx b/app/(tabs)/more/_layout.tsx
index a413d26..7a79807 100644
--- a/app/(tabs)/more/_layout.tsx
+++ b/app/(tabs)/more/_layout.tsx
@@ -1,11 +1,11 @@
 // One native stack per tab: its own bar, and pushed pages open over the tab bar.
 import { Stack } from 'expo-router'
-import { largeHeader } from '../../../src/components/headers'
+import { pageHeader } from '../../../src/components/headers'
 
 export default function Layout() {
   return (
-    <Stack screenOptions={largeHeader}>
-      <Stack.Screen name="index" options={{ title: 'More' }} />
+    <Stack screenOptions={pageHeader}>
+      <Stack.Screen name="index" options={{ title: '' }} />
     </Stack>
   )
 }
diff --git a/app/(tabs)/more/index.tsx b/app/(tabs)/more/index.tsx
index c95ecef..394f94e 100644
--- a/app/(tabs)/more/index.tsx
+++ b/app/(tabs)/more/index.tsx
@@ -1,14 +1,16 @@
-// More tab (replaces "You"): profile card + grouped settings rows.
+// More tab: the user's big initials and name on top, then grouped settings rows.
 import { useCallback, useState } from 'react'
-import { Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
-import { useFocusEffect, useRouter } from 'expo-router'
+import { Alert, Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
+import { Stack, useFocusEffect, useRouter } from 'expo-router'
+import Animated from 'react-native-reanimated'
 import { expo } from '../../../app.json'
 import { signOut, deleteAccount } from '../../../src/api/auth'
 import { clearAll, pendingCount } from '../../../src/db/queries'
 import { syncNow } from '../../../src/db/sync'
 import { needsHealthPrompt } from '../../../src/healthkit/permissions'
 import { useProfileStore, useUnits } from '../../../src/store/useProfileStore'
-import { Chevron, Group, Row } from '../../../src/components/ui'
+import { PersonTop, usePersonScroll } from '../../../src/components/Person'
+import { Group, Row } from '../../../src/components/ui'
 import { buttons, font, groupColors, palette, shape } from '../../../src/utils/tokens'
 
 const { version } = expo
@@ -18,7 +20,8 @@ export default function More() {
   const profile = useProfileStore(s => s.profile)
   const units = useUnits()
   const name = [profile?.first_name, profile?.last_name].map(n => n?.trim()).filter(Boolean).join(' ')
-  const initials = [profile?.first_name, profile?.last_name].map(n => n?.trim()[0] ?? '').join('').toUpperCase()
+  const { onScroll, scrolled, under } = usePersonScroll()
+  const openInfo = () => router.push({ pathname: '/personal-info', params: { mode: 'edit' } })
 
   const [error,      setError]      = useState<string | null>(null)
   const [confirming, setConfirming] = useState(false)
@@ -68,18 +71,17 @@ export default function More() {
     'New runs are imported when you open the app or pull down on Runs.')
 
   return (
-    // the large title "More" comes from the tab's stack (_layout.tsx)
-    <ScrollView contentInsetAdjustmentBehavior="automatic" style={s.safe} contentContainerStyle={s.content}>
-      <TouchableOpacity style={s.profile} activeOpacity={0.85}
-        onPress={() => router.push({ pathname: '/personal-info', params: { mode: 'edit' } })}>
-        <View style={s.avatar}><Text style={s.avatarText}>{initials || '?'}</Text></View>
-        <View style={{ flex: 1 }}>
-          <Text style={font.section} numberOfLines={1}>{name || 'Your profile'}</Text>
-          <Text style={font.support} numberOfLines={1}>{profile?.username ? `@${profile.username} · ` : ''}Personal info</Text>
-        </View>
-        <Chevron />
+    <>
+    <Stack.Screen options={{ title: under ? name || 'Your profile' : '' }} />
+    <Animated.ScrollView onScroll={onScroll} contentInsetAdjustmentBehavior="automatic" style={s.safe} contentContainerStyle={s.content}>
+      <TouchableOpacity activeOpacity={0.85} onPress={openInfo} accessibilityRole="button" accessibilityHint="Opens Personal info">
+        <PersonTop name={name} username={profile?.username ?? undefined} scrolled={scrolled} />
       </TouchableOpacity>
 
+      <Group>
+        <Row label="Personal info" tile={{ name: 'person.fill', color: palette.inkSecondary }} chevron onPress={openInfo} />
+      </Group>
+
       <Group title="Training">
         <Row label="Heart-rate zones" tile={{ name: 'heart.text.square.fill', color: groupColors.heart }} chevron
           onPress={() => router.push({ pathname: '/hr-zones', params: { mode: 'edit' } })} />
@@ -128,7 +130,8 @@ export default function More() {
         <Text style={[font.support, { fontWeight: '600', color: palette.ink }]}>Soleprint</Text>
         <Text style={font.caption}>Version {version}</Text>
       </View>
-    </ScrollView>
+    </Animated.ScrollView>
+    </>
   )
 }
 
@@ -136,9 +139,6 @@ const s = StyleSheet.create({
   safe:     shape.screen,
   content:  { ...shape.content, paddingTop: 12, gap: 20 },
 
-  profile:        { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12 },
-  avatar:         { width: 56, height: 56, borderRadius: 28, backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center' },
-  avatarText:     { ...font.bodyStrong, fontSize: 20 },
   logo:           { width: 29, height: 29, borderRadius: 7 },
 
   about:         { alignItems: 'center', gap: 4, marginTop: 12 },
diff --git a/app/person/[id].tsx b/app/person/[id].tsx
index 94f520d..43a4281 100644
--- a/app/person/[id].tsx
+++ b/app/person/[id].tsx
@@ -2,11 +2,12 @@
 // A trainee has their own page (app/trainee/[tid].tsx). Memory only, like the feed.
 import { useCallback, useRef, useState } from 'react'
 import { ActivityIndicator, Alert, RefreshControl, SectionList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
-import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
+import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
+import Animated from 'react-native-reanimated'
 import { FEED_PAGE, friendFeed } from '../../src/api/friends'
 import { FeedDay, FeedGap, feedStyles } from '../../src/components/FriendsFeed'
 import { FriendRunCard } from '../../src/components/FriendRunCard'
-import { PersonTop, RemoveButton } from '../../src/components/Person'
+import { PersonTop, RemoveButton, usePersonScroll } from '../../src/components/Person'
 import { Chevron, Group, Row, Section } from '../../src/components/ui'
 import { askRemoveCoach, askRemoveFriend, reloadPeople } from '../../src/friends/endLinks'
 import { byDay, feedKey, linkMode, mergeFeed, sharedSummary, withKudos, type FeedItem } from '../../src/friends/friends'
@@ -14,6 +15,7 @@ import { useCoachStore } from '../../src/store/useCoachStore'
 import { useFriendsStore } from '../../src/store/useFriendsStore'
 import { font, palette, shape } from '../../src/utils/tokens'
 
+const PersonList = Animated.createAnimatedComponent(SectionList<FeedItem, { title: string; data: FeedItem[] }>)
 const LATEST = 3  // runs shown until "Show all runs", so Remove stays in reach
 
 export default function PersonPage() {
@@ -30,6 +32,7 @@ export default function PersonPage() {
   const { runs, failed, load, more, kudos } = useRunsOf(id)
   const [refreshing, setRefreshing] = useState(false)
   const [all, setAll] = useState(false)
+  const { onScroll, scrolled, under } = usePersonScroll()
   const listFailed = useCoachStore(s => s.failed) || homeFailed
 
   useFocusEffect(useCallback(() => { reloadPeople(); load() }, [id]))
@@ -46,7 +49,7 @@ export default function PersonPage() {
   const showRuns = !!friend && !isTrainee
   const header = (
     <View style={s.head}>
-      <PersonTop name={name} username={username} role={[isCoach && 'Your coach', friend && 'Your friend'].filter(Boolean).join(' · ')} />
+      <PersonTop name={name} username={username} role={[isCoach && 'Your coach', friend && 'Your friend'].filter(Boolean).join(' · ')} scrolled={scrolled} />
       {listFailed && <Text style={font.caption}>Couldn't load everything. Check your connection and pull down to try again.</Text>}
       {(isCoach || friend) && <Group title={`What ${first} sees`}>
         {isCoach
@@ -65,7 +68,10 @@ export default function PersonPage() {
   )
 
   return (
-    <SectionList
+    <>
+    <Stack.Screen options={{ title: under ? name : '' }} />
+    <PersonList
+      onScroll={onScroll}
       sections={showRuns ? byDay(all ? runs ?? [] : (runs ?? []).slice(0, LATEST), new Date()) : []}
       keyExtractor={feedKey}
       style={shape.screen}
@@ -92,6 +98,7 @@ export default function PersonPage() {
         </View>
       }
     />
+    </>
   )
 }
 
diff --git a/app/trainee/[tid].tsx b/app/trainee/[tid].tsx
index b62fe5c..95ca8d7 100644
--- a/app/trainee/[tid].tsx
+++ b/app/trainee/[tid].tsx
@@ -1,9 +1,10 @@
 // RA-49: one trainee for their coach: last 30 days, this week, 8 weeks, their runs. Memory only (useCoachStore).
 import { useEffect, useMemo, useState } from 'react'
-import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
-import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
+import { ActivityIndicator, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
+import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
+import Animated from 'react-native-reanimated'
 import { isNewRun, monthYear, newestAt, summary } from '../../src/coach/coach'
-import { PersonTop, RemoveButton } from '../../src/components/Person'
+import { PersonTop, RemoveButton, usePersonScroll } from '../../src/components/Person'
 import { RunCard } from '../../src/components/RunCard'
 import { TraineeTargets } from '../../src/components/TraineeTargets'
 import { Gone, RunSourceProvider, useTraineeSource } from '../../src/run/RunSource'
@@ -33,6 +34,7 @@ export default function TraineePage() {
   const [failed, setFailed] = useState(false)
   const [refreshing, setRefreshing] = useState(false)
   const first = name.split(' ')[0]
+  const { onScroll, scrolled, under } = usePersonScroll()
 
   const load = async () => setFailed(!(await useCoachStore.getState().loadTrainee(tid)))
   useEffect(() => { load() }, [tid])
@@ -55,7 +57,7 @@ export default function TraineePage() {
 
   const header = (
     <View style={s.head}>
-      <PersonTop name={name} username={username} role={[since ? `Your trainee since ${monthYear(since)}` : 'Your trainee', friend && 'Your friend'].filter(Boolean).join(' · ')} />
+      <PersonTop name={name} username={username} role={[since ? `Your trainee since ${monthYear(since)}` : 'Your trainee', friend && 'Your friend'].filter(Boolean).join(' · ')} scrolled={scrolled} />
       {friend && (
         <TouchableOpacity style={s.friend} activeOpacity={0.7} accessibilityRole="button"
           onPress={() => router.push({ pathname: '/friends/[id]', params: { id: tid, mode: linkMode(friend), name, username } })}>
@@ -99,9 +101,11 @@ export default function TraineePage() {
 
   return (
     <>
+      <Stack.Screen options={{ title: under ? name : '' }} />
       {source ? (
         <RunSourceProvider value={source}>
-          <FlatList
+          <Animated.FlatList
+            onScroll={onScroll}
             data={source.runs}
             keyExtractor={r => r.id}
             style={s.safe}
@@ -121,11 +125,11 @@ export default function TraineePage() {
           />
         </RunSourceProvider>
       ) : (
-        <ScrollView style={s.safe} contentContainerStyle={s.list} contentInsetAdjustmentBehavior="automatic"
+        <Animated.ScrollView onScroll={onScroll} style={s.safe} contentContainerStyle={s.list} contentInsetAdjustmentBehavior="automatic"
           refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}>
           {header}
           {!failed && <ActivityIndicator style={{ marginTop: 40 }} color={palette.inkSecondary} />}
-        </ScrollView>
+        </Animated.ScrollView>
       )}
     </>
   )
diff --git a/src/components/Person.tsx b/src/components/Person.tsx
index 7414002..ddbcd24 100644
--- a/src/components/Person.tsx
+++ b/src/components/Person.tsx
@@ -1,5 +1,7 @@
-import type { ReactNode } from 'react'
+import { useState, type ReactNode } from 'react'
 import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native'
+import { useHeaderHeight } from 'expo-router/react-navigation'
+import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated'
 import { initials } from '../friends/friends'
 import { buttons, font, palette } from '../utils/tokens'
 
@@ -17,12 +19,36 @@ export function PersonRow({ name, sub, style, children }: { name: string; sub?:
   )
 }
 
-/** The top of a person's page: big initials, name, username, and who they are to me. */
-export function PersonTop({ name, username, role }: { name: string; username?: string; role: string }) {
+/** How far a page is scrolled (0 = top) and where its big name ends. */
+export interface Scrolled { y: SharedValue<number>; nameEnd: SharedValue<number> }
+
+/** For a page with PersonTop: give `onScroll` to its Reanimated list and `scrolled` to PersonTop. `under` = the big name
+ *  is under the bar, so the bar shows it. The list needs contentInsetAdjustmentBehavior="automatic" and a see-through bar. */
+export function usePersonScroll() {
+  const bar = useHeaderHeight()   // the list rests at minus this
+  const y = useSharedValue(0), nameEnd = useSharedValue(Number.MAX_SAFE_INTEGER)   // until it is measured, the name is never under
+  const [under, setUnder] = useState(false)
+  const onScroll = useAnimatedScrollHandler(e => { y.value = e.contentOffset.y + bar }, [bar])
+  useAnimatedReaction(() => y.value > nameEnd.value, (now, was) => { if (now !== (was ?? false)) runOnJS(setUnder)(now) })
+  return { onScroll, scrolled: { y, nameEnd } as Scrolled, under }
+}
+
+const BIG = 84
+/** The top of a person's page and of More: big initials, name, username, and who they are to me. Scrolling up shrinks the circle:
+ *  its lower edge goes with the page, so the circle seems to stay below the bar and get smaller. */
+export function PersonTop({ name, username, role, scrolled }: { name: string; username?: string; role?: string; scrolled: Scrolled }) {
+  const { y, nameEnd } = scrolled
+  const still = useReducedMotion()
+  const circle = useAnimatedStyle(() => (still ? {} : {
+    opacity: interpolate(y.value, [BIG * 0.6, BIG], [1, 0], Extrapolation.CLAMP),
+    transform: [{ scale: interpolate(y.value, [0, BIG], [1, 0.1], Extrapolation.CLAMP) }],
+  }), [still])
+  const fade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [nameEnd.value - 30, nameEnd.value], [1, 0], Extrapolation.CLAMP) }))
   return (
     <View style={s.top}>
-      <View style={[s.avatar, s.big]}><Text style={[s.initials, s.bigInitials]}>{initials(name)}</Text></View>
-      <Text style={[font.number, s.center]} accessibilityRole="header">{name}</Text>
+      <Animated.View style={[s.avatar, s.big, circle]}><Text style={[s.initials, s.bigInitials]}>{initials(name)}</Text></Animated.View>
+      <Animated.Text style={[font.number, s.center, fade]} accessibilityRole="header"
+        onLayout={e => { nameEnd.value = e.nativeEvent.layout.y + e.nativeEvent.layout.height }}>{name || 'Your profile'}</Animated.Text>
       {!!username && <Text style={font.support}>@{username}</Text>}
       {!!role && <Text style={[font.support, s.center]}>{role}</Text>}
     </View>
@@ -50,7 +76,7 @@ const s = StyleSheet.create({
   initials: { ...font.bodyStrong, fontSize: 15 },
   text:     { flex: 1, gap: 2 },
   top:      { alignItems: 'center', gap: 4, paddingVertical: 8 },
-  big:      { width: 84, height: 84, borderRadius: 42, marginBottom: 6 },
+  big:      { width: BIG, height: BIG, borderRadius: BIG / 2, marginBottom: 6, transformOrigin: 'bottom' },
   bigInitials: { fontSize: 30 },
   center:   { textAlign: 'center' },
   remove:   { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
```

- [x] **Step 2: Typecheck**

```bash
npx tsc --noEmit
```

Expected: no output.

---

### Task 5: Share cards

The scroll position decides which card is chosen. When the switch is tapped the list only scrolls there, and `goal` keeps the cards it passes from being chosen. Pictures are made one at a time and are kept even if the user has moved on.

- [x] **Step 1: Apply the patch**

```bash
git apply docs/superpowers/plans/2026-12-24-animations-drafts/5-share.patch
```

```diff
diff --git a/app/run/[id]/share.tsx b/app/run/[id]/share.tsx
index 373c714..508fba3 100644
--- a/app/run/[id]/share.tsx
+++ b/app/run/[id]/share.tsx
@@ -1,8 +1,9 @@
 // Share one of the user's own runs (RA-62): Map, Sticker, Numbers or Video, then Copy, Save or the iPhone's share menu.
 // Spec 2026-12-19-share-run. What they look like is src/share/scene.ts; the preview is the very file that is sent.
-import { useEffect, useMemo, useRef, useState } from 'react'
+import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
 import { ActivityIndicator, Alert, Image, Linking, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
 import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
+import Animated, { runOnJS, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated'
 import { useSafeAreaInsets } from 'react-native-safe-area-context'
 import { Circle, Svg } from 'react-native-svg'
 import { Icon, type IconName } from '../../../src/components/Icon'
@@ -11,11 +12,12 @@ import { fineRoute } from '../../../src/routes/readRoutes'
 import type { Timed } from '../../../src/routes/timed'
 import { toTrack } from '../../../src/routes/track'
 import { useRoute } from '../../../src/routes/useRoute'
-import { mapScene, NO_TYPE, numbersOf, stickerScene, videoOf } from '../../../src/share/scene'
+import { mapScene, NO_TYPE, numbersOf, stickerScene, videoOf, type Scene } from '../../../src/share/scene'
 import { cancelVideo, clearShare, copyPicture, saveToPhotos, sharePicture, shareVideo } from '../../../src/share/share'
 import { useUnits } from '../../../src/store/useProfileStore'
 import { useRunStore } from '../../../src/store/useRunStore'
 import { useTypeMap } from '../../../src/store/useRunTypeStore'
+import { nextToMake, tilt } from '../../../src/utils/motion'
 import { buttons, font, palette, runTypeColor, shape } from '../../../src/utils/tokens'
 import { splitsIn } from '../../../src/utils/units'
 
@@ -38,6 +40,7 @@ export default function ShareRun() {
   const color = type ? runTypeColor(type.hue) : NO_TYPE
   const saved = useRoute(id)
   const [kind, setKind] = useState<Kind>(saved ? 'map' : 'numbers')
+  const [room, setRoom] = useState<{ width: number; height: number } | null>(null)   // what is left for the cards
 
   const gone = useRef(false)
   useEffect(() => {
@@ -64,22 +67,26 @@ export default function ShareRun() {
     return { map: route && mapScene(run, route, color, dist), sticker: route && stickerScene(run, route, dist), numbers: stickerScene(run, null, dist) }
   }, [run, reading, line, color, dist])
 
-  // The picture on screen; Video shows the Map picture. Kept per scene, so a changed run is drawn again.
-  const scene = scenes?.[kind === 'video' ? 'map' : kind] ?? null
+  const [progress, setProgress] = useState<number | null>(null)     // null = no video is being made
+  const making = progress != null
+
+  // Video shows the Map picture. Kept per scene, so a changed run is drawn again.
+  const sceneOf = (k: Kind) => scenes?.[k === 'video' ? 'map' : k] ?? null
+  const scene = sceneOf(kind)
   const [made, setMade] = useState<ReadonlyMap<object, Made>>(new Map())
   const picture = scene ? made.get(scene) : undefined
-  const missing = !!scene && !picture
+  // One at a time: the chosen card, then its neighbours, so that a swipe finds them ready.
+  const todo = nextToMake<Scene>(KINDS.findIndex(k => k.key === kind), KINDS.map(k => sceneOf(k.key)), made)
+  const [drawing, setDrawing] = useState(false)
   useEffect(() => {
-    if (!scene || !missing) return
-    let on = true
-    const keep = (m: Made) => { if (on) setMade(old => new Map(old).set(scene, m)) }
-    sharePicture(scene).then(file => keep(file ? { file } : { problem: NO_MAP }), () => keep({ problem: "The picture couldn't be made. Try again." }))
-    return () => { on = false }
-  }, [scene, missing])
+    if (!todo || drawing || making) return
+    const keep = (m: Made) => { if (gone.current) return; setMade(old => new Map(old).set(todo, m)); setDrawing(false) }
+    setDrawing(true)
+    sharePicture(todo).then(file => keep(file ? { file } : { problem: NO_MAP }), () => keep({ problem: "The picture couldn't be made. Try again." }))
+  }, [todo, drawing, making])
   const again = () => setMade(old => { const next = new Map(old); if (scene) next.delete(scene); return next })
 
   const video = useRef<{ of: object; file: string } | null>(null)   // made once while the page is open
-  const [progress, setProgress] = useState<number | null>(null)     // null = no video is being made
   const cancelled = useRef(false)
   async function makeVideo(): Promise<string | null> {
     if (!run || !line || !track || !scene) return null
@@ -107,9 +114,10 @@ export default function ShareRun() {
     const t = setTimeout(() => setDone(null), DONE_MS)
     return () => clearTimeout(t)
   }, [done])
+  const [moving, setMoving] = useState(false)   // the buttons act on the middle card, so not while it changes
   const busy = useRef(false)
   async function act(what: Act) {
-    if (busy.current) return
+    if (busy.current || moving) return
     busy.current = true
     try {
       const file = kind === 'video' ? await makeVideo() : picture?.file
@@ -130,29 +138,28 @@ export default function ShareRun() {
 
   if (!run) return <View style={s.screen}><Bar onClose={() => router.back()} /><Text style={s.reason}>Run not found</Text></View>
 
-  const reason = kind === 'numbers' || reading ? null
+  const reasonOf = (k: Kind) => (k === 'numbers' || reading ? null
     : !line ? 'This run has no route.'
-    : kind === 'video' && !track ? 'This route has no times, so there is no replay.' : null
-  const ready = !reason && !!picture?.file && (kind !== 'video' || !!track), making = progress != null
-  const seeThrough = kind === 'sticker' || kind === 'numbers'
-  return (
-    <View style={[s.screen, { paddingBottom: bottom + 16 }]}>
-      <Bar onClose={() => router.back()} />
-      <Segmented options={KINDS} value={kind} onChange={setKind} enabled={!making} />
+    : k === 'video' && !track ? 'This route has no times, so there is no replay.' : null)
+  const ready = !reasonOf(kind) && !!picture?.file && !moving
 
-      <View style={[s.preview, seeThrough && !reason && s.dark]}>
+  const card = (k: Kind) => {
+    const reason = reasonOf(k), own = sceneOf(k), its = own ? made.get(own) : undefined
+    const seeThrough = k === 'sticker' || k === 'numbers'
+    return (
+      <View style={[s.card, seeThrough && !reason && s.dark]}>
         {reason ? <Text style={s.reason}>{reason}</Text>
-          : picture?.problem ? (
+          : its?.problem ? (
             <>
-              <Text style={[s.reason, seeThrough && s.onDark]}>{picture.problem}</Text>
+              <Text style={[s.reason, seeThrough && s.onDark]}>{its.problem}</Text>
               <TouchableOpacity style={buttons.link} onPress={again}><Text style={[buttons.linkText, seeThrough && s.onDark]}>Try again</Text></TouchableOpacity>
             </>
-          ) : picture?.file ? (
-            <Image source={{ uri: picture.file }} style={s.image} resizeMode="contain" accessible
-              accessibilityLabel={`${KINDS.find(k => k.key === kind)!.label}: ${numbersOf(run, dist).join(', ')}`} />
+          ) : its?.file ? (
+            <Image source={{ uri: its.file }} style={s.image} resizeMode="contain" accessible
+              accessibilityLabel={`${KINDS.find(x => x.key === k)!.label}: ${numbersOf(run, dist).join(', ')}`} />
           ) : <ActivityIndicator color={seeThrough ? palette.card : undefined} />}
-        {kind === 'video' && ready && !making && <View style={s.over} pointerEvents="none"><View style={s.play}><Icon name="play.fill" size={26} color={palette.card} /></View></View>}
-        {making && (
+        {k === 'video' && !reason && !!its?.file && !making && <View style={s.over} pointerEvents="none"><View style={s.play}><Icon name="play.fill" size={26} color={palette.card} /></View></View>}
+        {k === 'video' && making && (
           <View style={s.over}>
             <View style={s.making}>
               <Ring done={progress} />
@@ -162,6 +169,16 @@ export default function ShareRun() {
           </View>
         )}
       </View>
+    )
+  }
+  return (
+    <View style={[s.screen, { paddingBottom: bottom + 16 }]}>
+      <Bar onClose={() => router.back()} />
+      <Segmented options={KINDS} value={kind} onChange={setKind} enabled={!making} />
+
+      <View style={s.deck} onLayout={e => { const { width, height } = e.nativeEvent.layout; setRoom({ width, height }) }}>
+        {room && <Cards key={`${room.width}×${room.height}`} room={room} kind={kind} onKind={setKind} onMoving={setMoving} locked={making}>{KINDS.map(k => card(k.key))}</Cards>}
+      </View>
 
       <View style={s.actions}>
         <Action icon={done === 'copy' ? 'checkmark' : 'doc.on.doc'} label={done === 'copy' ? 'Copied' : 'Copy'} disabled={!ready || making || kind === 'video'} onPress={() => act('copy')} />
@@ -172,6 +189,61 @@ export default function ShareRun() {
   )
 }
 
+const GAP = 14
+/** The four cards side by side. The middle one is the chosen kind: swiping changes it, and the switch scrolls here. */
+function Cards({ room, kind, onKind, onMoving, locked, children }: {
+  room: { width: number; height: number }; kind: Kind; onKind(k: Kind): void; onMoving(on: boolean): void; locked: boolean; children: ReactNode[]
+}) {
+  const flat = useReducedMotion()
+  const width = Math.round(Math.min(room.width * 0.78, room.height * 9 / 16)), step = width + GAP   // the pictures are 9 : 16
+  const at = KINDS.findIndex(k => k.key === kind)
+  const list = useAnimatedRef<Animated.ScrollView>()
+  const [start] = useState({ x: at * step, y: 0 })
+  const x = useSharedValue(start.x)
+  const shown = useRef(at)                     // the card this list last reported or was sent to
+  const goal = useRef<number | null>(null)     // sent there by the switch: the cards it passes are not chosen
+
+  useEffect(() => {
+    if (at === shown.current) return
+    shown.current = goal.current = at
+    list.current?.scrollTo({ x: at * step, animated: !flat })
+  }, [at, step, flat, list])
+
+  const report = (near: number, still: boolean) => {
+    onMoving(!still)
+    if (goal.current != null) { if (still && near === goal.current) goal.current = null; return }
+    if (near === shown.current || !KINDS[near]) return
+    shown.current = near
+    onKind(KINDS[near].key)
+  }
+  useAnimatedReaction(() => {
+    const near = Math.round(x.value / step)
+    return { near, still: Math.abs(x.value / step - near) < 0.02 }
+  }, (now, was) => { if (was && (now.near !== was.near || now.still !== was.still)) runOnJS(report)(now.near, now.still) }, [step])
+  const grab = () => { goal.current = null }
+  const onScroll = useAnimatedScrollHandler({
+    onScroll: e => { x.value = e.contentOffset.x },
+    onBeginDrag: () => { runOnJS(grab)() },
+  })
+
+  return (
+    <Animated.ScrollView ref={list} style={{ overflow: 'visible' }} horizontal onScroll={onScroll} contentOffset={start} scrollEnabled={!locked}
+      snapToInterval={step} decelerationRate="fast" disableIntervalMomentum showsHorizontalScrollIndicator={false}
+      contentContainerStyle={{ gap: GAP, paddingHorizontal: (room.width - width) / 2, alignItems: 'center' }}>
+      {children.map((c, i) => <Card key={KINDS[i].key} i={i} x={x} step={step} width={width} flat={flat} hidden={i !== at}>{c}</Card>)}
+    </Animated.ScrollView>
+  )
+}
+
+function Card({ i, x, step, width, flat, hidden, children }: { i: number; x: SharedValue<number>; step: number; width: number; flat: boolean; hidden: boolean; children: ReactNode }) {
+  const lean = useAnimatedStyle(() => {
+    if (flat) return {}
+    const t = tilt(i - x.value / step)
+    return { transform: [{ translateY: t.down }, { rotate: `${t.turn}deg` }, { scale: t.scale }] }
+  }, [i, step, flat])
+  return <Animated.View style={[{ width, aspectRatio: 9 / 16 }, lean]} accessibilityElementsHidden={hidden}>{children}</Animated.View>
+}
+
 const Bar = ({ onClose }: { onClose(): void }) => (
   <Stack.Toolbar placement="left">
     <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={onClose} />
@@ -203,7 +275,8 @@ function Ring({ done }: { done: number }) {
 
 const s = StyleSheet.create({
   screen:  { ...shape.screen, paddingHorizontal: 16, paddingTop: 12, gap: 16 },
-  preview: { flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center', gap: 8 },
+  deck:    { flex: 1, marginHorizontal: -16 },   // the neighbours reach the edge of the screen
+  card:    { flex: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center', gap: 8 },
   dark:    { backgroundColor: palette.inkSecondary },   // white text on it; not part of the picture
   image:   { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
   reason:  { ...font.support, textAlign: 'center', paddingHorizontal: 24 },
```

- [x] **Step 2: Typecheck and the scene check**

```bash
npx tsc --noEmit && node src/share/scene.check.ts
```

Expected: no type errors, the check passes.

---

### Task 6: Docs

- [x] **Step 1: Apply the patch**

```bash
git apply docs/superpowers/plans/2026-12-24-animations-drafts/6-docs.patch
```

```diff
diff --git a/CLAUDE.md b/CLAUDE.md
index e534064..633238b 100644
--- a/CLAUDE.md
+++ b/CLAUDE.md
@@ -27,7 +27,7 @@ iOS running tracker app. Reads workouts from Apple HealthKit, lets user classify
 - **Workout plans (RA-40)** — `modules/workout-plan/` (Swift Expo module, needs the dev build) → `getPlan` + `getStepKm` (the Watch's own distance per step, via `withStepKm` in `mapWorkout.ts`) in `src/healthkit/native.ts`; pure logic `src/healthkit/plan.ts` (self-check `node src/healthkit/plan.check.ts`). Segments get `goal` (with `kind` work / recovery) from the plan; RA-42 `fromGoals()` uses it. Work-step effort (Fast / Steady / Easy) is judged against the 8 weeks before the run (`historyFor`); see `architecture.md` → Workout plans.
 - **Auto run type (RA-15)** — `src/autotype/suggest.ts` pure (self-check `node src/autotype/suggest.check.ts`): learned from typed runs → Watch plan shape → own history → no guess. Used only by the Dashboard New run card (Confirm / Change); nothing stored. See `architecture.md` → Auto run type.
 - **Segment filter (RA-47)** — `src/utils/segFilter.ts` pure (self-check `node src/utils/segFilter.check.ts`): Segments screen pills by step kind (plan `goal.kind` wins over `type`), Work narrowed by planned amount / effort (effort only from the user's saved sub-type, `userEfforts()`, never the app's guess); totals follow the filter. State in `app/run/[id]/segments.tsx`, nothing stored.
-- **New pieces (design refresh phase 4)** — heatmap maths `src/heatmap/heatmap.ts` (self-check `node src/heatmap/heatmap.check.ts`), oval and bar paths `src/utils/chart.ts` (`node src/utils/chart.check.ts`), when Home animates `src/utils/arrival.ts` (`node src/utils/arrival.check.ts`). A new run is the only thing that animates on its own (`useArrivals()`, `RollingNumber`, `TrackOval`). Every chart reads touches through `useScrub()` in `Chart.tsx`.
+- **New pieces (design refresh phase 4)** — heatmap maths `src/heatmap/heatmap.ts` (self-check `node src/heatmap/heatmap.check.ts`), oval and bar paths `src/utils/chart.ts` (`node src/utils/chart.check.ts`), when Home animates `src/utils/arrival.ts` (`node src/utils/arrival.check.ts`), all other motion `src/utils/motion.ts` (`node src/utils/motion.check.ts`) with `Pop.tsx`. Only a new run on Home and an earned achievement animate on their own (the first with `useArrivals()`, `RollingNumber`, `TrackOval`). Every chart reads touches through `useScrub()` in `Chart.tsx`.
 - **Routes** — GPS routes from Apple Health: phone table `routes`, never in the outbox, wiped by `clearAll()` together with the map pictures. **Friends' maps:** the cloud table `routes` holds a copy only while someone may see it: a friend with the share `route` gets the line, a coach (after the trainee was told, `coachings.maps`) also the times; `private.route_need()` decides, a trigger deletes; everyone is asked first (`app/friends/maps.tsx`). Upload `src/routes/uploadRoutes.ts`, times `src/routes/timed.ts` (self-check `node src/routes/timed.check.ts`), one map screen `src/run/MapScreen.tsx`. After any change there run `supabase/tests/routes.sql` too. Maths `src/routes/route.ts` (self-check `node src/routes/route.check.ts`), reading `readRoutes.ts` (after every import, also fills older runs), screens use `useRoute(id)` + `RouteMap`. The street picture is made by `modules/route-map/` (Swift, MapKit; needs build 1.3.0 or later). Run screen: map card + place name (`usePlace(id, route)`, rules in `src/routes/place.ts`, self-check `node src/routes/place.check.ts`); tap → live map (`LiveMap`, `LiveMapView.swift`, needs build 1.4.0) with km markers, pace colours, fastest km, satellite, hold and slide for details (`follow()`, needs build 1.5.0) and replay; the maths is `src/routes/track.ts` (self-check `node src/routes/track.check.ts`), bent through the saved splits so it agrees with the Splits table; choices in `mapOptions.ts`. The fastest km / mile always comes from `fastestSplit()` (`src/utils/units.ts`). See `architecture.md` → Routes.
 - **Share a run (RA-62)** — `src/share/scene.ts` pure (self-check `node src/share/scene.check.ts`): what Map / Sticker / Numbers / Video look like; `modules/route-map/ios/RunShare.swift` only draws it (needs build 1.5.0), so looks are changed in JS. Page `app/run/[id]/share.tsx`, own runs only; only route, distance, time and pace, never health data. See `architecture.md` → Routes.
 - **Search (RA-35)** — `src/search/search.ts` pure (self-check `node src/search/search.check.ts`): a typed term → chips (one per metric it could mean, only with matches), pills must all match; state lives in `app/(tabs)/runs/index.tsx`, nothing stored. See `architecture.md` → Search.
diff --git a/FRONTEND_SPEC.md b/FRONTEND_SPEC.md
index d2b9e60..edcdf8c 100644
--- a/FRONTEND_SPEC.md
+++ b/FRONTEND_SPEC.md
@@ -73,7 +73,7 @@ Contrast is checked by `node src/utils/tokens.check.ts`: text 4.5:1, marks 3:1.
 - **Reading a chart:** touch or drag; a dark label shows the value and what it covers (a date, "Week of Dec 7" or "Dec 2026").
 - **Run screen charts** keep their own colours.
 - **Heatmap steps** (`heatColors`): grey for no run, then four steps of Tartan; white numbers from step 3.
-- **Motion:** when a new run arrives while Home is open, its three big numbers roll and the oval fills (0.9 s). Nothing else moves by itself. Reduce Motion shows the final value.
+- **Motion:** two things move by themselves. A new run while Home is open: its three big numbers roll and the oval fills (0.9 s). An achievement the runner earned: on the full-screen moment the badge springs in and the lines follow, with confetti only for a new 1st place; on the badge page the podium rises once, bronze, silver, gold. Everything else moves only as an answer to a touch. Reduce Motion shows the final state.
 
 ## Tabs
 
@@ -109,7 +109,7 @@ Layout kept on purpose (Bar, 2026-12-18): same cards, order and two-column grid
 - Splits, Segments, Zones and Sub-type are pages or sheets of their own. The bar or dot carries a colour, text stays ink.
 - Swipe back is off, because dragging reads the charts.
 - **Hold and slide (RA-63):** holding the route for about 0.2 s grabs it with a light vibration; the dot and the box follow the finger along the route, the map stands still, letting go hides both. Holding the same spot again shows the next pass. Not during a replay.
-- **Share run (RA-62):** Share in the bar of the user's own runs opens a full page: a switch Map | Sticker | Numbers | Video, the preview, then Copy, Save and More (the iPhone's share menu) as round white buttons with a word under each. Only the route, distance, time and pace, plus a small "Soleprint". Map = street map with a white strip below it; Sticker and Numbers = white on see-through, shown on grey; Video = the replay at 1× with the Map layout. A choice that doesn't work says why in place of the preview.
+- **Share run (RA-62):** Share in the bar of the user's own runs opens a full page: a switch Map | Sticker | Numbers | Video, the four as cards to swipe through (the next one shows at the edge, turned 8°), then Copy, Save and More (the iPhone's share menu) as round white buttons with a word under each. Only the route, distance, time and pace, plus a small "Soleprint". Map = street map with a white strip below it; Sticker and Numbers = white on see-through, shown on grey; Video = the replay at 1× with the Map layout. A choice that doesn't work says why in place of the preview.
 - **A friend's map** (`simple`): the same live map with close, satellite and whole route only. Line in the type's colour when shared, else Tartan.
 - **Map in the feed card:** full card width, 140 pt, between the name and the distance; only runs with a shared route, no empty box. A tap opens the run.
 - **New targets** (under the bell): the target's name, "Set by Dana" or "Changed by Dana"; tap opens Targets.
@@ -124,7 +124,7 @@ Two run slots, pace by kilometre (A solid, B dashed; faster is higher), then a t
 - **Consistency:** a square per day, darker for more distance. Month, 20 weeks (first shown) or Year. Tap a day for its date and distance, tap that row for the run. Below: weeks in a row, longest run, days run.
 - **Targets:** the main one is marked "Main" in Tartan; sections Date passed and Reached; `medal.png` is never tinted. Reached has one entry per time reached (name with its period, date), the latest 5, then "Show all"; ⋯ on a target waiting for its next period ("Back on Jan 1"), ✕ on a finished one. Swipe left: Edit (grey) + Delete (red, at the edge), only Delete on finished ones; a long swipe makes the red cover the row and asks on release. Suggestions in New target: + sets the target, the text fills the form. A coach's target says "From Dana" before its progress (on the main card after the small title); tap: Make main · Remove, swipe: Remove only, no Edit.
 - **Badges:** white artwork tinted in one colour with the number drawn on it (always km; road and stopwatch have none). Three per row. A changing value is written under the badge, never on it.
-- **Badge page:** podium silver · gold · bronze on steps of 84 / 120 / 60 pt; streaks and totals have a progress card.
+- **Badge page:** podium silver · gold · bronze on steps of 140 / 172 / 116 pt, each holding its place, value, run name (one line) and date, or its period (two lines); the steps grow with the text size up to 1.3×; streaks and totals have a progress card.
 - **Moment:** full screen, badge at half of the short side, one filled button, "Continue" as text.
 
 ### Health and insights
@@ -140,14 +140,14 @@ Two run slots, pace by kilometre (A solid, B dashed; faster is higher), then a t
 - **List:** Your coach, Friends (with their last run), Sent. Tap = their page, swipe left = remove.
 - **Bell page:** requests, "Choose what Avi sees" after a friend stops coaching you, new kudos with one row per run.
 - **Add a person:** own username and search by exact username, nothing else.
-- **Person page:** big initials, who they are to me, What Avi sees, their 3 latest runs as feed cards with "Show all runs", and Remove as coach / Remove friend in red at the end. The trainee page has the same top and end.
+- **Person page:** big initials that shrink while scrolling (then the bar shows the name), who they are to me, What Avi sees, their 3 latest runs as feed cards with "Show all runs", and Remove as coach / Remove friend in red at the end. The trainee page has the same top and end.
 - Each person has one place: a coach who is also a friend shows under Your coach, a trainee only under Trainees.
 - **Trainees:** one card per trainee with the 7-day distance and runs this week; a Tartan dot marks a run not opened yet; coach requests I sent at the bottom. Trainee page: "Also your friend" row when so, Last 30 days, This week, Last 8 weeks, Targets, Runs. **Targets** (only those this coach set), with the link Set target: progress, then one grey line ("Reached 3 times · 4 days left", "Reached on Dec 17 · Back on Dec 21", "Date passed"); tap: Edit · Remove. One the trainee removed says "Removed by Noa" and has a ✕. The form is New target with "Suggested for Noa".
 - A trainee's run is read-only except the reactions.
 - Removing someone: swipe left, red Remove, confirm.
 
 ### More, preferences, forms
-- **More:** profile card, then lists with coloured symbol tiles. Log out in ink, Delete account in red, both without a symbol. At the bottom the app icon, "Soleprint" and the version.
+- **More:** big initials, name and @username like the person page (no large title), then lists with coloured symbol tiles, the first one Personal info. Log out in ink, Delete account in red, both without a symbol. At the bottom the app icon, "Soleprint" and the version.
 - **Preferences:** one list with a switch per setting; until one is picked it follows the phone's region.
 - **Personal info:** label left, value right. Sex is a native menu; date of birth opens the wheel under its row. Errors in red under the list.
 - **HR zones:** four methods, a comparison, and 44 pt steppers for own values.
diff --git a/architecture.md b/architecture.md
index 4decf43..fd04d48 100644
--- a/architecture.md
+++ b/architecture.md
@@ -95,7 +95,7 @@ app/
   _layout.tsx                  ← root layout: splash hold + auth gate (Stack.Protected)
   index.tsx                    ← picks the screen after login: login → health-access (prompt not shown, not skipped; asks the start date) → personal-info (profile incomplete) → dashboard
   health-access.tsx            ← "Connect Apple Health" → iOS prompt → first import with progress → back to index (or back to Settings)
-  personal-info.tsx            ← RA-11 form after onboarding; RA-10 edit from the More profile card (?mode=edit)
+  personal-info.tsx            ← RA-11 form after onboarding; RA-10 edit from More (?mode=edit)
   hr-zones.tsx                 ← RA-9 zone method picker after personal info; More → Heart-rate zones (?mode=edit)
   shoes/                       ← RA-8: index (My shoes, ?retired=1), edit (Add / Edit shoe), past-runs (assign runs after adding), [id] (shoe page)
   login.tsx                    ← email/password, Apple, Google
@@ -110,7 +110,7 @@ app/
     runs/index.tsx             ← Runs (run list, search, filters, select, compare) | Progress (`ProgressView`: targets, badges)
     health/index.tsx           ← Health (Apple Health trend cards, RA-29) | Insights (`InsightsFeed`, RA-45)
     people/index.tsx           ← Friends (`FriendsFeed` or `FriendsList`) | Trainees (`TraineesList`)
-    more/index.tsx             ← profile card + settings rows
+    more/index.tsx             ← big initials (PersonTop) + settings rows
   insight/[key].tsx           ← RA-29 metric detail (Month / 3 months / Year / All)
   insight-run/[key].tsx       ← RA-45 running insight detail
   achievements/                ← RA-37: index (all badges), [key] (badge + podium), runs (?from&to, runs of a streak / month), new (full-screen moment)
@@ -165,6 +165,9 @@ src/
 - `TrackOval.tsx` draws target progress with `stadium()` from `src/utils/chart.ts`.
 - `src/heatmap/heatmap.ts`: `heat()` (days, levels, stats), `layout()`, `pick()` (tap → nearest day with a run, because squares are small). Levels are quarters of the days shown. Nothing stored. Several runs on one day open `achievements/runs`.
 - `useArrivals()` (`Rolling.tsx`) counts new runs while a screen is open: one to three runs, newer than the newest one. First import, sync and a changed start date never animate.
+- **Achievements, profile header, share cards** (spec `2026-12-24-animations-design.md`): times, heights and the tilt are in `src/utils/motion.ts` (pure, self-check `node src/utils/motion.check.ts`). `src/components/Pop.tsx` = Reanimated `entering` animations (`popIn`, `lineIn`, `riseIn`, `Confetti`): they play when a view is first shown, so a new `key` plays them again, and Reduce Motion skips them. A page that plays one waits `PAGE_IN` ms for iOS to slide it in.
+- `usePersonScroll()` + `PersonTop` (`Person.tsx`): the circle shrinks with the scroll position, and the bar gets the name once the big one is under it. Nothing of ours can be drawn above Apple's bar.
+- Share page: `nextToMake()` makes one picture at a time, the chosen card first, then its neighbours. The scroll position decides which card is chosen; the switch only scrolls there.
 
 ### Routes (2026-12-18)
 
diff --git a/docs/superpowers/specs/2026-12-18-design-refresh-design.md b/docs/superpowers/specs/2026-12-18-design-refresh-design.md
index 17d98c4..05d5dd2 100644
--- a/docs/superpowers/specs/2026-12-18-design-refresh-design.md
+++ b/docs/superpowers/specs/2026-12-18-design-refresh-design.md
@@ -126,6 +126,8 @@ One style everywhere except the run screen's charts, which keep their colours an
 
 ## 7. Motion
 
+> Changed on 2026-12-24: an earned achievement animates too. See `2026-12-24-animations-design.md`.
+
 - **One moment:** when a new run arrives, Home's numbers roll to their new value and the target's track oval fills. Nowhere else animates on its own.
 - Motion that answers a tap stays native: sheets, pushes, the segmented control.
 - When iOS Reduce Motion is on, numbers and the oval appear at their final value.
```

---

### Task 7: Check, phone, commit

- [x] **Step 1: All checks**

```bash
npx tsc --noEmit
for f in $(git ls-files -co --exclude-standard 'src/*.check.ts'); do node "$f" > /dev/null || echo "FAIL $f"; done
npx expo export --platform ios --output-dir "$(mktemp -d)"
```

Expected: no type errors, no `FAIL` line, the export ends with `Exported`.

- [x] **Step 2: An independent review** of the diff against the spec, by one reviewer who hasn't seen the code. Look hardest at: the switch and swiping in quick turns, a video cancelled right at the start, a page too short to scroll, Reduce Motion.

- [x] **Step 3: Bar sends it to his phone**

```powershell
eas update --branch preview --environment preview --message "Animations: badge, podium, profile header, share cards"
```

- [x] **Step 4: Phone test (Bar)**
  1. A new badge, a new best (confetti), a reached target, "You earned N achievements". Tap Continue at once.
  2. Podium with three, two and one place; a week streak; a long run name; tap each step and come back (it must not play again).
  3. More, a friend, a coach, a trainee: scroll slowly and fast, pull down past the top; a long name; a person with few runs.
  4. Share: swipe both ways, swipe then tap the switch at once, a run without a route, a video with Cancel, Save right after a swipe.
  5. All of it once with Reduce Motion on, and once with large text.

  Timings are in `src/utils/motion.ts` and `Pop.tsx`: a change is one more `eas update`.

- [x] **Step 5: Write the result in `docs/HANDOFF.md`** (as merged).

- [ ] **Step 6: Show Bar these commits, wait for his OK, then commit**

| Files | Message |
|---|---|
| the spec and this plan | `docs: spec and plan for four animations` |
| `src/utils/motion.ts`, `motion.check.ts`, `src/components/Pop.tsx` | `feat: shared motion helpers` |
| `app/achievements/new.tsx`, `app/achievements/[key].tsx` | `feat: badge springs in, podium rises with the run on it` |
| `Person.tsx`, person, trainee, More | `feat: big initials shrink into the bar, also on More` |
| `app/run/[id]/share.tsx` | `feat: swipe through the share cards` |
| `CLAUDE.md`, `FRONTEND_SPEC.md`, `architecture.md`, the design refresh spec, `docs/HANDOFF.md` | `docs: animations and the new motion rule` |
