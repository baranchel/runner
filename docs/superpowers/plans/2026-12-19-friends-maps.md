# Friends' Maps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Subagents: Sonnet or better, never Haiku.

**Goal:** A friend sees the route of a run when its owner allows it; a coach sees every route, with the time at every point.

**Architecture:** Routes get their own Supabase table that only `security definer` functions reach. The owner's phone asks what is missing and uploads it; a database trigger deletes it when nobody may see it. Friends get a plain line inside the feed and run answers; coaches fetch lines per row and the times per run. One map screen serves the own, a trainee's and a friend's run.

**Tech Stack:** Supabase (SQL functions), Expo / React Native, Zustand, the existing `RouteMap` module (build 1.4.0). No new package, no new build.

**Spec:** `docs/superpowers/specs/2026-12-19-friends-maps-design.md`

**Tested while planning (scratch folder, 2026-12-19):** the SQL drafts pass `friends.sql`, `coach.sql`, `people-links.sql` and the new `routes.sql` on a local Postgres (pglite), both on the new `schema.sql` and on today's schema + migration with existing pairs. Nine faults planted on purpose were all caught. `timed.check.ts` passes with a made-up one-hour run: 4.6 KB, pace 3.5 s/km off at the 95 % mark. **Not tested:** Bar's real runs (Task 1), the real Supabase project, and all app code below that isn't in the drafts folder.

**Rules for this branch**
- Nothing is committed until Bar has seen each commit's files and message and said OK (Task 8). No AI attribution in commit messages. No push without Bar.
- The tested drafts were in a folder next to this plan, deleted after they were copied. **The code in the repo is the truth:** after the review it got `lock_routes()`, `capped()`, a retry per app start for unreadable times, and an error text on the maps page, which the blocks below don't show.
- Type check: `npx tsc --noEmit`. Self-checks run with plain `node`.

## Files

| File | What it is for |
|---|---|
| `src/routes/timed.ts` + `timed.check.ts` (new) | route with times, small enough to upload; reading what the server sends |
| `src/routes/route.ts` | `simplifyAt()` next to `simplify()` |
| `supabase/schema.sql`, `supabase/migrations/2026-12-19-friends-maps.sql`, `supabase/tests/*.sql` | table, functions, trigger, tests |
| `src/api/routes.ts` (new) | the five calls about routes |
| `src/routes/uploadRoutes.ts` (new) | what the owner's phone sends, and when |
| `src/coach/traineeRoutes.ts` (new) | lines of a trainee's runs, for the rows on screen, in memory |
| `app/friends/maps.tsx` (new) | the page "Maps of your runs" |
| `src/components/MapCard.tsx` (new) | the still map in a card: run screen, friend's run, feed |
| `src/run/MapScreen.tsx` (new) | the live map, moved out of `app/run/[id]/map.tsx` |
| `app/trainee/[tid]/run/[id]/map.tsx`, `app/friend-run/[owner]/[id]/map.tsx` (new) | its two other routes |
| `src/components/MapPlaceholder.tsx` | deleted |

---

### Task 1: The route with times, and the check on Bar's real runs

**Files:** Create `src/routes/timed.ts`, `src/routes/timed.check.ts`, `src/routes/measure.ts` (temporary). Modify `src/routes/route.ts`, `app/(tabs)/more/index.tsx` (temporary).

- [ ] **Step 1: Copy the check and see it fail**

```bash
D=docs/superpowers/plans/2026-12-19-friends-maps-drafts
cp $D/timed.check.ts.txt src/routes/timed.check.ts && node src/routes/timed.check.ts
```
Expected: FAIL, cannot find module `timed.ts`.

- [ ] **Step 2: `simplifyAt()` in `src/routes/route.ts`.** Replace `simplify()` with:

```ts
/** Douglas-Peucker with a stack: drops points closer than `tol` to the line between their neighbours. */
export function simplify(pts: readonly Pt[], tol: number): Pt[] {
  const keep = simplifyAt(pts, tol)
  return pts.filter((_, i) => keep.has(i))
}
/** The same, as the places of the points to keep. */
export function simplifyAt(pts: readonly Pt[], tol: number): Set<number> {
  const keep = new Set([0, pts.length - 1]), stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let far = tol, at = -1
    for (let i = a + 1; i < b; i++) { const d = distance(pts[i], pts[a], pts[b]); if (d > far) { far = d; at = i } }
    if (at > 0) { keep.add(at); stack.push([a, at], [at, b]) }
  }
  return keep
}
```
In the file's first comment, replace "Routes live on this phone only: they can show where the user lives." with "They can show where the user lives: see architecture.md → Routes for who gets them."

- [ ] **Step 3: Copy the module and run the checks**

```bash
cp $D/timed.ts.txt src/routes/timed.ts
node src/routes/timed.check.ts && node src/routes/route.check.ts && node src/routes/track.check.ts
```
Expected: three "all passed" lines.

It exports `Packed`, `Timed` (`{ line: Pt[]; fixes: Fix[]; sec: number }`, the shape `fineRoute()` already returns), `thin(fixes)`, `pack(timed)`, `unpack(unknown): Timed | null` and `asLine(unknown): Pt[] | null`.

- [ ] **Step 4: Temporary measurement, `src/routes/measure.ts`**

```ts
// TEMPORARY (friends' maps, Task 1): the smaller upload against the full route, on real runs. Delete after Bar's check.
import { rowToRun } from '../db/merge'
import { loadRuns, readRoute } from '../db/queries'
import { fineRoute } from './readRoutes'
import { WORLD } from './route'
import { pack, unpack } from './timed'
import { endOf, markers, paceAt, toTrack } from './track'

const WEEKS_8 = 56 * 86_400_000

export async function measureRoutes(): Promise<string> {
  const all = loadRuns().map(rowToRun).filter(r => readRoute(r.id))
  const longest = [...all].sort((a, b) => b.distanceKm - a.distanceKm).slice(0, 5)
  const runs = [...new Set([...all.filter(r => Date.now() - Date.parse(r.date) < WEEKS_8), ...longest])]
  const bytes: number[] = [], lines: number[] = [], off: number[] = [], far: number[] = []
  let skipped = 0
  for (const r of runs) {
    const fine = await fineRoute(r.healthkitUuid)
    const full = fine && toTrack(fine.fixes, r.splits, fine.sec)
    if (!fine || !full) { skipped++; continue }
    const text = JSON.stringify(pack(fine)), small = unpack(JSON.parse(text))!
    const t = toTrack(small.fixes, r.splits, small.sec)!
    bytes.push(text.length); lines.push(JSON.stringify(readRoute(r.id)).length)
    // metres per unit at this latitude
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * full[0].y / WORLD))), unit = 40_075_017 / WORLD * Math.cos(lat)
    const b = markers(t, 1)
    markers(full, 1).forEach((m, i) => { if (b[i]) far.push(Math.hypot(b[i].x - m.x, b[i].y - m.y) * unit) })
    for (let i = 0; i <= 100; i++) { const km = i / 100 * endOf(full).km; off.push(Math.abs(paceAt(t, km) - paceAt(full, km))) }
  }
  if (!bytes.length) return `No run could be read (${skipped} skipped).`
  off.sort((a, b) => a - b)
  const avg = (x: number[]) => x.reduce((n, v) => n + v, 0) / x.length, kb = (n: number) => (n / 1000).toFixed(1)
  return [
    `${bytes.length} runs, ${skipped} skipped`,
    `With times: average ${kb(avg(bytes))} KB, largest ${kb(Math.max(...bytes))} KB`,
    `Plain line: average ${kb(avg(lines))} KB, largest ${kb(Math.max(...lines))} KB`,
    `Km markers: at most ${Math.max(0, ...far).toFixed(1)} m apart`,
    `Pace: 95% within ${off[Math.floor(off.length * 0.95)].toFixed(1)} s/km`,
  ].join('\n')
}
```

- [ ] **Step 5: Temporary row in `app/(tabs)/more/index.tsx`**, in the group "App" under Preferences, with `import { measureRoutes } from '../../../src/routes/measure'`:

```tsx
<Row label="Measure routes (test)" onPress={() => { Alert.alert('Measuring…'); measureRoutes().then(t => Alert.alert('Routes', t), e => Alert.alert('Routes', String(e))) }} />
```

- [ ] **Step 6:** `npx tsc --noEmit` → no output.

- [ ] **Step 7: Bar's check.** Bar publishes with `eas update --branch preview --environment preview --message "Measure routes"` (or tells Claude to), opens the app twice, taps More → Measure routes and sends the text. Nothing is uploaded by this version.

Passes when: markers at most 10 m, pace at most 5 s/km, average with times at most 15 KB.
- Pace or markers fail → `EVERY = 5` in `timed.ts`, and measure again.
- Size fails → stop and talk to Bar.

Tasks 2 to 7 don't depend on the result, only `EVERY` does, so they can go on meanwhile.

- [ ] **Step 8: After it passes,** delete `src/routes/measure.ts`, its import and the row. `git diff "app/(tabs)/more/index.tsx"` → empty. Write the measured numbers into the spec under "Check on real runs first".

---

### Task 2: Database

**Files:** Modify `supabase/schema.sql`, `supabase/tests/friends.sql`, `coach.sql`, `people-links.sql`. Create `supabase/migrations/2026-12-19-friends-maps.sql`, `supabase/tests/routes.sql`.

- [ ] **Step 1: Copy the tested drafts**

```bash
D=docs/superpowers/plans/2026-12-19-friends-maps-drafts
cp $D/migration.sql supabase/migrations/2026-12-19-friends-maps.sql
cp $D/schema.sql supabase/schema.sql
cp $D/tests/*.sql supabase/tests/
git diff --stat supabase
```

- [ ] **Step 2: Read the diff of `schema.sql`.** Expected changes and no others: `profiles.maps_ask`; share name `route` in place of `map`; `coachings.maps`; table `routes`; private functions `route_need`, `sees_routes`, `tidy_routes`, `link_changed`, `route_line` with two triggers; `shared_run`, `send_request`, `approve_request`, `set_shares`, `friends_home`, `friend_feed`, `approve_coach`, `trainee_data` changed; at the end `routes_missing`, `save_routes`, `answer_maps`, `trainee_routes`, `trainee_track` with their grants.

- [ ] **Step 3: Run on a local Postgres.** In a scratch folder outside the repo: `npm init -y`, `npm install @electric-sql/pglite@0.2`, copy `run-sql.mjs.txt` there as `run.mjs`, the four tests, the new schema as `schema.new.sql`, the migration as `migration.final.sql`, and today's schema (`git show main:supabase/schema.sql`) as `old.sql`. Run `node run.mjs`.

Expected: eight lines "… checks passed" (four tests on the new schema, four on the migrated one), and the line
`migrated existing pair [{"a":["hr"],"b":[]},{"a":[],"b":[]}] asked [true,true,true,false]`.

**What the app relies on**

| Call | Answer |
|---|---|
| `routes_missing()` | `{ need: 'none' \| 'line' \| 'track', runs: string[] }` |
| `save_routes(rows)` | the need now; rows `{ run, line, track, full }`, at most 20 |
| `answer_maps(friends, coaches)` | nothing |
| `trainee_routes(trainee_id, runs)` | `{ [run]: line }`, at most 30 |
| `trainee_track(trainee_id, run)` | packed times or null |
| `approve_coach(coach_id, maps)` | as before; `maps: true` = the new text was shown |
| `friends_home()` | also `askMaps: boolean` |
| `trainee_data()` | also `maps: boolean` |
| `friend_feed()`, `friend_run()` | also `route` (line or null) when shared |

---

### Task 3: Logic and calls

**Files:** Modify `src/friends/friends.ts`, `src/friends/friends.check.ts`, `src/coach/coach.ts`, `src/coach/coach.check.ts`, `src/api/coach.ts`. Create `src/api/routes.ts`.

- [ ] **Step 1: Cases in `friends.check.ts`.** Replace every `'map'` with `'route'`, then change or add:

```ts
eq(DEFAULT_SHARES, [], 'nothing extra until it is switched on')
eq(toggleShare(['route'], 'route'), [], 'off')     // in place of the DEFAULT_SHARES case
eq(sharesText(['splits', 'route']), 'date, distance, time, pace, map, splits', 'what a request offers')

// maps
const askHome = { friends: [l(a, ['hr']), l(b, null, true), l(c, ['route'], false, true), l(d, null)], received: [], sent: [l(p('e', 'Eli'), []), l(p('f', 'Fay'), null)], kudos: [] }
eq(mapLinks(askHome).map(x => [x.link.person.id, x.waiting]), [['a', false], ['c', false], ['e', true]], 'no coach, nobody without a choice; my own requests too')
eq([waiting({ ...home, askMaps: true }, 0), waiting({ ...home, askMaps: false }, 0)], [true, false], 'the maps question lights the bell')
```
Add `mapLinks` to the import. Run `node src/friends/friends.check.ts` → FAIL (`mapLinks` is not exported).

- [ ] **Step 2: `friends.ts`**

```ts
/** Same names as the DB check and private.shared_run(). Date, distance, time and pace are always shared.
 *  'route' replaced 'map', which was on by default with the promise to ask again. */
export const SHARES = ['route', 'type', 'splits', 'hr', 'elevation', 'cadence', 'notes', 'shoe'] as const
export const DEFAULT_SHARES: Share[] = []
// SHARE_LABEL: `route: 'Map'` in place of `map: 'Map'`

// Home: one more field
  askMaps?: boolean   // the question about maps is still open; missing from a server without the friends-maps migration

// FeedItem: one more field; delete `map?: true` from FriendRun
  route?: Pt[] | null  // only when they share it; null = no route. Read it with asLine()

/** The friends on the page "Maps of your runs". My coach sees maps anyway; a former coach has their own row under the bell. */
export const mapLinks = (home: Home): { link: Link; waiting: boolean }[] => [
  ...home.friends.filter(l => l.shares != null && !l.coachesMe).map(link => ({ link, waiting: false })),
  ...home.sent.filter(l => l.shares != null && !l.coachesMe).map(link => ({ link, waiting: true })),
]

// waiting(): the question counts too
export const waiting = (home: Home | null, coachRequests: number): boolean =>
  coachRequests > 0 || (!!home && (!!home.askMaps || home.received.length + home.kudos.length + toChoose(home.friends).length > 0))
```
Add `import type { Pt } from '../routes/route.ts'`.

- [ ] **Step 3: `coach.ts`.** `TraineeData` gets `maps?: boolean  // they were told that I see maps; missing from an older server`, `TraineeSet` gets `maps: boolean`, and `fromServer()` returns `maps: d.maps ?? false`. In `coach.check.ts` next to the existing `fromServer` cases:

```ts
eq([fromServer({ runs: [], types: [], shoes: [], zoneStarts: null }, new Date()).maps, fromServer({ runs: [], types: [], shoes: [], zoneStarts: null, maps: true }, new Date()).maps], [false, true], 'maps only once they were told')
```

- [ ] **Step 4: `src/api/routes.ts`**

```ts
// Friends' maps: every call about routes. The server (supabase/schema.sql → Routes) decides who gets what.
import type { Pt } from '../routes/route'
import type { Packed } from '../routes/timed'
import { call } from './friends'

export type Need = 'none' | 'line' | 'track'   // track = the line and the times, for a coach
export interface RouteRow { run: string; line: Pt[] | null; track: Packed | null; full: boolean }   // line null = no route; full = nothing left to send

export const routesMissing = () => call<{ need: Need; runs: string[] }>('routes_missing')
/** At most 20. Answers what is needed now. */
export const saveRoutes = (rows: RouteRow[]) => call<Need>('save_routes', { rows })
/** The page "Maps of your runs": on for these friends and off for the others; these coaches' trainee (me) was told. */
export const answerMaps = (friends: string[], coaches: string[]) => call<null>('answer_maps', { friends, coaches })
/** At most 30 runs. Not checked here: asLine() / unpack(). */
export const traineeRoutes = (trainee: string, runs: string[]) => call<Record<string, unknown>>('trainee_routes', { trainee_id: trainee, runs })
export const traineeTrack = (trainee: string, run: string) => call<unknown>('trainee_track', { trainee_id: trainee, run })
```

- [ ] **Step 5: `src/api/coach.ts`**

```ts
/** data false = the request is gone (the coach cancelled it). maps: the text before Approve says that a coach sees maps. */
export const approveCoach = (coach: string) => call<boolean>('approve_coach', { coach_id: coach, maps: true })
```

- [ ] **Step 6:** `node src/friends/friends.check.ts && node src/coach/coach.check.ts` → passed. `npx tsc --noEmit` → errors only in `app/friends/[id].tsx` and `app/friend-run/[owner]/[id].tsx`, fixed in Tasks 5 and 6.

---

### Task 4: Upload from the owner's phone

**Files:** Create `src/routes/uploadRoutes.ts`. Modify `src/healthkit/importRuns.ts`, `src/store/useFriendsStore.ts`, comments in `src/routes/readRoutes.ts` and `src/db/queries.ts`.

- [ ] **Step 1: `src/routes/uploadRoutes.ts`**

```ts
// Sends the routes that a friend or coach may see, and nothing else. The server says what is missing, so nothing is
// remembered here and nothing goes through the outbox. It deletes them itself when nobody may see them any more.
import { routesMissing, saveRoutes, type RouteRow } from '../api/routes'
import { getEpoch, loadRuns, readRoute, routeState } from '../db/queries'
import { fineRoute } from './readRoutes'
import { pack } from './timed'

const LINES = 20, TIMED = 5   // runs per call: times are bigger, and a call has 10 s
const MAX_UNREAD = 3          // Apple Health gives no times (locked phone, no access): send the lines only

let busy = false, again = false
let noTimes = new Set<string>(), noTimesEpoch = -1   // sent without times: tried again at the next app start, not at every return to the app

/** Safe to call any time: after an import, and after a choice that may need routes. */
export async function uploadRoutes(): Promise<void> {
  if (busy) { again = true; return }
  busy = true
  try { do { again = false; await once() } while (again) }
  catch (e) { console.warn('[routes] not sent', e) }
  finally { busy = false }
}

async function once() {
  const epoch = getEpoch(), stale = () => getEpoch() !== epoch   // logged out meanwhile
  if (noTimesEpoch !== epoch) { noTimes = new Set(); noTimesEpoch = epoch }
  const res = await routesMissing()
  if (!res || stale() || res.data.need === 'none') return
  const { need } = res.data, timed = need === 'track'
  const { done } = routeState(), uuids = new Map(loadRuns().map(r => [r.id, r.healthkit_uuid]))
  // only runs this phone has looked up: for the others it can't say whether there is a route
  const todo = res.data.runs.filter(id => done.has(id) && uuids.has(id) && !(timed && noTimes.has(id)))
  const size = timed ? TIMED : LINES
  let unread = 0
  for (let i = 0; i < todo.length; i += size) {
    const rows: RouteRow[] = []
    for (const run of todo.slice(i, i + size)) {
      const line = readRoute(run), uuid = uuids.get(run)
      if (!line) { rows.push({ run, line: null, track: null, full: true }); continue }
      const fine = timed && uuid && unread < MAX_UNREAD ? await fineRoute(uuid) : null
      if (stale()) return
      if (timed) unread = fine ? 0 : unread + 1
      rows.push({ run, line, track: fine && pack(fine), full: !!fine })
    }
    const now = await saveRoutes(rows)
    if (!now || stale()) return   // offline: the next start goes on
    if (timed) rows.forEach(r => { if (!r.full) noTimes.add(r.run) })
    if (now.data !== need) { again = now.data !== 'none'; return }   // a friend or coach came or went
  }
}
```

- [ ] **Step 2: `importRuns.ts`.** Replace the `readRoutes(stale)` line with:

```ts
  // then send them where someone may see them; new runs must be in the cloud first
  readRoutes(stale).catch(e => console.warn('[routes] failed', e)).then(() => syncNow()).then(() => uploadRoutes())
```
and `import { uploadRoutes } from '../routes/uploadRoutes'`.

- [ ] **Step 3: `useFriendsStore.saveShares`.** Before `await get().loadHome()`: `if (ok && shares.includes('route')) uploadRoutes()`, with the import.

- [ ] **Step 4: Comments that are no longer true.** `readRoutes.ts` line 1: "Never uploaded." → "Sending them to friends and coaches: uploadRoutes.ts." `queries.ts`, section title: "Routes (this phone only: never queued, never uploaded)" → "Routes (never in the outbox; what a friend or coach may see is sent by src/routes/uploadRoutes.ts)". `sync.check.ts` keeps its two route checks; the message `'routes are never synced'` becomes `'routes never go through the sync or the outbox'`.

- [ ] **Step 5:** `node src/db/sync.check.ts` → passed. `npx tsc --noEmit` → only the two known files.

---

### Task 5: Asking first

**Files:** Create `app/friends/maps.tsx`. Modify `app/friends/waiting.tsx`, `app/friends/[id].tsx`, `src/components/Person.tsx`, `app/_layout.tsx`.

- [ ] **Step 1: `app/friends/maps.tsx`**

```tsx
// Asks once who may see maps: nothing is shown or uploaded before Done (spec 2026-12-19-friends-maps). Opens from the bell.
import { useState } from 'react'
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { useNavigation, useRouter } from 'expo-router'
import { answerMaps } from '../../src/api/routes'
import { PersonRow } from '../../src/components/Person'
import { Chevron, Group } from '../../src/components/ui'
import { mapLinks, type Person } from '../../src/friends/friends'
import { uploadRoutes } from '../../src/routes/uploadRoutes'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { buttons, font, palette, shape } from '../../src/utils/tokens'

const at = (p: Person) => (p.username ? `@${p.username}` : null)

export default function Maps() {
  const router = useRouter()
  const navigation = useNavigation()
  const home = useFriendsStore(s => s.home)
  const coaches = useCoachStore(s => s.home?.coaches)
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  // Done tells the server which coaches were on the page, so both lists must be here first
  if (!home || !coaches) return <ActivityIndicator style={s.wait} color={palette.inkSecondary} />
  const links = mapLinks(home)
  const on = (id: string, now: boolean) => changed[id] ?? now

  const done = async () => {
    if (busy) return
    setBusy(true)
    const res = await answerMaps(links.filter(({ link: l }) => on(l.person.id, l.shares!.includes('route'))).map(x => x.link.person.id), coaches.map(c => c.id))
    setBusy(false)
    if (!res) return Alert.alert("Couldn't save", 'Check your connection and try again.')
    useFriendsStore.getState().loadHome()
    uploadRoutes()
    if (navigation.isFocused()) router.back()
  }

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <Text style={font.body}>A map shows the whole route, with the start and the end. People can see where you live from it.</Text>
      {coaches.length > 0 && (
        <Group title={coaches.length === 1 ? 'Your coach' : 'Your coaches'}>
          {coaches.map(c => {
            const first = c.name.split(' ')[0]
            return (
              <TouchableOpacity key={c.id} style={s.coach} activeOpacity={0.6} accessibilityRole="button" accessibilityHint={`Opens ${first}'s page`}
                onPress={() => router.push({ pathname: '/person/[id]', params: { id: c.id, name: c.name, username: c.username ?? '' } })}>
                <PersonRow name={c.name} sub={at(c)}><Chevron /></PersonRow>
                <Text style={font.support}>
                  {first} coaches you and sees all your runs. From now on that includes the map, with where you were at each moment. If you don't want that, remove {first} as your coach.
                </Text>
              </TouchableOpacity>
            )
          })}
        </Group>
      )}
      {links.length > 0 && (
        <Group title="Friends">
          {links.map(({ link: l, waiting }) => (
            <PersonRow key={l.person.id} style={s.row} name={l.person.name} sub={waiting ? 'Request sent' : at(l.person)}>
              <Switch value={on(l.person.id, l.shares!.includes('route'))} onValueChange={v => setChanged(c => ({ ...c, [l.person.id]: v }))} disabled={busy}
                accessibilityLabel={`${l.person.name} sees maps`} trackColor={{ true: palette.running, false: palette.fill }} ios_backgroundColor={palette.fill} />
            </PersonRow>
          ))}
        </Group>
      )}
      <TouchableOpacity style={[buttons.primary, s.cta, busy && { opacity: 0.5 }]} onPress={done} disabled={busy} activeOpacity={0.82} accessibilityRole="button">
        <Text style={buttons.primaryText}>Done</Text>
      </TouchableOpacity>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12, gap: 20 },
  coach:   { padding: 16, gap: 10 },
  row:     { paddingVertical: 10, paddingHorizontal: 16, minHeight: 52 },
  cta:     { paddingVertical: 15 },
  wait:    { marginTop: 160 },
})
```

- [ ] **Step 2: `app/_layout.tsx`,** after `friends/waiting`:

```tsx
<Stack.Screen name="friends/maps" options={{ ...largeHeader, title: 'Maps of your runs' }} />
```

- [ ] **Step 3: `waiting.tsx`.** The page counts the question as content, shows it in "To choose", and a coach's approval starts the upload:

```tsx
const askMaps = !!home?.askMaps
const empty = home && !askMaps && !coachRequests.length && !requests.length && !choices.length && !byRun.length

// the group "To choose" shows when (choices.length > 0 || askMaps); first row:
{askMaps && (
  <TouchableOpacity style={s.row} activeOpacity={0.6} onPress={() => router.push('/friends/maps')} accessibilityRole="button">
    <Text style={[font.body, { flex: 1 }]}>Maps of your runs can now be shared. Choose who sees them.</Text>
    <Chevron />
  </TouchableOpacity>
)}

// at the end of approve(), after reloadPeople():
uploadRoutes()   // asks the server first: nothing is sent when nobody may see routes
```

- [ ] **Step 4: `friends/[id].tsx`.** The caption under the switch, and the upload after approving (edit and choose go through `saveShares`):

```tsx
{x === 'route' && <Text style={font.caption}>The whole route, with the start and end. It can show where you live.</Text>}

// in submit(), after refresh():
if (mode === 'approve' && res.data === true) uploadRoutes()
```

- [ ] **Step 5: `Person.tsx`**

```ts
export const COACH_SEES = 'A coach sees all your runs: maps with the start and end and where you were at each moment, charts, splits, heart rate, notes, shoe. Never your Apple Health data.'
```

- [ ] **Step 6:** `npx tsc --noEmit` → only `app/friend-run/[owner]/[id].tsx`.

---

### Task 6: One map screen, and friends' maps

**Files:** Create `src/run/MapScreen.tsx`, `src/components/MapCard.tsx`, `app/friend-run/[owner]/[id]/map.tsx`. Modify `app/run/[id]/map.tsx`, `app/run/[id].tsx`, `src/components/FriendRunCard.tsx`, `app/friend-run/[owner]/[id].tsx`, `src/routes/picture.ts`, `src/friends/endLinks.ts`, `app/_layout.tsx`. Delete `src/components/MapPlaceholder.tsx`.

- [ ] **Step 1: Move the live map.** `git mv` can't be used (rules for this repo), so copy the content of `app/run/[id]/map.tsx` to `src/run/MapScreen.tsx`, fix the import paths (`../../../src/` → `../`) and change only this:

```tsx
/** The live map, full screen. `line`: the saved route; `timed`: the sharper one with times, for everything beyond the plain line.
 *  simple = a friend's run: move, zoom and satellite only, whatever else was sent. */
export function MapScreen({ run, color, title, line, timed, simple = false }: {
  run?: Run; color: string; title: string; line: Pt[] | null; timed: Timed | null; simple?: boolean
}) {
  const bottom = useSafeAreaInsets().bottom
  const { dist } = useUnits()
  const map = useRef<LiveMapRef>(null)
  const splits = run && splitsIn(run, dist)
  const track = useMemo(() => (!simple && timed && splits ? toTrack(timed.fixes, splits, timed.sec) : null), [simple, timed, splits])
  const route = timed?.line ?? line
  // everything from `const [options, setOptions]` on stays, without the old `const route = …` line
```
Everything that needs times already depends on `track`, so `simple` switches it off in one place. In the JSX: `<Bar title={title} simple={simple} …/>`; in `Bar` the right `Stack.Toolbar` renders only when `!simple`; the two `Round` buttons for speed and replay render only when `!simple`. `RunMap`, `usePlace`, `useRoute`, `fineRoute`, the stores and `useLocalSearchParams` leave this file.

- [ ] **Step 2: `app/run/[id]/map.tsx`** becomes:

```tsx
// The live map of one of the user's own runs.
import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { fineRoute } from '../../../src/routes/readRoutes'
import type { Timed } from '../../../src/routes/timed'
import { usePlace } from '../../../src/routes/usePlace'
import { useRoute } from '../../../src/routes/useRoute'
import { MapScreen } from '../../../src/run/MapScreen'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { palette, runTypeColor } from '../../../src/utils/tokens'

export default function RunMap() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const type = useTypeMap()[run?.typeId ?? '']
  const line = useRoute(id)
  const place = usePlace(id, line)
  // The saved line is simplified for small pictures and has no times: read the whole route again.
  const [timed, setTimed] = useState<Timed | null>(null)
  const uuid = run?.healthkitUuid
  useEffect(() => {
    if (!uuid) return
    let on = true
    fineRoute(uuid).then(r => { if (on && r) setTimed(r) })
    return () => { on = false }
  }, [uuid])
  return <MapScreen run={run} color={type ? runTypeColor(type.hue) : palette.inkQuaternary} title={place || 'Route'} line={line} timed={timed} />
}
```
In `readRoutes.ts` let `fineRoute()` return `Promise<Timed | null>`.

- [ ] **Step 3: `src/components/MapCard.tsx`,** taken out of the run screen:

```tsx
// The still map of a run in a card. A live map here would catch the finger that scrolls the page. Tap → live map.
import { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { hasLiveMap } from '../routes/picture'
import type { Pt } from '../routes/route'
import { font, palette, shape } from '../utils/tokens'
import { RouteMap } from './RouteMap'

/** `picture`: the name its street picture is kept under: the run's id, or theirPicture() for someone else's run. */
export function MapCard({ picture, route, color, place, onPress }: { picture: string; route: Pt[]; color: string; place?: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.8} disabled={!hasLiveMap} onPress={onPress}
      accessibilityRole="button" accessibilityLabel={place ? `Route map, ${place}` : 'Route map'}>
      <WideMap picture={picture} route={route} color={color} height={200} />
      {place ? <Text style={s.place} numberOfLines={1}>{place}</Text> : null}
    </TouchableOpacity>
  )
}

/** A map as wide as the place it is in. */
export function WideMap({ picture, route, color, height, radius = 0 }: { picture: string; route: Pt[]; color: string; height: number; radius?: number }) {
  const [width, setWidth] = useState(0)
  return (
    <View style={{ height }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <RouteMap runId={picture} route={route} color={color} width={width} height={height} radius={radius} detail />}
    </View>
  )
}

const s = StyleSheet.create({
  card:  { ...shape.card, padding: 0, overflow: 'hidden' },
  place: { ...font.support, color: palette.ink, paddingVertical: 12, paddingHorizontal: 16 },
})
```
In `app/run/[id].tsx` delete the old `MapCard`, `MAP_H`, the styles `mapCard` / `mapPlace` and the imports only they used, and add (Task 7 changes it once more for trainees):

```tsx
function OwnMap({ run, color }: { run: Run; color: string }) {
  const router = useRouter()
  const route = useRoute(run.id)
  const place = usePlace(run.id, route)
  return route && <MapCard picture={run.id} route={route} color={color} place={place} onPress={() => router.push(`/run/${run.id}/map`)} />
}
// {!readOnly && <MapCard …/>} → {!readOnly && <OwnMap run={run} color={typeColor} />}
```

- [ ] **Step 4: `src/routes/picture.ts`**

```ts
import { Directory, File, Paths } from 'expo-file-system'

/** Street pictures of someone else's runs carry the owner's id: run ids aren't unique across people, and forgetPictures() finds them. */
export const theirPicture = (owner: string, run: string) => `of_${owner}_${run}`
/** The link with this person ended. */
export function forgetPictures(owner: string) {
  try {
    const dir = new Directory(Paths.cache, 'route-maps')
    if (dir.exists) for (const f of dir.list()) if (f.name.startsWith(`of_${owner}_`)) f.delete()
  } catch { /* they go at logout, or when iOS clears the cache */ }
}
```
In `endLinks.ts`, `end()`, before `reloadPeople()`: `forgetPictures(id)`.

- [ ] **Step 5: `FriendRunCard.tsx`.** Between the name and the numbers; delete the `ponytail:` line about the map:

```tsx
const route = useMemo(() => asLine(item.route), [item.route])
const color = item.typeHue != null ? runTypeColor(item.typeHue) : palette.running

{route && <WideMap picture={theirPicture(item.owner, item.id)} route={route} color={color} height={140} radius={10} />}
```
A `View` inside the card, so a tap opens the run like the rest of the card.

- [ ] **Step 6: `app/friend-run/[owner]/[id].tsx`.** In `Details`, in place of `{run.map && <MapPlaceholder />}`:

```tsx
const router = useRouter()
const route = useMemo(() => asLine(run.route), [run.route])

{route && <MapCard picture={theirPicture(run.owner, run.id)} route={route} color={run.typeHue != null ? runTypeColor(run.typeHue) : palette.running}
  onPress={() => router.push(`/friend-run/${run.owner}/${run.id}/map`)} />}
```
Delete `src/components/MapPlaceholder.tsx`.

- [ ] **Step 7: `app/friend-run/[owner]/[id]/map.tsx`**

```tsx
// A friend's route, when they share it: the plain line only, there are no times to show.
import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { friendRun } from '../../../../src/api/friends'
import type { FriendRun } from '../../../../src/friends/friends'
import { asLine } from '../../../../src/routes/timed'
import { Gone } from '../../../../src/run/RunSource'
import { MapScreen } from '../../../../src/run/MapScreen'
import { palette, runTypeColor } from '../../../../src/utils/tokens'

export default function FriendMap() {
  const { owner, id } = useLocalSearchParams<{ owner: string; id: string }>()
  const [run, setRun] = useState<FriendRun | null | 'failed'>()   // undefined = loading; loaded again, so a map that isn't shared any more doesn't open
  useEffect(() => {
    let on = true
    friendRun(owner, id).then(res => { if (on) setRun(res ? res.data : 'failed') })
    return () => { on = false }
  }, [owner, id])
  const line = run && run !== 'failed' ? asLine(run.route) : null
  if (run !== undefined && !line) return <Gone text={run === 'failed' ? "Couldn't load the map. Check your connection and try again." : "This map isn't available any more."} />
  const hue = run && run !== 'failed' ? run.typeHue : null
  return <MapScreen simple color={hue != null ? runTypeColor(hue) : palette.running} title="Route" line={line} timed={null} />
}
```

- [ ] **Step 8: `app/_layout.tsx`.** Give the own map's options a name and use it for both:

```tsx
const liveMap = { ...pageHeader, presentation: 'fullScreenModal', title: 'Route' } as const   // next to `detail`
<Stack.Screen name="run/[id]/map" options={liveMap} />
<Stack.Screen name="friend-run/[owner]/[id]/map" options={liveMap} />
```

- [ ] **Step 9:** `npx tsc --noEmit` → no output. `npx expo export --platform ios --output-dir <scratch folder>` → builds.

---

### Task 7: Coach maps

**Files:** Create `src/coach/traineeRoutes.ts`, `app/trainee/[tid]/run/[id]/map.tsx`. Modify `src/run/RunSource.tsx`, `src/store/useCoachStore.ts`, `src/components/RunCard.tsx`, `app/run/[id].tsx`, `app/_layout.tsx`.

- [ ] **Step 1: `src/coach/traineeRoutes.ts`**

```ts
// Routes of trainees' runs, asked for by the rows on screen, up to 30 at a time. Memory only, like their runs.
import { useEffect } from 'react'
import { create } from 'zustand'
import { traineeRoutes } from '../api/routes'
import type { Pt } from '../routes/route'
import { asLine } from '../routes/timed'

const MAX = 30, WAIT_MS = 50   // rows mount one after the other: ask for them together
type State = { lines: Record<string, Pt[] | null>; turn: number }   // by trainee/run; turn goes up when the rows should ask again
const EMPTY: Pick<State, 'lines'> = { lines: {} }
const useLines = create<State>(() => ({ ...EMPTY, turn: 0 }))
const keyOf = (tid: string, run: string) => `${tid}/${run}`

let asked = new Set<string>(), queue: [tid: string, run: string][] = []
let timer: ReturnType<typeof setTimeout> | null = null, epoch = 0

function want(tid: string, run: string) {
  const k = keyOf(tid, run)
  if (asked.has(k)) return
  asked.add(k)
  queue.push([tid, run])
  timer ??= setTimeout(flush, WAIT_MS)
}

function flush() {
  timer = null
  const all = queue
  queue = []
  for (const tid of new Set(all.map(x => x[0]))) {
    const runs = all.filter(x => x[0] === tid).map(x => x[1])
    for (let i = 0; i < runs.length; i += MAX) load(tid, runs.slice(i, i + MAX))
  }
}

async function load(tid: string, runs: string[]) {
  const e = epoch, res = await traineeRoutes(tid, runs)
  if (e !== epoch) return
  if (!res) return runs.forEach(r => asked.delete(keyOf(tid, r)))   // offline: the next reload asks again
  useLines.setState(s => ({ lines: { ...s.lines, ...Object.fromEntries(runs.map(r => [keyOf(tid, r), asLine(res.data[r])])) } }))
}

/** null = none, not here yet, or (tid null) not a trainee's run. */
export function useTraineeRoute(tid: string | null, run: string): Pt[] | null {
  const line = useLines(s => (tid ? s.lines[keyOf(tid, run)] : null)), turn = useLines(s => s.turn)
  useEffect(() => { if (tid) want(tid, run) }, [tid, run, turn])
  return line ?? null
}

/** Their runs were loaded again: routes may have come since. What is on screen stays until the answer. */
export function askRoutesAgain(tid: string) {
  asked = new Set([...asked].filter(k => !k.startsWith(`${tid}/`)))
  useLines.setState(s => ({ turn: s.turn + 1 }))
}
/** A trainee was removed, or (no tid) logout. */
export function dropRoutes(tid?: string) {
  epoch++
  asked = new Set(tid ? [...asked].filter(k => !k.startsWith(`${tid}/`)) : [])
  queue = []
  useLines.setState(s => (tid ? { lines: Object.fromEntries(Object.entries(s.lines).filter(([k]) => !k.startsWith(`${tid}/`))) } : EMPTY))
}
```

- [ ] **Step 2: `useCoachStore.ts`.** In `loadTrainee`, after `set(…)`: `if (res.data) askRoutesAgain(id); else dropRoutes(id)`. In `drop`: `drop: id => { dropRoutes(id); set(s => { const { [id]: _, ...rest } = s.trainees; return { trainees: rest } }) }`. In `reset`: `dropRoutes()` first.

- [ ] **Step 3: `RunSource.tsx`**

```tsx
// RunSource: one more field
  tid: string | null                    // whose runs: null = the user's own
  maps: boolean                         // their routes can be shown: always for own runs, a trainee's once they were told
// the own source: tid: null, maps: true      useTraineeSource: tid, maps: set.maps

/** A run's route, and the name of its street picture. */
export function useSourceRoute(runId: string): { route: Pt[] | null; picture: string } {
  const given = useContext(Ctx)
  const own = useRoute(given ? '' : runId)   // '' = no such run; both are always called, so the hook order never changes
  const theirs = useTraineeRoute(given?.maps ? given.tid : null, runId)
  return given?.tid ? { route: theirs, picture: theirPicture(given.tid, runId) } : { route: own, picture: runId }
}
```

- [ ] **Step 4: `RunCard.tsx`.** `const { typeMap, eff, readOnly, base, maps } = useRunSource()` and `const { route, picture } = useSourceRoute(run.id)` in place of `useRoute`. The map block:

```tsx
{maps && (   // a trainee who wasn't told yet that a coach sees maps: no empty boxes
  <View>
    <RouteMap runId={picture} route={route} color={typeColor} width={MAP} height={MAP} />
    {checked !== undefined && <View style={s.check}><Check on={checked} /></View>}
  </View>
)}
```

- [ ] **Step 5: `app/run/[id].tsx`.** `OwnMap` from Task 6 becomes the map of either source:

```tsx
function RunMapCard({ run, color }: { run: Run; color: string }) {
  const router = useRouter()
  const { readOnly, base } = useRunSource()
  const { route, picture } = useSourceRoute(run.id)
  const place = usePlace(run.id, readOnly ? null : route)   // looking a place up sends points to Apple: own runs only
  return route && <MapCard picture={picture} route={route} color={color} place={place} onPress={() => router.push(`${base}/${run.id}/map`)} />
}
// {!readOnly && <OwnMap …/>} and its comment → <RunMapCard run={run} color={typeColor} />
```

- [ ] **Step 6: `app/trainee/[tid]/run/[id]/map.tsx`**

```tsx
// A trainee's route for their coach: the same live map as the own runs, with the times their phone sent.
import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { traineeTrack } from '../../../../../src/api/routes'
import { unpack, type Timed } from '../../../../../src/routes/timed'
import { MapScreen } from '../../../../../src/run/MapScreen'
import { TraineeRuns, useRunSource, useSourceRoute } from '../../../../../src/run/RunSource'
import { palette, runTypeColor } from '../../../../../src/utils/tokens'

export default function TraineeMap() {
  return <TraineeRuns><Inner /></TraineeRuns>
}

function Inner() {
  const { tid, id } = useLocalSearchParams<{ tid: string; id: string }>()
  const { runs, typeMap } = useRunSource()
  const { route } = useSourceRoute(id)
  const run = runs.find(r => r.id === id), type = run?.typeId ? typeMap[run.typeId] : null
  const [timed, setTimed] = useState<Timed | null>(null)
  useEffect(() => {
    let on = true
    traineeTrack(tid, id).then(res => { if (on && res) setTimed(unpack(res.data)) })
    return () => { on = false }
  }, [tid, id])
  return <MapScreen run={run} color={type ? runTypeColor(type.hue) : palette.inkQuaternary} title="Route" line={route} timed={timed} />
}
```
`app/_layout.tsx`: `<Stack.Screen name="trainee/[tid]/run/[id]/map" options={liveMap} />`.

- [ ] **Step 7:** `npx tsc --noEmit` → no output.

---

### Task 8: Check, review, docs, commits

- [ ] **Step 1: All checks.** Every `*.check.ts` under `src`, `npx tsc --noEmit`, the iOS bundle into a scratch folder, and the SQL run of Task 2 Step 3 once more.

- [ ] **Step 2: Search for left-overs.** No hits for `MapPlaceholder`, `'map'` as a share name, "coming later" about maps, `measureRoutes`, and "routes never leave the phone" in `src` and `app`.

- [ ] **Step 3: Independent review** by a fresh Opus agent, with the spec and the diff. Ask especially: can any path give a friend the times, or anyone a route before the owner was asked; can an upload for one user land in another user's account after a logout; does the own map still behave as before the move. Fix what it finds.

- [ ] **Step 4: Docs.**
  - `architecture.md` → Routes ("Only on this phone" becomes who gets what, where it is kept and when it is deleted), Friends (share name `route`, off by default), Coach (`coachings.maps`, `useSourceRoute`)
  - `CLAUDE.md` → Routes, Friends, Coach, and `routes.sql` in the list of SQL tests
  - `FRONTEND_SPEC.md` → map in the feed card, the page "Maps of your runs", simple and full map
  - `docs/HANDOFF.md` → state, what Bar must do, phone test
  - RA-33 note: the privacy policy and App Store labels must say that shared routes are stored on the server

- [ ] **Step 5: Delete** `docs/superpowers/plans/2026-12-19-friends-maps-drafts/`, after checking that `supabase/` and `src/routes/timed*.ts` hold the files.

- [ ] **Step 6: Bar's setup.** In this order: the migration in the Supabase SQL Editor; `friends.sql`, `coach.sql`, `people-links.sql`, `routes.sql` (each ends with "… checks passed"); straight after it `eas update --branch preview --environment preview --message "Friends' maps"`. Both phones open the app twice.

- [ ] **Step 7: Phone test with two accounts:** the seven points under "Testing → Phone" in the spec. Also on the own run: the live map with markers, pace colours, tap and replay still works.

- [ ] **Step 8: Commits,** shown to Bar first:

| Message | Files |
|---|---|
| `docs: friends' maps spec and plan` | spec, plan |
| `feat: routes for friends and coaches (database)` | `supabase/` |
| `feat: upload shared routes, with times for a coach (logic)` | `src/routes/{timed,timed.check,route,readRoutes,uploadRoutes,picture}.ts`, `src/api/`, `src/friends/`, `src/coach/`, `src/store/`, `src/healthkit/importRuns.ts`, `src/db/` |
| `feat: ask who sees maps, maps of friends and trainees (screens)` | `app/`, `src/components/`, `src/run/` |
| `docs: friends' maps` | `architecture.md`, `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md` |

Push and the PR description only when Bar asks; the description comes last.
