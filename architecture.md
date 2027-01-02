# Soleprint — Architecture

## What We're Building

An iOS-first running tracker that reads past workouts from Apple HealthKit, lets you classify runs by type, and lets you filter and compare them. No real-time GPS tracking.

Development machine: Windows, no Mac. Builds via EAS cloud service.

---

## Phase 1 — MVP (current)

### Stack

| Concern | Decision |
|---|---|
| Framework | Expo ~54, managed workflow |
| Navigation | expo-router (file-based routing) |
| State | Zustand |
| Local DB | expo-sqlite (local cache / offline) |
| Backend (Phase 2) | Supabase — Auth + Postgres, called only from `src/api/` |
| HealthKit | @kingstinct/react-native-healthkit |
| Charts | react-native-svg |
| Fonts | expo-font (Inter + JetBrains Mono) |
| Platform | iOS only |

### Architecture Diagram

```
iPhone
  └── Apple HealthKit  ←── source of truth for all run metrics
        │
        ▼
  @kingstinct/react-native-healthkit
        │  maps HKWorkout → Run, deduplicates
        ▼
  expo-sqlite (local)  ←── phone's offline copy of runs + run types, plus the outbox (pending_ops)
        │      ▲
        │      └── syncNow() ⇄ Supabase Postgres (source of truth, RLS per user)
        ▼
  Zustand stores       ←── in-memory state (runs with edits applied, run types)
        │
        ▼
  expo-router screens  ←── read from stores, write back on user action
```

### Dependencies

```
expo-router
expo-sqlite
expo-font
expo-splash-screen
expo-status-bar
react-native-svg
react-native-safe-area-context
react-native-screens
react-native-gesture-handler
react-native-reanimated
@kingstinct/react-native-healthkit
zustand
@supabase/supabase-js
@react-native-async-storage/async-storage   ← Supabase session storage
expo-apple-authentication
@react-native-google-signin/google-signin
expo-dev-client
expo-updates                                 ← over-the-air JS updates for the preview build
expo-crypto                                  ← WebCrypto shim for Supabase PKCE (src/api/supabase.ts) + Apple nonce
ws (dev)                                     ← v8 for Expo's tunnel (@expo/ws-tunnel); RN/Metro keep their own v7
```

### Development Workflow

1. **Expo Go** — build all screens with mock data (no native build needed)
2. **EAS dev build** — set up 2026-11-18 (`eas.json`, iPhone registered). Needed for native Google/Apple sign-in and HealthKit. Rebuild only when native packages or `app.json` change; run with `npx expo start --dev-client`. Cloud builds read env vars from EAS (`eas env:create`), not `.env`.
3. **EAS preview build** — set up 2026-12-15. Standalone app, no Metro: `eas build --profile preview --platform ios`. It has the same bundle ID as the dev build, so installing one replaces the other.
   - **JS-only change:** `eas update --branch preview --environment preview --message "…"` (`--environment` is required, it supplies the `EXPO_PUBLIC_*` vars). The app downloads it on one start and runs it on the next.
   - **Native change** (new native package, Swift, native config in `app.json`): raise `version` in `app.json`, then build again. `runtimeVersion` follows `version`, and an update only reaches builds with the same one; without the bump, new JS could land on a build that lacks its native code and crash.
4. **EAS production build** — `eas build --profile production --platform ios` → TestFlight / App Store (add the env vars for `--environment production` first)

**Auth email links (confirm, reset):** Supabase only redirects to addresses in its Redirect URLs (`chronodrom://**`, `exp://**`, `exps://**`) and **rejects any address whose host is an IP**. So in Expo Go they only work with `npx expo start --tunnel` (`exps://…on.expo.app`). In the dev build they use `chronodrom://`. Email is sent through custom SMTP (Gmail app password for dev; the built-in mailer is rate-limited and only delivers to team members, so production needs a real provider with its own domain).

### File Structure

```
supabase/
  schema.sql                   ← cloud tables, RLS, triggers (run by hand in the Supabase SQL Editor)
  tests/friends.sql            ← RA-48: who can read what between users (run by hand; rolls itself back)
  tests/coach.sql              ← RA-49: who can read what between coach and trainee (run by hand; rolls itself back)
  tests/people-links.sql       ← friends who are also coach and trainee (run by hand; rolls itself back)
  migrations/                  ← one-off changes to an existing cloud DB (run by hand, e.g. 2026-11-20-started-at.sql)
scripts/
  gen-shoe-catalogue.mjs       ← RA-8: builds migrations/2026-11-24-shoe-catalogue.sql from the spec appendix (`node scripts/gen-shoe-catalogue.mjs`)
app/
  _layout.tsx                  ← root layout: splash hold + auth gate (Stack.Protected)
  index.tsx                    ← picks the screen after login: login → health-access (prompt not shown, not skipped; asks the start date) → personal-info (profile incomplete) → dashboard
  health-access.tsx            ← "Connect Apple Health" → iOS prompt → first import with progress → back to index (or back to Settings)
  personal-info.tsx            ← RA-11 form after onboarding; RA-10 edit from More (?mode=edit)
  hr-zones.tsx                 ← RA-9 zone method picker after personal info; More → Heart-rate zones (?mode=edit)
  run-types.tsx                ← RA-65 colour of each run type; More → Run types
  shoes/                       ← RA-8: index (My shoes, ?retired=1), edit (Add / Edit shoe), past-runs (assign runs after adding), [id] (shoe page)
  login.tsx                    ← email/password, Apple, Google
  signup.tsx                   ← first + last name, email, password → "check your email"
  forgot-password.tsx          ← request reset link
  reset-password.tsx           ← deep-link target: set new password
  auth-callback.tsx            ← deep-link target: email confirmation
  (tabs)/
    _layout.tsx                ← native tab bar (Home, Runs, Health, People, More); opens on Home
    <tab>/_layout.tsx          ← the tab's native Stack (header options from src/components/headers.ts)
    dashboard/index.tsx        ← Home (running only)
    runs/index.tsx             ← Runs (run list, search, filters, select, compare) | Progress (`ProgressView`: targets, badges)
    health/index.tsx           ← Health (Apple Health trend cards, RA-29) | Insights (`InsightsFeed`, RA-45)
    people/index.tsx           ← Friends (`FriendsFeed` or `FriendsList`) | Trainees (`TraineesList`)
    more/index.tsx             ← big initials (PersonTop) + settings rows
  insight/[key].tsx           ← RA-29 metric detail (Month / 3 months / Year / All)
  insight-run/[key].tsx       ← RA-45 running insight detail
  achievements/                ← RA-37: index (all badges), [key] (badge + podium), runs (?from&to, runs of a streak / month), new (full-screen moment)
  friends/                     ← RA-48: index (find people), profile (who someone is, add friend / coach), waiting (the bell), [id] (what one person sees; ?mode=send | approve | edit | choose | coach)
  person/[id].tsx              ← one page per coach / friend: what they see, their runs, remove
  friend-run/[owner]/[id].tsx  ← RA-48: a friend's run, read-only
  trainee/[tid].tsx            ← RA-49: trainee page (Last 30 days, This week, 8 weeks, runs)
  trainee/[tid]/run/[id].tsx   ← RA-49: the own run screen on a trainee's run (+ `splits`, `zones`, `segments`), read-only except kudos
  insights-edit.tsx            ← RA-29 hide / reorder metrics (saved in profiles.insights_layout)
  run/
    [id].tsx                   ← Run Detail screen (+ compare sheet)
    [id]/feel.tsx              ← RA-79 / RA-80: full-screen page for effort 1–10 and notes
  notifications.tsx            ← RA-59: More → Notifications
  recap/[year].tsx             ← RA-69: a year as a full-screen story, to save as a video
  recap/[year]/cards.tsx       ← its cards one by one, each to share
  compare/
    result.tsx                 ← Comparison screen (?a=<runId>&b=<runId>; someone else's b: &owner=<userId>&from=friend|trainee)

src/
  components/                  ← RunCard, RunPickerList (shared month-grouped list pieces + run picker), CompareView, Chart, SplitsTable, SegmentsTable, ShoeCard (logo, name, meter), ShoeLogo (brand logo / initials + ColorDot), ListPicker (modal list with "Other…"), Badge (RA-37 tinted icon + number)
  api/                         ← supabase.ts (client), auth.ts, authErrors.ts, sync.ts (push/pull rows), shoes.ts (catalogue fetch, 8 s timeout; logo URL) — the ONLY code that talks to Supabase
  store/                       ← useAuthStore (also drives the data lifecycle), useRunStore, useRunTypeStore, useProfileStore, useInsightsStore, useShoeStore (Zustand)
  shoes/                       ← RA-8 pure: shoes.ts (distance, percent / level, stats, colours, default fill, past-runs maths, `shoeProblem`; `node src/shoes/shoes.check.ts`); alerts.ts (`checkShoeAlerts`, `editShoe` — uses Alert + stores, not pure)
  db/                          ← schema.ts (SQLite tables), queries.ts (reads/writes + outbox), merge.ts (pure, `node src/db/sync.check.ts`), sync.ts (syncNow)
  friends/                     ← RA-48 pure: friends.ts (username rule, sharing groups, names, feed pages; `node src/friends/friends.check.ts`)
  coach/                       ← RA-49 pure: coach.ts (server answer → runs, search / order, new-run dots, page numbers, words; `node src/coach/coach.check.ts`)
  run/                         ← RA-49: RunSource.tsx (where the run screens read runs from: own or a trainee's); feel.ts (RA-79 pure: effort steps, note clean-up; `node src/run/feel.check.ts`)
  facts/                       ← RA-45 pure: runFacts + windows/buckets (`node src/facts/facts.check.ts`); RA-15 features
  runinsights/                 ← RA-36 pure: rules.ts, phrases.ts, index.ts (run screen facts; `node src/runinsights/runinsights.check.ts`)
  achievements/                ← RA-37 pure: badges.ts, news.ts, words.ts (`node src/achievements/achievements.check.ts`); useAchievements.ts (shared result + waiting moment)
  notify/                      ← RA-59: notify.ts (pure rules, texts, taps), native.ts (iOS notifications), usePermission.ts
  recap/                       ← RA-69 pure: recap.ts (the year's facts), cards.ts (facts + time → scene; `node src/recap/recap.check.ts`), film.ts (all cards as one video; `node src/recap/film.check.ts`)
  insights/                    ← RA-29 pure: metrics.ts (catalogue, groups), summary.ts (buckets, compare, sleep nights, card text, layout; `node src/insights/summary.check.ts`). RA-45: rules.ts, rank.ts, phrases.ts, useFeed.ts
  modules/workout-plan/     ← RA-40 local Expo module (Swift, WorkoutKit): getPlan(uuid); needs the dev build
  healthkit/                   ← native.ts (lazy module load; getPlan from modules/workout-plan), permissions.ts, importRuns.ts, insights.ts (live Insights reader), bodyData.ts (personal-info prefill); pure: mapWorkout.ts, bests.ts (RA-37 fastest stretches), plan.ts (RA-40 workout plan → segments, `node src/healthkit/plan.check.ts`), dedupe.ts (`node src/healthkit/import.check.ts`)
  search/                      ← RA-35 pure: search.ts (term → chips, near-value matching, pills; `node src/search/search.check.ts`)
  types/                       ← index.ts (Run, RunType, User interfaces)
  utils/                       ← format.ts, chart.ts, stats.ts, zones.ts (pure zone math, `node src/utils/zones.check.ts`), compare.ts (metrics + per-row "better" rule), profile.ts (pure profile + HRmax logic, `node src/utils/profile.check.ts`)
```

### Navigation (design refresh phase 2, 2026-12-18)

- **Tab bar:** `NativeTabs`. Each tab has its own native `Stack`; pushed pages and modals stay in the root `Stack` (`app/_layout.tsx`), so they cover the tab bar.
- **Headers:** `pageHeader` (transparent, content scrolls under), `largeHeader` (large title), `solidHeader` (opaque: tabs with a switch, sheets, anything with a fixed part under the bar). iOS 26+ draws the glass; older versions get a blur.
- **All tabs are mounted from the start**, so work tied to a tab goes in `useFocusEffect`, not `useEffect`.
- **Going back to a tab from a pushed page:** `router.dismissTo`, not `navigate`, which would push a second set of tabs.
- **Edit mode** of `personal-info`, `hr-zones`, `health-access` (`?mode=edit`) has a header; onboarding has none (`editBar` in `app/_layout.tsx`).

### Styles (design refresh phase 3, 2026-12-18)

- `src/utils/tokens.ts` is the only place with colours and text sizes: `palette` (roles), `font` (type scale), `shape` (page, card, field, divider), `buttons`, `runColors` / `runText`, zones, groups, badges. `Chart.tsx` keeps its pace blues.
- `src/components/ui.tsx` holds the shared list parts: `Section`, `Group`, `Row`, `Chevron`, `Check`. `groupIcons.ts` = the symbol per Health group.
- `runTypeColor(hue)` computes `oklch(0.66 0.17 hue)` as hex, so any hue works (a lookup table used to give five of the seven types the same grey).

### Charts, heatmap, motion (design refresh phase 4, 2026-12-18)

- `Chart.tsx`: `useScrub()` (touch and drag → index) and `Bubble` (dark label) are shared by every chart. `TrendChart` needs `bucket` (day / week / month) for the date in the label.
- `TrackOval.tsx` draws target progress with `stadium()` from `src/utils/chart.ts`; `TrackLap` in it is the track alone, shared with the runner.
- `src/heatmap/heatmap.ts`: `heat()` (days, levels, stats), `layout()`, `pick()` (tap → nearest day with a run, because squares are small). Levels are quarters of the days shown. Nothing stored. Several runs on one day open `achievements/runs`. RA-64: a day also has `typeId` (its longest run's) and `runs`; the colours are chosen in `Heatmap.tsx`.
- `useArrivals()` (`Rolling.tsx`) counts new runs while a screen is open: one to three runs, newer than the newest one. First import, sync and a changed start date never animate.
- **Achievements, profile header, share cards** (spec `2026-12-24-animations-design.md`): times, heights and the tilt are in `src/utils/motion.ts` (pure, self-check `node src/utils/motion.check.ts`). `src/components/Pop.tsx` = Reanimated `entering` animations (`popIn`, `lineIn`, `riseIn`, `Confetti`): they play when a view is first shown, so a new `key` plays them again, and Reduce Motion skips them. A page that plays one waits `PAGE_IN` ms for iOS to slide it in.
- **Run screen parts:** `workoutRows()` / `fitsTile()` (`src/subtypes/subtypes.ts`) are the workout of `RunTiles`; `paceShare()` (`src/utils/chart.ts`) the length of a split's bar; `weeksIn30Days()` (`src/utils/stats.ts`, self-check `node src/utils/stats.check.ts`) the weeks of Home's distance card.
- **Last view:** `useRemembered()` (`src/utils/useRemembered.ts`) keeps the side of People, Health and Runs, Week | 30 days on Home, the pace chart of a run, friends as feed or list, and the sort order of the Runs tab in `sync_state` (`view:…`); logout clears it. Filters and search are not remembered.
- **Finding people (RA-76, first part):** `search_users(part)` in Supabase returns what `find_user()` shows, for 20 people at most whose username has the letters (two or more). `app/friends/index.tsx` asks 0.2 s after the last letter and drops late answers; `app/friends/profile.tsx` always reads the connection again before it takes a request back. Still open in RA-76: search by name, QR code, invite link, a switch not to be found, a limit on searches (RA-86).
- **Answers** (spec `2027-01-01-answers-design.md`): `Answers.tsx` = two equal buttons (`Big`), `Undo` (the line in their place) and `Together` (two photos). `useUndo()` (`src/utils/useUndo.ts`) holds an answer back for 5 s and sends it at once when the page closes or the app goes to the background.
- **Home's bar:** `Bell` (shared with People, knows by itself what waits: `useWaiting()`, also behind the dot on the People tab) and `MeButton` (`Face` with a `size`).
- **Loading** (RA-87 / RA-74, spec `2027-01-01-ui-ux-design.md`): `Skeleton.tsx` = `Bone` (a text line as high as its `font`, or a box), `Skeleton` (waits 0.3 s, one band of light) and `useLate(ms)`. A page's skeleton lives in the file of the card it copies (`FriendRunBones`, `RunCardBones`, `PersonBones`, `RunScreenBones`…) and uses its styles: change a card → look at its bones. The runner's maths is `src/utils/runner.ts` (pure worklets, self-check `node src/utils/runner.check.ts`); `RunnerLap` (known) and `RunnerEndless` / `GettingRuns` (unknown) move on the drawing thread, because an import keeps JavaScript busy. `importNewRuns()` reports 0 of N as soon as it knows N, then every 5 runs. After login `app/index.tsx` waits up to 15 s for the first sync.
- **Small animations** (RA-78): `dropIn` (medal), `thumbIn` + `Sparks` (kudos) in `Pop.tsx`; `RouteMap draw` (only from `RunHeader`) draws the line once per run, remembered in memory until the app is closed.
- `usePersonScroll()` + `PersonTop` (`Person.tsx`): the circle shrinks with the scroll position, and the bar gets the name once the big one is under it. It counts from the tallest bar seen, because iOS 27 may shrink the bar while scrolling. Nothing of ours can be drawn above Apple's bar.
- Share page: `nextToMake()` picks the next picture, the chosen card first, then its neighbours; one map and one other picture are made at a time, so a slow map doesn't hold up Sticker and Numbers. The scroll position decides which card is chosen; the switch only scrolls there.

### Routes (2026-12-18)

- **Who gets a route (2026-12-19, spec `docs/superpowers/specs/2026-12-19-friends-maps-design.md`).** A route shows where someone lives. The phone's `routes` table (`run_id`, `points`, `place`) is never in the outbox; `clearAll()` deletes it and the pictures. The cloud table `routes` (`line`, `track`, `full_sent`) holds a copy only while someone may see it: a friend with the share `route` gets the line, a coach whose trainee was told (`coachings.maps`) gets the line and the times. No policies, no grants: only functions read it. `private.route_need()` is the one rule; a trigger on `friendships` and `coachings` calls `private.tidy_routes()`, so every way to end a link also deletes; uploads and deletes of one person take turns (`private.lock_routes()`). After any change run `supabase/tests/routes.sql`.
- **Asking first:** everyone starts with maps off. `friends_home().askMaps` shows a row under the bell → `app/friends/maps.tsx`; Done = `answer_maps()`, nothing is uploaded before it. The share was called `map` before (on by default); the server drops that name, so an old app can't turn maps on. `approve_coach(coach, maps)`: only the new app sends true.
- **Upload:** `uploadRoutes()` (`src/routes/uploadRoutes.ts`) after every import and after a choice. `routes_missing()` says what is needed and for which runs, so the phone remembers nothing. Runs whose times can't be read are sent as a line and tried again at the next app start. `capped()` keeps a line under the server's size limit: one refused line would hold up its whole batch.
- **Times for a coach:** `pack()` / `unpack()` in `src/routes/timed.ts` (pure, self-check `node src/routes/timed.check.ts`): the ends, both sides of a pause, the shape and a point at least every 10 s, as whole-number steps. The coach's phone runs `toTrack()` on them with the trainee's splits, so the map agrees with the Splits table. `asLine()` / `unpack()` check everything another phone sent.
- **On the other phone:** memory only. Friends' lines come inside `friend_feed()` / `friend_run()`; a trainee's lines are asked for by the rows on screen, 30 at a time (`src/coach/traineeRoutes.ts`), the times when the map opens. Their street pictures are named `of_<owner>_<run>` (`theirPicture()`), removed when I end the link (`forgetPictures()`) and at logout.
- **One map screen:** `src/run/MapScreen.tsx` for own runs, trainees' and friends' (`simple`: no times, so only satellite and whole route). `MapCard` / `WideMap` = the still map in a card.
- **Reading:** `readRoutes()` runs after every import for runs without an answer yet, newest first, so it also fills older runs once. Apple Health never says that access was refused. So "no route" is stored only when some route was found before and the run is over 2 days old; without any route it looks at 20 runs spread over the history per start. `health_skipped_N` in `permissions.ts` goes up with every added Health type, so an old "Not now" can't hide the new question.
- **Storage:** Web Mercator points in whole units (`WORLD` = 2^26, about 0.6 m), simplified to about 20 to 400 points.
- **Picture:** `modules/route-map/` makes a still Apple Maps picture for exactly the rectangle from `frame()` and keeps it in the caches folder. The line is SVG on top, so a new run type only recolours the line. Offline or in an older build the line is drawn on a plain background. A saved picture is found at once (`savedPicture()`); new ones are made one at a time, only for rows that stay on screen. Run lists use `ROW_LIST` (fewer rows prepared ahead). `detail` = the big map card on the run screen: the full Apple Maps look and start / finish dots.
- **Live map (build 1.4.0):** `src/run/MapScreen.tsx` shows `LiveMap` = `LiveMapView.swift`, an `MKMapView` with the route on it. Full screen on purpose: inside the scrolling run screen it would catch the finger. The saved line is up to 1/400 of the route's size off, which shows when zoomed in, so `fineRoute()` reads that one run from Apple Health again (`FINE`, about 2 m). The sharper line is not stored. No location permission, never the user's own position.
- **Map features (build 1.4.0):** `fineRoute()` also returns every fix with its active time (the import's own pause rule). `toTrack()` in `src/routes/track.ts` (pure, self-check `node src/routes/track.check.ts`) bends that line through the saved splits, because GPS distance never equals Apple's: km markers, pace colours and the fastest km then agree with the Splits table. Kept in memory only. GPS that starts late counts as running at the usual pace, and moving during a pause counts no distance. No track (no Health answer, no splits) → those features are greyed out. `MapScreen.tsx` decides what shows; `LiveMapView.swift` only draws pieces, markers and a dot and reports a held finger (`onHold`). The dot is a native function (`moveDot`), not a prop: the replay moves it every frame.
- **Map choices:** `src/routes/mapOptions.ts` keeps the last ones in `sync_state` (`map_options`), so a logout resets them. `line` is one value (type / pace / fastest), so pace and fastest km can't both be on. Holding is off during a replay: both use the same dot and box.
- **Hold and slide (RA-63, build 1.5.0):** `LiveMapView.swift` only lets the hold begin on the route, keeps the map still and reports `onHold` (grab / move / release). `grabbed()` picks the pass to start on, `follow()` the next moment: it looks both ways along the route only as far as the finger can have gone, so the dot never jumps to another lap, and it goes on round the turn of an out-and-back run. How long to hold and how wide a finger is come from `LiveMap.tsx`, so they can be tuned without a build.
- **Share a run (RA-62, build 1.5.0):** `src/share/scene.ts` (pure, self-check `node src/share/scene.check.ts`) turns a run into a scene: map rectangle, lines, dots and texts with their places. `RunShare.swift` only draws scenes, with the same code for the pictures and every video frame, so wording, colours and layout can change by `eas update`. `src/share/share.ts` calls it, `app/run/[id]/share.tsx` is the page. The files are in the caches folder `share`, emptied when the page opens and at logout, not when the share menu closes: the other app may still be reading. Nothing is uploaded, and no heart rate is shown.
- **Share cards and video preview (2027-01-02, no build):** `src/share/cards.ts` makes scenes without a map for Splits, Achievement, Workout and Race from data the run already has; each returns null when there is nothing to show, and then the page has no such card. Round bars and the badge are filled shapes, because the native drawer knows only lines, shapes, dots and centred texts. The video is not made to be watched: `sharePicture()` makes its still picture (`film.base`) and `VideoPreview` draws `videoFrame(video, i)` over it, the same description `RunShare.swift` turns into the file. Position and play state live in a small store (`player.ts`), so the page is not drawn again for every frame.
- **Place name:** `usePlace()` sends 5 points along the route (`samples()`) to Apple's geocoder the first time a run is opened, never for all runs at once (Apple limits it). `placeName()` in `src/routes/place.ts`: city, else area, else country; several countries = all of them. `routes.place`: NULL = not looked up, '' = nothing found. A failed lookup is not saved, so the next opening asks again. Self-check `node src/routes/place.check.ts`.

### Speed (2026-12-18)

- `loadRuns()` keeps parsed rows in memory and reads only the rows written to since. Every write to `runs` goes through `writeChange()` or `upsertLocal()`, which drop that row's copy (`forget()`); the tripwire is in `src/db/sync.check.ts`. The rows are shared, so never change one in place.
- The stores' `load()` uses `keep()` / `keepList()` (`src/utils/keep.ts`): data that didn't change keeps its object, so a sync doesn't redraw the screens.
- `RunCard` is a `memo`: lists pass one stable `onPress`, which gets the run. `Side` builds the hidden side of a tab when it is first shown.

### Data Model

```ts
interface RunType {
  id: string       // uuid; one row per type per user (run_types table)
  name: string     // defaults: Race 20 · Tempo 70 · Hills 120 · Easy 170 · Long 220 · Fartlek 270 · Interval 320 (name · hue)
  hue: number      // oklch hue used for color generation
}

interface Segment {
  type: 'warmup' | 'rep' | 'rest' | 'main' | 'cooldown'
  label: string        // e.g. 'Rep 3', 'Tempo', 'Cooldown'
  distanceKm: number
  timeSec: number
  avgHr: number | null
}

interface Split {
  km: number           // 1, 2, … or partial endpoint e.g. 5.5
  timeSec: number      // time for that km segment
  avgHr: number | null
}

interface Run {
  id: string              // uuid; for Apple Health runs = the HealthKit workout UUID (dedup key)
  healthkitUuid: string
  typeId: string | null   // run_types.id; null until classified
  name: string            // default "<TypeName>: <Distance>km", user-editable
  date: string            // 'YYYY-MM-DD', local day of the start
  startedAt: string | null // ISO start time (RA-3); breaks same-day sort ties; null for older rows
  distanceKm: number
  timeSec: number
  avgHr: number | null
  maxHr: number | null
  minHr: number | null
  elevGain: number | null
  cadence: number | null
  source: 'apple_health' | 'strava' | 'garmin'  // Phase 1 only produces 'apple_health'
  notes: string | null
  segments: Segment[] | null  // null for unstructured runs (easy/long); warmup→reps→cooldown for tempo/interval
  splits: Split[]             // per-km splits, always present
  weather, hrHist, hrCurve    // hrHist = seconds at each bpm (RA-9); hrCurve = HR chart line, 80 × [min, max] bpm; see src/types/index.ts
  bests?: Bests | null        // fastest seconds per badge distance (RA-37); null = not measured
  edits?: RunEdits            // manual edits; the other fields already include them
  shoeId: string | null       // shoes.id (RA-8); null = no shoe
  rpe?: number | null         // RA-79: how hard it felt, 1–10, set by the user; null = not rated
  indoor?: boolean | null     // RA-77: Apple Health's indoor flag; null = unknown, treated as outdoor
}
```

interface MonthStats {             // computed at runtime by getMonthStats()
  year: number
  month: number           // 1–12
  cutoffDay: number | null // null = full month; set to today.getDate() for mid-month comparison
  runCount: number
  totalDistanceKm: number
  totalTimeSec: number
  avgPaceSecPerKm: number
  avgHr: number | null
}
```

Dashboard usage:
```ts
const today = new Date()
const aug = getMonthStats(runs, 2026, 8, today.getDate())  // Aug through today
const jul = getMonthStats(runs, 2026, 7, today.getDate())  // Jul through same day-of-month
```

Supabase Postgres is the source of truth (`supabase/schema.sql`: `profiles`, `run_types`, `runs`, RLS own-rows, server-stamped `updated_at`, new-user trigger creates the profile + 7 default types). SQLite holds the phone's copy of `profiles`, `runs` + `run_types` (same snake_case columns) and the outbox. HealthKit is read-only — never written back to.

### Profile (RA-11 / RA-10)

`profiles` (one row per user, created by the signup trigger): `unit`, `first_name`, `last_name`, `dob`, `sex` (`female` / `male` / `undisclosed` = "Prefer not to say"), `height_cm`, `weight_kg`, `resting_hr`, `vo2max`, `hr_max`, `hr_max_manual`, `zone_method` / `lthr` / `zone_bounds` (RA-9, see HR zones), `insights_layout` (RA-29: `{hidden, order}` jsonb), plus the RA-6 preferences `unit` / `temp_unit` / `weight_unit` / `height_unit` / `week_start` (see Units). Height and weight are always stored in cm / kg.

- **Form** (`app/personal-info.tsx`): required first name, last name, DOB (red `*`); the rest optional. Prefill per field: saved value → Apple Health (`readBodyData`) → sign-in name (`signInInfo`: `first_name`/`last_name` from signup or Apple, else the old `name` / Google `full_name` split at the first space).
- **Shown** whenever `isComplete(profile)` is false (first name + last name + DOB). On a phone with no local profile row, `index` waits for one sync first, so a profile filled on another device skips the form.
- **HRmax:** saved `hr_max` is either the user's own value (`hr_max_manual = true`) or the highest `max_hr` of all runs (never the 220 − age estimate). After each import a higher run raises it unless manual (`nextAutoHrMax`). Zones use `effectiveHrMax` = saved → highest from runs → 220 − age → 190.

### Units + week start (RA-6)

Spec `docs/superpowers/specs/2026-12-13-units-design.md`. **More → App → Preferences** (`app/preferences.tsx`): Distance km / mi, Temperature °C / °F, Weight kg / lb, Height cm / ft-in, Week starts Sunday / Monday.

- **Storage never changes unit:** km, s/km, °C, kg, cm. Only display and input convert. Profile columns `unit`, `temp_unit` (`c`/`f`), `weight_unit` (`kg`/`lb`), `height_unit` (`cm`/`ftin`), `week_start` (0 = Sunday, 1 = Monday) are nullable: **null = the phone's region** (`Intl` locale → `regionDefaults()`; Israel → km, °C, kg, cm, Sunday). Tapping a value in Preferences saves it.
- **Reading them:** `useUnits()` in React, `unitsNow()` elsewhere (`src/store/useProfileStore.ts`). Pure code (`src/utils/units.ts`, self-check `node src/utils/units.check.ts`; filters, search, sub-types, facts, insights, run insights, segFilter) takes the unit / week start as a parameter whose default is the old behaviour (km, °C, Monday).
- **Week start everywhere:** Dashboard This week card + day letters, Insights weekly series + streak, Health weekly buckets + Workouts card (`weekOf` / `bucketKey` / `periodStart` / `rebucket`). The Health store reloads when the week start changes.
- **Mile splits:** the import keeps Apple's mile chain of segment events as `runs.splits_mi` (`Split.km` = endpoint in km: 1.61, 3.22, …). One-off backfill `splits_mi_backfill_1` (writes only `splits_mi`, 3 tries). Screens use `splitsIn(run, unit)`: mile rows in mi mode, else km rows with /mi pace.
- **Step names keep the planned unit:** a Watch plan distance goal carries `planned: { value, unit }` (Swift module returns `value` + `unit.symbol`; backfill `plan_backfill_6`, which keeps retrying while plans come back without a unit = old build). The Builder stores the unit the user typed the same way (1 mi saved as 1.61 km, same as the Watch). Names go through `stepName()` / `amount(step, unit)`: planned unit if present, else the user's setting. Pace and recorded distance always use the user's unit; the sub-type match key uses km only. A saved sub-type without units (confirmed before RA-6) borrows the run's plan units for display (`withPlanned()` in `effectiveAll`, nothing written).
- **Typed inputs** (Filters, Search incl. `mi` / `°F` suffixes, Builder, shoe limit, Edit run distance, Personal info lb / ft-in) convert to metric before saving; an untouched field keeps its stored value (no rounding drift).

### HR zones (RA-9)

- **Stored per run:** `hr_hist` = seconds at each bpm (floored: zone starts are whole bpm, so 156.6 stays below 157 as in Fitness), built at import with the same time weighting as avg HR, paused time excluded (~0.5–1 KB/run). Zone totals are **never stored**, so changing the zones re-shows every past run instantly, offline and on every device, with no Apple Health re-read.
- **Profile:** `zone_method` (`hrmax` | `hrr` | `lthr` | `manual`; null = not chosen yet → onboarding shows the picker, zones use `hrmax` meanwhile), `lthr`, `zone_bounds` (Manual: 4 bpm where Z2–Z5 start).
- **Methods** (`src/utils/zones.ts`, integer percents, whole bpm): % Max 60/70/80/90 % × HRmax · Reserve rest + 60/70/80/90 % × (HRmax − rest) · LTHR 85/90/95/100 % × LTHR · Manual as typed (40–230, increasing). A method whose value is missing falls back to % Max. A bpm exactly on a start belongs to the upper zone.
- **One source:** `useZoneStarts()` (`src/store/useProfileStore.ts`) → `zoneTimes(run.hrHist, starts)` / `zoneRangeLabel` / `computePrimaryZone`. Used by the run's Heart Rate screen, Run Detail's Primary zone and Compare.
- **Onboarding:** Health + first import → Personal info → HR zones → Dashboard (`app/index.tsx`). The import runs first so the picker previews zones at HRmax from real runs.
- **Picker** (`app/hr-zones.tsx`): 4 vertical columns on one bpm axis; card = explanation + ranges (Manual: "starts at" −/+ fields, "Start from" chips); confirm pop-up with the ranges before saving.

### Manual Run Edits

The Run Detail **Edit** button fixes bad HealthKit readings (name, distance, time, avg/min/max HR, elevation). Pace is never stored — always `timeSec / distanceKm`.

- Edits live in `runs.edits` (jsonb, e.g. `{"distanceKm":10.02,"avgHr":151}`); HealthKit values stay untouched in their own columns.
- Displayed run = HealthKit values + `edits` on top (`rowToRun` in `src/db/merge.ts`).
- Saving a value equal to the HealthKit value removes that edit (`diffEdits`). Revert = `edits = {}` (no UI yet).
- HealthKit imports insert-if-missing, so they never touch `edits`, `type_id`, `needs_type` or `notes` (tripwire in `src/db/sync.check.ts`).
- Splits, segments, the HR histogram and charts stay on the recorded HealthKit data (not rescaled by edits).

### Run types (RA-39)

- **Set the type:** every change goes through `useRunStore.setType(ids, typeId)` → `writeChange('runs', 'update', { id, type_id, needs_type: false })` per run → `load()` → `syncNow()` (offline-safe, never renames). One function for one run or many.
- **Picker:** `pickRunType(title, current, onPick)` in `src/components/RunPickerList.tsx`, the native `ActionSheetIOS` (same `pick()` as the All runs filters): Unclassified + the user's types, `✓` on `current` (`undefined` = no ✓, bulk). RA-15's **Change** button reuses it.
- **Where:** Run Detail type pill (type colour, "Unclassified ▾" grey); Dashboard New run card; All runs **Select** mode (no limit, separate from Compare's 2-run mode) with Select all / Deselect all and **Set type** on the selected runs the current filter shows. The type filter has an **Unclassified** option (`UNCLASSIFIED` sentinel; `null` = all types).
- **New runs must be answered:** `runs.needs_type` (bool, default false). The import sets it when the run started after the Supabase account was created (`needsType(startedAt, session.user.created_at)` in `src/healthkit/mapWorkout.ts`), so pre-signup history never asks and a run made while logged out still asks after the next login. While any run has it, a card tops the Dashboard (oldest first, "1 of N", **Choose type**; 2+ → **Set all N ›** opens All runs in Select mode with those runs checked, via the `bulk` route param). Any `setType` clears it.

- **Colours (RA-65, spec `docs/superpowers/specs/2026-12-25-type-colors-design.md`):** More → Run types (`app/run-types.tsx`) → `useRunTypeStore.setColor(id, hue)`. The colour is only `run_types.hue`: +360 = light, +720 = dark, so it needed no migration, reaches friends and coaches through the functions that send the hue, and an older app shows the same hue at normal brightness. `src/runtypes/runTypes.ts` (pure, self-check `node src/runtypes/runTypes.check.ts`): `recolor()` swaps when another type has the colour; `inOrder()` is the order of types everywhere (default types, then by name), never the hue.

### Run sub-types (RA-42)

Spec: `docs/superpowers/specs/2026-11-28-run-sub-type-design.md`. Plan: `docs/superpowers/plans/2026-11-28-run-sub-type.md`.
- **Model:** `runs.sub_type` (jsonb / SQLite TEXT, v10) = blocks; block = reps × steps; step = km or sec + effort (fast / steady / easy / rest). `{ blocks: [] }` = "None". Label and match key are computed in `src/subtypes/subtypes.ts`, never stored.
- **No pace, one entry per workout (Bar, 2026-12-18):** a sub-type is only reps, distance / time, recovery and effort, so the same workout at another pace is the same sub-type; names never show a pace. `key()` = the steps in running order (`flat()`), so 8 × 400 m typed one by one, as 7 + 1 or as 4 + 4 is one sub-type; rests at the two ends don't count, and one effort all through = plain Work. Another recovery = another sub-type. `short()` folds the name ("8 × 400 m / 1:30 min"); whole-session repeats, and equal blocks back to back (4 × 400 + 4 × 400 → 8 × 400); a block in between, rest or work, keeps them apart, and any other mix keeps its blocks and `inUse()` lists the shortest one. Display only, saved rows are not rewritten. **Blocks at different paces stay apart (Bar, 2026-12-18):** the same step at two paces (4 × 400 m at 5:00 + 4 × 400 m at 4:40; `paceSec` per step, typed in the Builder or from the Watch plan) is two blocks, and `key()` (filters, Recent) tells it from 8 × 400 m; the figures themselves don't count (`paceMarks()`). `workoutKey()` ignores pace: the run screen's Compare list shows the same sub-type first, then the same workout at other paces, then the rest of the type. Picking a Recent entry (`reuse()`) opens its blocks with empty paces; equal blocks without a pace count as one and the Builder says so (`hasTwins()`).
- **Effective = saved ?? detected.** Detection from Watch steps: warm-up / cool-down never count (slow steps at the ends dropped, and a first/last work step > 15 s/km slower than the main set; a single main step = tempo → its own distance or time, not the run total), reps matched with tolerance (km ±10 % or time ±3 s, median per position), time vs distance = whichever is round and steady (a Watch goal ends on its number; tie → distance), all-steady runs skipped. No steps → the type's most-used sub-type if it has several steps, else race distance (±3 %), else a 5-minute time goal (`45 min`), else the distance to the nearest 0.5 km. Detected values are shown, never written. Confirm (New run card step 2) or Save (sheet `app/run/[id]/sub-type.tsx`) writes. `useEffectiveSubTypes()` computes all runs once per store change.
- **From the plan (RA-40):** `detect()` uses `fromGoals()` first: exact planned goals and planned reps (a run stopped early keeps them), returns null (→ guess) when the first iteration is incomplete or the plan has more than 50 iterations. Guessing only without a plan. Run Detail Target pace reads only the Watch plan's own targets (`segments[].goal.paceSec`).
- **Plain Work effort (Bar, 2026-12-09):** effort also has `work` = a work step with no intensity (the default). `detect(run, typeDefault, fartlek)` keeps the guessed Fast / Steady / Easy only on runs whose type is named "Fartlek" (`isFartlek`, `fartlekIds`; by name, like RA-15), else returns `plain()` (F/S/E → work, Rest kept), so Confirm saves Work / Rest. A step the Watch plan calls recovery becomes Rest there, never Work, even with a target pace near the work pace: 5 × (500 m + 500 m recovery) stays 5 reps (Bar, 2026-12-19). The internal guess (`compress`, `plan.ts` `goal.effort`) still uses F/S. Reps / Single forms build `work`; a sub-type with efforts opens in Builder (`tabFor`) so a re-save keeps them. Old guessed efforts were cleaned once by `supabase/migrations/2026-12-09-plain-work-effort.sql` (not an app backfill: meta flags are wiped on logout). Spec `docs/superpowers/specs/2026-12-09-plain-work-effort-design.md`.
- **Walk before the session (Bar, 2026-12-08):** `fromGoals()` drops rest steps before the first work / easy step in one-off blocks (a walk between the warm-up and the first rep); a rest inside repeats and an easy-pace start stay. Only a walk → null (guess).
- **Step figures as Fitness shows them (Bar, 2026-12-08):** a Watch step that reached its planned goal shows the goal — 200 m (pace = real time ÷ 200 m) or 2:30 — not HealthKit's stored 209 m / 2:29 (distance chunks run past the step end). `shownStep()` / `shownPace()` in `src/utils/step.ts` (self-check `node src/utils/step.check.ts`, tolerances shared with `plan.ts`: ±10 % or ±25 m, ±5 s); used by the Structure table, the segments screen, the pace chart and Target pace. Display only: stored segments, splits, totals and average pace unchanged.
- **Target pace rows are named (Bar, 2026-12-08):** `targetVsActual()` returns `name` = the step's planned amount ("800 meters", "4 minutes"); Run Detail shows "1 · 800 m" in the Rep column.
- **Writes:** `useRunStore.setSubType(id, sub)` (refuses invalid via `subProblem`). `setType` clears a saved sub-type when the type changes. HealthKit inserts never contain `sub_type`.
- **Presets per run type (Bar, 2026-12-18):** `PRESETS` has four groups (Intervals, Fartlek, Race, Hills); the editor opens on `presetGroup(typeName)`: the type's own group by its name, none selected for Long / Tempo / Easy / Recovery, Intervals for a type the user named. A switch above the chips shows the other groups; it never changes the run's type. A renamed type counts as the user's own.
- **Used by:** Run Detail chip + Target pace table (target vs Watch reps), All runs Sub-type filter + row label, Compare (same sub-type first). km only until RA-6.

### Auto run type (RA-15)

- `src/autotype/suggest.ts` (pure, self-check `node src/autotype/suggest.check.ts`): `suggestType(run, runs, types) → { typeId, reason } | null`. Only the Dashboard New run card calls it, for new runs (`needs_type`); old runs aren't suggested.
- Order, first answer wins: (1) **learned** — ≥ 3 typed runs of the same plan shape with distance ±25 % and pace ±20 s/km, ≥ ⅔ one type; (2) **plan shape** (`shape()` from `segments[].goal`: interval → Hills if every work step ≤ 2 min / 500 m and ≥ 10 m/km climbing, else Interval; mixed efforts, no rest → Fartlek; one steady block → Tempo only if its work is ≥ 15 s/km faster than usual, else on to (3) — `plan.ts` marks every single work step steady; all-easy plan = no plan); (3) **history**, no plan or a non-Tempo steady plan, medians of the 56 days before: Race (race distance ±2 %, ≥ 15 s/km faster), Long (≥ 1.5× distance), Easy (pace ≥ usual − 10 s/km, HR ≤ usual + 5); (4) null → the plain picker.
- Rules match default type names (case-insensitive); a renamed / deleted type gives no rule answer, the learned step picks up the new name. Missing data → the rule skips.
- **One tap (2026-12-08):** the card runs `detect()` for the suggested type (`{ ...run, typeId }`, `defaultFor`), lists the blocks (`blockLabels()`, max 3 lines) and Confirm calls `setType` then `setSubType` — no separate sub-type step. Edit blocks = `setType` + the sub-type sheet; Change keeps the RA-42 step 2.
- Nothing is stored: learning examples = runs with a `typeId` (set via `setType`). No schema change. Thresholds are constants at the top of `suggest.ts`. `POST /suggest-type` (Phase 2) could replace `suggestType()` later.

### Search (RA-35)

All runs search, on the phone only (runs are already in memory; works offline, nothing stored). Spec `docs/superpowers/specs/2026-11-29-search-design.md`.
- `src/search/search.ts` (pure): `candidates(term)` reads a term as every metric it could mean (km, min, pace, time, bpm, spm, m climb, kcal, °, month, year, day + month, text); `suggest()` keeps readings with ≥ 1 run, in a fixed most-commonly-searched order (km first, ° last), not by count; `matches()` uses near-value tolerances (km / time ±5%, pace ±10 s/km, HR / cadence ±5, climb ±20%, kcal ±10%, temp ±2°); text = name, notes, type, sub-type. `splitDraft()` decides when a typed space turns a term into a pill (a number waits while the next word could be a unit or month).
- State: the hook `useRunSearch()` (`src/runs/useRunSearch.ts`) takes `{ runs, types, typeMap, eff }` and holds search, filters, sort and All time, so the Runs tab and a coach's search of one trainee (RA-88) share it; the chip rows are `src/components/RunSearchChips.tsx`. Native search bar, set / cleared through its ref: pills + the term being typed (its first chip) filter runs before the sub-type filter and `buildSections`, so sort, month headers and bulk Select all follow. `RunCard` `extra` shows a matched metric the row doesn't show.
- Units are km / °C until RA-6.

### Filters (RA-17)

All runs filters, phone only, nothing stored (reset on restart). Spec `docs/superpowers/specs/2026-12-09-sub-filters-design.md`.
- `src/runs/filters.ts` (pure): `RunFilters` = types, subKeys (`key()` of the effective sub-type), km and sec ranges. `keep()`: any-of inside a group, all groups must match, ranges inclusive and open-ended (min > max swapped). `subOptions()` merges `inUse()` of every ticked type. `chips()` = one label per active group.
- `src/components/FiltersSheet.tsx`: page-sheet modal, edits apply live; Reset / Done. `useRunSearch()` drops picks that no longer exist (unticked or deleted type, a sub-type no run has any more) each render, so a pick can't get stuck.
- Order: search → filters → `buildSections(runs, keep, sort, allTime)`. All time = one headerless section sorted across months. With any filter on, the month header's second line is "● Filtered" + stats of the shown runs (the compare picker keeps its single-type badge via `typeBadge()`).
- Known simplification: a ticked sub-type hides runs of other ticked types that don't have it.

### Sync (RA-34)

- **Write:** `writeChange(tbl, 'insert' | 'update', row)` updates the local row and adds a `pending_ops` row in one SQLite transaction; the store reloads, then `syncNow()` runs in the background.
- **Push:** ops oldest-first. Insert = upsert ignoring duplicates (runs on `user_id,id`), update = only the patched fields. Network/401/408/429/5xx → stop, retry next sync. Other errors, or an update matching no row → op marked `failed` (kept, skipped).
- **Pull:** per table, rows with server `updated_at` ≥ last pull − 60 s (keyset paging, 1000/page). Rows with unsent *updates* are skipped (local wins); a pending insert for a row the cloud already has is dropped in favour of the cloud row.
- **When:** login, app foreground, after each change. Single-flight; never throws.
- **Logout:** More (Log out) pushes first and warns if changes are unsent; an explicit logout or account deletion then runs `clearAll()` (an epoch counter stops a sync that was still running). A forced sign-out (e.g. rejected refresh token) only empties the stores, so unsent edits survive and push when the same user logs back in. Local data has an `owner`; a different user logging in starts clean.
- **Limits:** last write wins per field; `edits` merges as one field.
- **Tables:** `profiles` → `shoes` → `run_types` → `runs` → `targets` (parents first: `runs.shoe_id` and `run_types.default_shoe_id` point at `shoes`). `profiles` is keyed by `user_id` in the cloud and by `id` (= user id) locally; `cloudKey` / `fromCloud` in `src/db/merge.ts` map between them. SQLite schema v9.

### Shoes (RA-8)

Spec: `docs/superpowers/specs/2026-11-23-shoes-design.md`. Plan: `docs/superpowers/plans/2026-11-24-shoes.md`.
- **Per user (synced):** `shoes` (`id`, `brand`, `model`, `name`, `color`, `in_use_from`, `limit_km`, `extra_km`, `retired`, `alert_level` 0/90/100, `card_dismissed` 0/90/100, `updated_at`; RLS own rows). `runs.shoe_id` (one shoe per run) and `run_types.default_shoe_id` (at most one default per type), both nullable, `on delete set null`. SQLite v9 adds the table and both columns (checks the real column, like v8).
- **Catalogue (shared, read-only):** `shoe_brands` (`name`, `sort`) and `shoe_models` (`brand_id`, `name`, `recommended_km`): 21 brands, 284 models, no version numbers in names. `select` for `authenticated`, no write policies (SQL Editor only). Seed `supabase/migrations/2026-11-24-shoe-catalogue.sql` is generated by `scripts/gen-shoe-catalogue.mjs` from the spec appendix. The app fetches it only when Add shoe opens (`src/api/shoes.ts`, 8 s timeout); offline or on error brand and model are typed. Not stored in SQLite.
- **Logos:** public Storage bucket `brand-logos`, file = brand name lowercase, non-alphanumerics → `-` (`nike.png`, `new-balance.png`). The same files are in the app (`assets/brand-logos`, see Pictures in the app), so they show at once; the bucket only serves brands added later. No file: the brand's initials.
- **Computed, never stored:** shoe distance = sum of its runs' `distanceKm` (edits applied) + `extra_km`; percent; level (90 / 100); run count, average pace, last used (`src/shoes/shoes.ts`).
- **Default shoe:** `setType` fills `shoe_id` from the type's default only on runs with no shoe (and only if the default is active). It writes the shoe as its own outbox op, next to the type op. Changing one run's shoe never changes the default. Retire clears the default on every type that points to the shoe.
- **Alerts:** a shoe whose level rises above `alert_level` shows one pop-up (90 %: OK · 100 %: Retire / Close), then `alert_level` is saved, so it is not repeated on another phone. `card_dismissed` does the same for the Dashboard card. `checkShoeAlerts()` runs after a run gets a shoe, after `setType`, after the past-runs step and after a shoe is saved.
- **`editShoe(id, patch)`** (`src/shoes/alerts.ts`) is the one save path for editing an existing shoe: a new limit or extra km lowers the remembered alert levels (so alerts can fire again), then the check runs.
- **Invalid writes:** the store refuses a bad shoe (`shoeProblem` in `shoes.ts`: empty brand / model / in-use-from, limit ≤ 0, extra km < 0), so a bad op never enters the outbox (it would be marked `failed` for good).
- **HealthKit import:** inserts leave `shoe_id` out when it is null, so a re-import never touches a run's shoe.
- **Past runs:** a new shoe with an "in use from" before today offers the shoe-less runs since then (all ticked); Done assigns them and saves `extra_km = typed distance − ticked runs` (never below 0).
- **Not built:** shoe photos, deleting a shoe (Edit covers mistakes), filtering runs by shoe, km / mi.

### Insights (RA-29)

The Health tab shows 25 Apple Health metrics in 6 groups (heart, fitness, running form, sleep, body, activity). Spec: `docs/superpowers/specs/2026-11-23-health-data-design.md`.
- **Read live, nothing stored.** `src/healthkit/insights.ts` reads HealthKit; `useInsightsStore` caches the last 91 days in memory (re-read on focus/foreground at most every 10 min, pull-to-refresh forces it). The detail screen reads its own period (Month / 3 months / Year / All) directly.
- **Only the layout is stored:** `profiles.insights_layout` (`{hidden, order}`), changed on the Edit screen through `writeChange` + `syncNow`.
- A metric with no data is hidden on the tab (and marked "No data in Health" in Edit). Denied permission looks the same as no data, so the tab shows "Allow Apple Health access…".
- Pure maths (buckets, 30-vs-prior-30 compare, sleep nights, card text) lives in `src/insights/summary.ts`.

## Smart Insights (RA-45)

- **Flow:** runs (SQLite) + Health (`useInsightsStore`, 91 days + 365 days of steps) → `src/facts/` → `src/insights/rules.ts` (13 rules → Findings, `null` = too little data) → `rank.ts` (2 linked cards, hero, groups, group leaders) → `phrases.ts` (daily edition) → `useFeed()`. Computed in memory; nothing stored.
- **Quiet rules:** the streak card is hidden when the usual week (median of the last 8 full weeks) is 0 runs and there is no streak. The steps record needs a change of at least 10% and says "since you started tracking" unless a full year of steps exists.
- **Wording (option A):** slot sentences + whole sentences from a fixed table, shuffled by hash(date + insight); openings unique per feed; guideline lines fixed (R2, H3). `BANNED` whole words are rejected by the check.
- **Later (B):** an LLM (paid cloud or free on-device, e.g. llama.cpp) may replace `word()` only, fed the same Findings, guidelines in its prompt, output checked against `BANNED`, falling back to option A.
- **RA-15:** a small on-device classifier on `runFacts()` features, not an LLM.

## Run insights (RA-36)

1–3 facts about one run on the run screen, in place of the old "Fastest km" line. Facts only, never a verdict. Computed in memory, nothing stored. Spec `docs/superpowers/specs/2026-12-13-run-insights-design.md`.
- **Flow:** `app/run/[id].tsx` → `runInsights(run, runs, typeMap)` (`src/runinsights/index.ts`) → `rules.ts` `findings()` → `pickShown()` → `phrases.ts` `word()`. Pure; self-check `node src/runinsights/runinsights.check.ts`.
- **Facts** (score ≥ 1 = notable): pacing split (2nd vs 1st half by distance, |Δ| ÷ 10 s/km), HR drift (last vs first third of `hrCurve` after a 10 % warm-up, only at a pace within 5 %, % ÷ 5), longest / quickest (±15 % distance) / warmest–coldest "since…" vs earlier runs (record = 2, else days ÷ 90 capped at 2, under 30 days = nothing; a tie is no record), interval reps (fixed 1.5), fastest km (0.5, last resort).
- **Interval run** = ≥ 3 work steps (`kindOf`, not "Open") and a recovery step; split and drift are skipped on it.
- **Earlier runs** = started before this one (`startedAt ?? date`), so an old run shows what was true then. The other run's type is named when it differs ("(a Long run)").
- **Ranking:** best score first, up to 3 with score ≥ 1; none notable → the single best, fastest km only as last resort. The first fact is a card, the rest plain rows.
- **Wording:** only from the `PHRASES` table; variant = `hash(run.id + key)`, so a run always reads the same; every template is checked against `BANNED`.
- **Taps:** split / fastest km → Splits, reps → Segments, drift → scrolls to the HR chart, "since…" facts → the other run.

## How it felt (RA-79, RA-80)

Spec `docs/superpowers/specs/2026-12-25-run-screen-design.md`, migration `supabase/migrations/2026-12-25-run-screen.sql`.

- **Data:** `runs.rpe` (1–10) and `runs.notes`. Both are the user's: an import or backfill never writes them (tripwire in `src/db/sync.check.ts`). Not called "effort" in the data, because steps use that word for Fast / Steady / Easy.
- **Change them only through `setFeel(id, patch)`** (`useRunStore`), with `feelPatch()` so only what changed since the sheet opened is written.
- **Screens:** `FeelCard` on the run screen, `/run/[id]/feel` with `EffortSteps` (full screen: a sheet would follow a finger sliding down), last step of the New run card on Home (screen state only).
- **Who sees it:** a coach always gets both; a friend gets effort with the share `effort` and notes with `notes`.
- **Not read:** the Apple Watch's own effort rating (needs a new Health permission; imports wait until that prompt is answered).

## Achievements (RA-37)

28 badges earned from the saved runs, each with a gold / silver / bronze podium, and a full-screen moment for something new. Spec `docs/superpowers/specs/2026-12-15-achievements-design.md`.
- **Flow:** distance samples → `bests.ts` (`throughMarks` → `fastest`) → `runs.bests` → `achievements(runs, weekStart, today)` (`src/achievements/badges.ts`) → `useAchievements()` (one cached result, since run cards use it in long lists) → screens. Pure parts checked by `node src/achievements/achievements.check.ts`; the stretches in `node src/healthkit/import.check.ts`.
- **Families:** distances 5K … 50K (fastest stretch anywhere in a run), longest distance / time, week streaks 1+ … 7+, month streaks 8+ … 20+, lifetime totals 100 … 5,000 km, 100 / 200 km months. Badge numbers are always km; records follow the user's unit. A value that can change is written under the badge, never on it.
- **`runs.bests`** = `{ "5": 1471, "10": 3068 }`, active seconds per badge distance the run contains; null = not measured → the same `fastest()` runs on the km splits. Samples alone are blurred (RA-40), so the line is bent through Apple's km marks. HealthKit-derived: only the import and `bests_backfill_1` write it.
- **Rules:** edited distance or time → average pace, the measured stretch no longer fits. Ties → the earlier run. The current week / month counts once it reaches the level and breaks nothing until it is over. Deleting or editing a run updates everything, because badges and podiums aren't stored.
- **Progress:** `Standing.progress` towards `badge.n` (runs this week / month, km this month, km so far); text from `progressText()`, bar `src/components/ProgressBar.tsx`.
- **What is new:** `news.ts` compares with `profiles.badges_seen` (`{ "d5": 1471, "w3": 1 }`; synced, so a new phone doesn't celebrate again). News = a new badge, or a new 1st place in Distances / Longest. 1–2 → one screen each, more → "You earned N achievements". Worse values are stored silently.
- **Order:** sync → import → bests backfill done → `useNews.check()`. It also needs the `synced` flag (every table pulled once this login). Earlier, split times would be "beaten" by the exact ones of the same run.
- **Opening it:** `useMoment()` in `app/(tabs)/_layout.tsx`, only while the tabs are in front; `hold` is set while the Filters sheet is open. **A new RN `<Modal>` on a tab must set `hold` too.** Buttons use `router.replace`: a card opened above a full-screen modal is drawn behind it. `badges_seen` is saved when the screen opens.

### HealthKit import (RA-3)

- **Permission:** one read-only prompt for workouts, HR, distance, steps and body data (DOB, sex, height, weight, resting HR, VO2max). `needsHealthPrompt()` asks iOS whether it is still to come (per install). iOS never reveals a refused *read*, so refused = no data. "Not now" is stored as `health_skipped` in `sync_state`; Settings offers Connect while iOS can still prompt.
- **When:** after the Health screen's Connect, then on login / app foreground (after `syncNow()`, so cloud runs are known) and on pull-to-refresh in All runs. Single-flight; never throws; does nothing until the prompt has been shown.
- **What:** anchored workout query (running only, anchor `healthkit_anchor` in `sync_state`). Workouts < 0.1 km or < 60 s are skipped. Every detail (splits, HR min/avg/max, HR histogram, HR curve, cadence, elevation, weather) is computed once at import by `mapWorkout` and stored; `segments` stay null (follow-up ticket).
- **Duplicates:** same UUID already saved → skip. Same run written by several apps (Watch + Strava) → overlapping time range = duplicate; the Apple Watch copy wins, else the earliest (`pickNew`). User source choice → RA-12.
- **Sources:** distance and step samples are taken only from the workout's own source (iPhone and Watch both log them); HR from all sources.
- **Start date:** `profiles.runs_from` (null = all), asked on the Health screen before Apple's prompt (its "all time" is the right answer there; the app does the filtering) and changed in Preferences through `changeRunsFrom()`. Older workouts aren't imported; runs already saved stay in the DB but `loadRuns()` leaves them out, so every screen, stat, shoe total and achievement ignores them. An earlier date resets the anchor and the bests backfill and imports again. Never read `runs` around `loadRuns()` (tripwire in `sync.check.ts`).
- **Anchor rule:** saved at the end of a successful import, and only if an anchor already existed or the query returned workouts. An interrupted import re-reads and skips what was saved. An anchor saved while access was refused would otherwise hide the whole history once access is turned on.
- **Expo Go:** the native module is imported lazily (`src/healthkit/native.ts`), so Expo Go runs without it: no Health screen, import is a no-op.
- **Zones** are not stored: the import saves `hr_hist` (seconds per bpm), and zones are computed on screen (see HR zones).
- **HR chart:** the import saves `hr_curve`: the run's active time cut into 80 slices, [min, max] bpm per slice (~1 KB). HR during pauses is left out, so the x axis is active time like the splits; an empty slice copies the one before. `HrRangeBarsChart` draws it on Run Detail and the Heart Rate screen. No HR → null → no chart (never a generated line).
- **Matches Fitness:** splits = Apple's own km segment events (type 7) minus pauses (fallback: rebuilt from distance samples); HR avg/min/max = the workout's HR statistic; calories = `totalEnergyBurned` (active kcal); time/elevation/temperature/calories truncated like Fitness; `date` in the run's `HKTimeZone`.
- **Intervals:** custom-workout steps = workout `activities` → `segments` "Step N" (+ "Open"), coloured rep/rest by pace group. HealthKit's API here has no step names. Step distance = the Watch's own per step (`getStepKm` in `modules/workout-plan`, `withStepKm` in `mapWorkout.ts`); without it, distance samples prorated over the step, which smear across steps.
- **Workout plans (RA-40):** Watch custom workouts carry a WorkoutKit plan. `modules/workout-plan` (local Expo module, Swift, needs the dev build) returns it (`getPlan`, `src/healthkit/native.ts`; null in Expo Go). `applyPlan` (`src/healthkit/plan.ts`, self-check `node src/healthkit/plan.check.ts`) unrolls the plan and, when it fits, sets segment type, label (plan step kind + planned amount: "Work · 800 m", "Recovery · 90 s"; Warm-up / Cool-down; open steps just Work / Recovery) and `goal`. Fit: no more recorded steps than planned (the trailing "Open" segment is not a plan step), at most 1 missed goal (time ±5 s, distance ±10 % or ±25 m against the Watch's own step distance), the last recorded step unchecked; else the segments stay guessed. Open-goal steps get no `goal`; every other step keeps its own (an open "get ready" block no longer drops the plan's goals). Run detail's Target pace uses the steps' plan `paceSec` first, then the sub-type's. Applied on import for runs with 2+ activities, plus a one-off backfill of saved runs (meta `plan_backfill_5`, oldest first, only when the module exists). **Effort levels (2026-11-29):** work steps get Fast / Steady / Easy. Reference paces = the work steps (`goal.kind === 'work'`, goal reached) of plan runs with 2+ work steps in the 56 days before the run (`historyFor`), grouped by pace jumps ≥ 20 s/km; used only with ≥ 10 steps and 3+ groups, each step taking the nearest. Otherwise the run's own paces, same grouping: fastest Fast; 3+ groups → slowest Easy, middle Steady; 2 groups → Steady within 65 s/km of Fast, else Easy. Plan target pace wins over the pace run; a single work step stays Steady; a recovery is Rest unless the plan gives it a float pace. Decided at import, so old runs keep the levels of their own time. Runs without a plan keep fast / rest. Spec `docs/superpowers/specs/2026-11-29-effort-levels-design.md`.
- **Cadence + stride (RA-43):** stride = Apple's `RunningStrideLength` samples (Watch Series 6+ / SE 2+, watchOS 9+; workout's own source), mean weighted by duration (`strideIn` in `mapWorkout.ts`). Run: `runs.stride_m` (cloud column, SQLite v11). Splits: `cadence` + `strideM` inside the `splits` JSON, from the split's time window (`form`). Cadence (run and split) = steps minus those walked while paused, ÷ active minutes (`activeSteps`). No samples → null → the card shows "No data" + "Tap to see why ›" (an Alert explains: Watch model / watchOS, or Health access), Splits cells "—". Saved runs: one-off backfill (meta `stride_backfill_1`) rewrites only `splits` (never with fewer rows), `stride_m` and `cadence`; done once a run had stride, or after 3 starts without any (`stride_backfill_tries`). Run screen: CADENCE / STRIDE stat cards; Splits screen: two columns. Spec `docs/superpowers/specs/2026-12-13-cadence-stride-design.md`.
- **Indoor (RA-77):** `HKIndoorWorkout` in the workout's metadata → `runs.indoor`. One-off `indoor_backfill_1`: one query for the workouts, no samples; only indoor runs are written. The Watch marks every "Indoor Run" the same way, so an indoor track also says "Treadmill".
- **Re-import:** mapping changes don't touch runs already saved (insert-if-missing). During development, delete cloud runs and log out/in to re-import.

## Year recap (RA-69)

Spec `docs/superpowers/specs/2026-12-25-year-recap-design.md`. Computed from `loadRuns()`, nothing stored except `sync_state` `recap_closed:<year>` (Home card closed; per phone, a logout wipes it). Needs build 1.6.0: earlier ones can't draw filled shapes or lines with several parts, nor save the video. Video and new cards: spec `docs/superpowers/specs/2026-12-25-recap-video-design.md`.
- **Facts:** `yearFacts()` in `src/recap/recap.ts`. A year needs 5 runs. Runs → Progress lists every year, the current one "so far" (`recapYears()`); Home offers it from Dec 26 to Jan 14 (`homeYear()`). Best times come from `timeFor()`, as for the badges. A card with nothing to say isn't made.
- **Cards:** `cardsOf()` in `src/recap/cards.ts` returns cards with `at(t)`: the scene (same type as Share run) `t` ms after the start. `RecapCard` draws `at(t)` while it plays; the shared picture is `at(Infinity)` drawn by `RunShare.swift`. One source, so they can't differ. Allowed are lines, filled shapes (`fill`) and centred texts with `opacity` and `scale`; nothing else, because Swift only draws these. The order of the cards is Bar's.
- **Video:** `filmOf()` in `src/recap/film.ts` puts an opening, every card (motion + 1.5 s of rest), the sweeps between them and the bars into one `at(t)`. `Story` (`RecapCard.tsx`) plays it full screen; `jump()` in `film.ts` says where a tap goes. The single cards are a page of their own (`[year]/cards.tsx`, data from `useRecap()`): never change `headerShown` on an open full-screen modal, react-native-screens then rebuilds the page and its state is lost. The file is made on Save / More: `makeFilm()` (`src/share/share.ts`) sends `shots(30)` to `filmStart` / `filmAdd` / `filmEnd` in `RunShare.swift`, four pictures per call, and waits each time. The looks stay in JS. `joined()` turns neighbours with the same colour and width into one line with `parts`: Expo converts every line on the JS thread, and a year is hundreds of dots.
- **`Recorder`** in `RunShare.swift` writes the mp4 for both the film and the replay of Share run. A cancelled or failed film is removed by the call that notices it, so JS always makes one more call after a cancel.
- **Dots are very short lines** with round ends: the native `dot()` puts white under every dot, which would leave a light edge on red.
- The still dots of the year card have their own SVG layer, so a frame draws only what moves.
- `CardDeck` (swiping) and `ShareActions` (Copy, Save, More; `useShare()` for the story's own buttons) are shared with Share run.

## Notifications (RA-59)

Spec `docs/superpowers/specs/2026-12-25-notifications-design.md` (every message, default and limit). Needs build 1.6.0 (`expo-notifications`) and `supabase/migrations/2026-12-25-notifications.sql`.
- **Rules:** `src/notify/notify.ts` (pure, `node src/notify/notify.check.ts`). `profiles.notify` holds only what differs from the default. A person's own switch (`friendships.requester_notify` / `addressee_notify`, `coachings.notify`) is stronger than the general one; null follows it. The SQL functions apply the same defaults: change both together.
- **Reminder and year recap** are local notifications planned by the phone (`src/notify/native.ts`, the only file that loads `expo-notifications`, lazily). The reminder (`src/notify/remind.ts`, text in `reminderOf()`) comes 1 hour after a run loaded if it has no type or no effort. The runs it waits for are in `sync_state` (`reminders`); every change of the run store plans it again, so it asks only for what is still open and goes when nothing is. Runs that loaded together share one message; a first import gets none.
- **Buttons** (hold a message; Bar, 2026-12-27): `BUTTONS` in `notify.ts` for messages from the server, whose kind goes along as `categoryId` (`private.tell()`, `supabase/migrations/2026-12-27-notification-buttons.sql`); what each does is in `src/notify/buttons.ts`. All open the app on purpose: iOS doesn't pass on a button that works without the app once the app is closed. Accept never shares by itself: a friend opens the choice of what they see, a coach shows `COACH_SEES` first. I'm in asks for the distance as in the app; No thanks and Give kudos answer at once.
- **The reminder's button** "Confirm type: Long" accepts only the type and saves what Confirm on the New run card saves (`confirmType()`; both take the guess from `guessType()`, `src/autotype/guess.ts`), then opens the rating if it is missing. "Open app to rate" is the other one: the effort is a number from 1 to 10, so it is never a button.
- **People:** database triggers → `private.tell()` → `private.send()` (`pg_net`) → Expo → Apple. A trigger catches every error, so a failed message never undoes a request, kudos, target or run. `private.tell_run()` repeats the rules of `private.friend_runs` / `private.trainee_runs` from the runner's side: change them together. Night (22–7 at the receiver) arrives without sound, and so do repeats within an hour: one sound per runner, and per coach for targets, however many runs or targets. Daily review: `pg_cron` every 15 minutes → `private.send_reviews()`.
- **Phones:** `public.devices`, written only by `register_device()` (every opening) and `forget_device()` (logout). A token belongs to the last user who logged in on that phone.
- **Taps** carry a kind and ids; `routeOf()` turns them into a page, anything unknown opens Home. Handled in `app/(tabs)/_layout.tsx`, which exists only after login.
- **Runs load when the app is opened** (Bar, 2026-12-27). Loading in the background was tried in 1.6.0 and removed: a run came 64 minutes after it ended. Build 1.7.0 has no Health background right, so the clean-up for phones that had it is gone. The Watch can send samples after the workout, so a run read less than an hour after its end is read again at later openings (`late.ts`, `node src/healthkit/late.check.ts`): only values from samples, never less than what is saved, and a Watch plan stays when it can't be read again.
- **Survives a logout** (AsyncStorage): that this phone was asked, and the recap plan per user, so neither comes twice.
- **After any change in the SQL** run `supabase/tests/notifications.sql` and the five others.

## Personal targets (RA-23)

- **Stored:** only what the user set, in the synced `targets` table (SQLite v14). Progress, reached periods and medals are computed from the runs by `standing()`, so deleting or editing a run corrects them.
- **Kinds:** `km` and `runs` = a total per calendar week / month / year, Once or Repeat, counting the whole period. `run` = one run with a distance, a time or both, from the day it was made, with an optional last day.
- **Timed distance:** fastest stretch anywhere in a run, `timeForKm()` in `src/achievements/badges.ts`: measured `bests` for badge distances (± 10 m), km splits for others.
- **States:** running · passed (time ran out) · done (reached for good or stopped, only medals left). Home and the active list show `isActive()`: running and not reached yet. A reached Repeat target stays `running` with `now` set and is back when its next period starts.
- **Reached list (RA-58):** `reachedList()` = one entry per medal, newest first; a waiting Repeat target is edited or stopped from its newest entry (⋯), a done one is removed there with all its medals (✕). Spec `docs/superpowers/specs/2026-12-19-target-reached-design.md`.
- **Swipe:** active, passed and waiting targets show Edit + Delete, done ones Delete. Deleting a running target that has medals offers Stop (keeps them) first.
- **Suggestions:** + sets the target at once; tapping the text only fills the form.
- **Edit:** a target that was ever reached is stopped (`ended_on`) and replaced, so old medals keep their amount. Never reached: changed in place, and a period target then starts today (`startAfterEdit()`). `deleted` is a flag, because a pull can't report a missing row.
- **Moment:** reached targets wait in `useNews.targets` and open before the badge moment. `celebrated_on` is the date of the celebrated run; it follows the account.
- **Order:** `position`, lowest = main target.
- **Set by a coach (RA-54):** `set_by` = the coach (null = personal), `notice` = `new` / `changed` until the user opened the bell. The trainee can only make it main or remove it; the trigger `guard` on the table enforces that for every app version. When coaching ends or the coach's account goes, `set_by` is cleared and the target is personal. See Coach.

---

## Races and calendar (RA-67, RA-68)

Spec `docs/superpowers/specs/2026-12-25-races-calendar-design.md`.

- **`races`:** the shared list, one row per edition, read-only for the app. Source: `supabase/race-data/races.json` → `node scripts/gen-races.mjs` → `…-races-data.sql`, run in the SQL Editor (only changed rows are written). An `id` never changes, because users' races point at it; a race that is off gets `cancelled`, never a deleted row. Each date was read on the race's own page (`source_url`, `checked_on`); `confirmed = false` shows "Date not confirmed yet".
- **`my_races`:** own rows, synced through the outbox like targets. `race_id` null = added by hand. With a `race_id` the facts always come from `races` (`mine()`), so a date that moves there moves on every phone. The same race twice (two phones offline) is allowed and shown once.
- **Sync:** `races` is only pulled, with `gt` instead of the one-minute overlap: its rows share one `updated_at` and would all come again each time.
- **Pure logic:** `src/races/races.ts` (tile per day, number on top, which run was the race, light at the start; `node src/races/races.check.ts`), `src/races/countdown.ts` (wall time in a time zone → moment; `node src/races/countdown.check.ts`).
- **Time:** a distance has its own start, and its own `date` when it isn't run on the race's day. No start: 00:00 of the race's own time zone; by hand: the phone's zone.
- **Calendar** (`app/calendar/index.tsx`, `WallCalendar`): the turning page is a box cut off along a slanted edge, its content turned back, with a drawn band of paper on the edge (`rollAt()` in `src/utils/motion.ts`). A month asked for while a page turns wins.
- **Race page** (`app/race/[id].tsx`): id = a race of the list or an own row. **Countdown** on Home (`Countdown.tsx`) reads the clock every second, only while the screen has focus; one page per race in a paging scroll view, moved by `stacked()` in `src/utils/motion.ts`.
- **Distance filter:** `groupOf()` / `inGroup()` in `races.ts`; state in the calendar page, nothing stored.
- **Race details** (registration, prices, kit, start / finish, time limits): `supabase/race-data/details.json` with the pages they were read on → `node scripts/gen-race-details.mjs` → `src/races/details.json` inside the app (no table; a change goes out by `eas update`). Only facts of this edition from the race's own pages, never guessed. Words in `src/races/facts.ts` (self-check `node src/races/facts.check.ts`): a date wins over the state that was read. Start times stay in `races.json` (the countdown needs them).
- **A race added by hand:** `addOwn()` puts its id in `useRaceStore.fresh`. The calendar keeps that race hidden until the sheet is down and its month is there, then clears `fresh` and lets tile (`pop`) and row come in. The sheet is a `formSheet` with two heights (`sheetAllowedDetents`).
- **Result:** `run_id` on `my_races`; `guessRun()` offers the longest run of that day within 10 % of the distance, for 14 days.

### Friends in races (RA-68)

- **`race_invites`** (entry = the inviter's `my_races` row, friend, `open` / `in` / `out`, joined = the friend's own row) has Row Level Security on and no grants. Three functions, called only from `src/api/races.ts`: `invite_to_race()` (accepted friends only, at most 20 per race), `answer_race()` (makes the friend's own race), `races_home()` (open invitations to me, and who runs my races with me). A target time never leaves. `my_races` keeps its own-rows-only rule.
- **Only the two people of an invitation see each other.** Two friends I added don't.
- **Triggers on `my_races`** (`private.race_changed()`) keep it right however a race changed, also by the sync: removing mine drops my invitations, removing a joined one makes it `out`, adding a race of the list myself answers every invitation to it, and a changed race by hand updates its direct copies (only the changed fields; a copy doesn't pass them on, so nothing reaches a friend's friend). The end of a friendship deletes the invitations; each keeps their own race.
- **Phone:** in memory only (`useRaceStore.home`), read when the app opens and on the calendar and race pages. `invited()` and `runnersOf()` in `src/races/races.ts` decide what shows. `invite()` syncs first, because the race must be on the server.
- **Message:** `private.tell_race()`, switch `raceInvite` (on), a tap opens the day in the calendar. Asked again after a no: another message.
- **After any change** run `supabase/tests/races.sql` and `notifications.sql`.

### Pictures in the app

City photos (`assets/race-cities`) and shoe logos (`assets/brand-logos`) are part of the app, about 15 MB, so they show at once and offline. After adding a file: `node scripts/gen-pictures.mjs` → `src/pictures.ts`. A file that isn't in the app is loaded from the Supabase bucket of the same name (`race-cities`, `brand-logos`), so a new race can have a photo before the next update; those load over the internet each time. A changed photo needs a new file name. City photos are from Wikimedia Commons (`supabase/race-data/photos.json`); the licences need the credit (`photo_credit`), which the race page shows with a link.

## Friends (RA-48)

Spec `docs/superpowers/specs/2026-12-16-friends-design.md`. First version: connect by username, sharing per friend, feed, kudos. Coach, comments and compare came after it (below); groups come later.

- **`runs` is never opened to other users.** Two reasons: a row rule can't hide single columns, and `pullSince()` downloads every row it may read, so friends' runs would land in the user's own history and totals. All access goes through `security definer` functions that check `auth.uid()`; `friendships` and `kudos` have Row Level Security on and no grants.
- **Who may see what** is decided in two places only, both in the `private` schema the app can't reach: the view `friend_runs` (accepted friends, not before the owner's `runs_from`) and `shared_run()` (starts from date, distance, time; adds each shared group). A new column in `runs` stays private until it is added there. After any change run `supabase/tests/friends.sql`.
- **Sharing groups** (`SHARES` in `src/friends/friends.ts` = the check on `friendships` = `shared_run()`): route (label "Map"), type, splits, hr, elevation, cadence, notes, effort, shoe. All off by default. `indoor` comes with route, because the treadmill takes the map's place. The map: see Routes. Heart rate and cadence inside splits and steps follow their own switch.
- **Edits:** friends get the corrected values (`runs.edits`), never the raw ones.
- **Zones:** `profiles.zone_starts` is `useZoneStarts()` saved by the owner's phone (`useSavedZones()` in the tab layout). The server sends a friend only the five totals.
- **Memory only:** `useFriendsStore` keeps friends' data out of SQLite and is emptied on logout. Needs internet; loads when the app opens, returns to the front, or the Friends side opens.
- **Username:** mandatory (`isComplete()`), unique. `claimUsername()` waits for the server's yes, then the normal profile save carries the same name, so a taken one never reaches the outbox.
- **Names:** friends and the receiver of a request see the full name; a search result shows "Dana K".
- **Friend and coach at once** (spec `docs/superpowers/specs/2026-12-19-people-links-design.md`): the two links stay separate tables, but a person shows in one place. A trainee's side of the friendship is always null = "not chosen": `approve_coach`, `send_request`, `approve_request` and `set_shares` keep it so, whatever the phone sends, and `friend_runs` skips null sides. So a coach sees a trainee only under Trainees, and sees nothing after coaching ends until the trainee chooses (`toChoose()`: under the bell + People dot). An empty list is a choice (basics only), null is not. The phone groups people with `inFeed()`, `justFriends()` and `linkMode()` from the flags `coachesMe` / `coachedByMe` in `friends_home()`. After any change run `supabase/tests/people-links.sql` too.
- **People tab** (spec `docs/superpowers/specs/2026-12-19-people-design.md`): Friends side = feed or list of people; the bell (`app/friends/waiting.tsx`) holds requests, choices and new kudos; `app/person/[id].tsx` is the page of a coach or friend. `waiting()` is the one rule for the bell and the tab's dot. Ending a link (question, call, reload of both stores) is only in `src/friends/endLinks.ts`. One friend's runs come from `friend_feed(who => …)` and live in that page only; the feed carries the run type only when its owner shares it. `friends_home()` gives each friend's latest visible run (`lastDay`, `lastLabel`).
- **Comments (RA-52 / RA-75)** (spec `docs/superpowers/specs/2027-01-01-comments-design.md`): tables `comments` and `comment_reports`, Row Level Security on and no grants, reached only through `run_comments`, `add_comment`, `delete_comment`, `report_comment`, `comments_seen`. `private.sees_run()` is the one rule for kudos and comments: my own run, a friend's I may see, a trainee's. Everyone who sees a run reads all its comments, also a coach's. A writer is sent as in the people search (short name, username, photo), never anything about their runs. The phone makes the id, so sending again after a timeout adds nothing; 20 per writer in 10 minutes. Ready-made comments are normal ones. After any change run `supabase/tests/comments.sql`.
- **Comments on the phone:** memory only, in the page `app/comments/[owner]/[run].tsx` (`me` = my own run). The number under a run comes with the feed, the friend's run and `trainee_data()`; `useFriendsStore.commented` keeps what the page learned until the server sends another number (`shownCount()`). New ones on my runs come in `friends_home().comments`, light the dot, and are seen once shown under the bell or on the run's comments page.
- **Reports** hide the comment for the reporter and keep a copy in `comment_reports`. Nobody is told: read the table in the dashboard.
- **Kudos** also come from a coach (`set_kudos`; counts in `trainee_data().kudos`, button `TraineeKudos`). Kudos and comments between two people are deleted when their last accepted link ends (`private.forget_kudos`).
- **Compare (RA-53)** (spec `docs/superpowers/specs/2027-01-02-friend-compare-design.md`): one of my runs with a friend's or trainee's; nothing new on the server. `useTheirs()` (`src/compare/theirs.ts`) reads a friend's run with `friend_run()` and a trainee's from `useCoachStore`, into the screen only. `CompareSide` (`src/utils/compare.ts`) = the run, its zone seconds by the runner's own zones (a friend's come ready from the server), whose it is, and what isn't shared: a field missing from the answer isn't shared, null = shared without a value. Each row of `COMPARE_METRICS` says what it does between two people (`people`).
- **SQLite v16** (15 was used by dropped RA-31 code on some phones).
- **Before the public release (RA-33):** blocking a user, limits on searches and requests; for comments also a filter for offensive text, a contact address, somebody who reads the reports, and the privacy policy.

- **Numbers on my own runs (2027-01-02):** `my_reactions()` returns kudos and comments per run of the caller in one call; kept in `useFriendsStore.mine`, asked for when Home or Runs shows, and corrected by the run screen and the comments page, which know their run's real number.

## Profile photo (RA-71)

Spec `docs/superpowers/specs/2026-12-31-profile-picture-design.md`. Needs build 1.7.0 and `supabase/migrations/2026-12-31-profile-photo.sql`.

- **Data:** `profiles.photo` = `<user id>/<random>.jpg` in the public bucket `avatars` (a check refuses anything else), null = initials. Storage rules: a user adds, lists and deletes only in their own folder. `private.person()` returns it, so anyone who finds the user by username or is linked with them sees it; anyone with the exact address can open the file.
- **Saving:** server first (`savePhoto()`, `src/api/photos.ts`): upload, set the column, delete every other file in the folder, then write the phone's copy with `setLocalPhoto()` (never the outbox). Delete account removes the files before `delete_account()`; a user removed by hand in the dashboard leaves files behind.
- **Screens:** `Face` in `Person.tsx` draws initials with the photo on top. A person passed between pages carries `photo` next to `name`. Choosing: `pickPhoto()` (iOS square crop, 512 px JPEG), from the circle on More.

## Run photo (RA-70)

Spec `docs/superpowers/specs/2027-01-01-run-photo-design.md`, plan `docs/superpowers/plans/2027-01-01-run-photo.md`. Needs build 1.7.0 and `supabase/migrations/2027-01-01-run-photo.sql`.

- **Data:** `runs.photo` = `<user id>/<run id>_<random>.jpg` in the private bucket `run-photos` (a check ties the path to the row), null = none. One photo per run. An import never writes it.
- **Who reads:** the owner; `public.can_see_run_photo(path)` lets in a friend whose shares include `photo` and the coach. `photo` travels in `shared_run()`, `friend_feed()` (with the share only) and `coached_run()`.
- **Saving:** `syncNow()`, then `saveRunPhoto()` (`src/api/photos.ts`): upload, set the column, delete the run's other files; then `setLocalRunPhoto()`, never the outbox. Delete account removes the files first; logout clears the picture cache.
- **Showing:** `RunPhoto.tsx`: the cached file by path, else a signed address (1 hour, asked for in batches). A friend who stops sharing stops new addresses; a picture already on a phone stays until logout.
- **Screens:** `RunHeader.tsx` (own, trainee's and friend's run): photo, else the map framed between the bar and the numbers (`frame()` top / bottom). Under a header the map card is last. Run cards show the photo in place of the map.

## Merged runs (RA-66)

Spec `docs/superpowers/specs/2027-01-01-merge-runs-design.md`, plan `docs/superpowers/plans/2027-01-01-merge-runs.md`. Needs `supabase/migrations/2027-01-01-merge-runs.sql` before the `eas update`; no new build.

- **Data:** the first run becomes the merged run and keeps its id. `runs.merge` = `{ parts: [{ id, uuid, km, sec, rest }], before }`: the workouts in order and the run's own values from before. The other runs get `runs.merged_into` and are hidden, never deleted. Only `src/merge/actions.ts` writes a merge, through `writeMerge()`.
- **One update:** the outbox carries only the merged run's row (the shoe separately: a deleted shoe must not stop it). The trigger `merge_changed` hides or shows the parts in the same transaction, and refuses a merge with a run that another phone merged meanwhile; `syncOnce()` then drops that change and takes all runs from the cloud. `merged_steps` ignores a label sent after an undo. Until the update is sent, `applyPulled()` leaves the parts alone.
- **Hidden:** `loadRuns()` leaves parts out, so every list, statistic, target and badge is right by itself. On the server `private.friend_runs`, `private.trainee_runs()`, `private.sees_run()` and the bell in `friends_home()` do the same. `hiddenRuns()` tells the import that they are saved already.
- **Numbers:** read again from Apple Health and joined by `joinParts()` (`src/healthkit/joinParts.ts`): the breaks become pauses. Each part's distance-over-time line (`kmLine()`, bent through Apple's km marks) is put behind the one before, and the splits (km and mile) and best times are read from that line. Best times cross a break only under a minute. `bests` is then `{}`, never null: null would make the app take a best time from the splits. Other distances and corrected runs: `timeForKm()` looks only inside what was run in one go (`rest` of the parts); a coach's phone gets `km`, `sec` and `rest` for the same answer. A part without distance samples (an app that wrote none) leaves the merged run without splits: nothing is made up.
- **Structure:** a run with steps brings them (plan blocks are numbered on), another one is a single segment with `part` = its place. The user can label it (`labelled()`); `sameLabels()` keeps the labels when the run is read again.
- **The user's fields:** `userFields()`. Corrected values become edits of the merged run.
- **Which runs:** `problem()` with the saved values, then the real breaks (30 minutes at most) once Health was read. A race result can't be merged, nor a run that is merged already.
- **Background jobs:** the second read joins all parts again; the one-time backfills skip merged runs, and none writes into a run that was merged while it was reading.
- **Routes:** `healthIds(run)` gives the workouts of a run; `fineRoute()` and `readRoutes()` take all of them. A change of `merge`, also by the sync, drops the saved route and its pictures; on the server the trigger `merged_route` deletes the copy, so the phone sends the new one. While one part has no route yet, nothing is saved for two days (the Watch may send it late).
- **Undo:** `undoRows()` writes `before` back (not the photo: a changed photo's old file is gone), and the parts are read once more at the next import.
- **Known limits:** a second phone with an older app version shows parts and merged run until it is updated; the phone that merges needs all parts in its own Apple Health.

## Coach (RA-49)

Spec `docs/superpowers/specs/2026-12-18-coach-design.md`, plan `docs/superpowers/plans/2026-12-18-coach.md`. First version, covers the coach parts of RA-49 / RA-51 / RA-52. Not yet: coach code (RA-50, Bar still decides who may coach and how), a trainee asking for a coach, comments, groups.

- **Same privacy model as Friends.** `runs`, `profiles`, `shoes` and `run_types` keep their own-rows-only rules. The table `coachings` (`coach`, `trainee`, `accepted_at`; null = waiting) has Row Level Security on and no grants; everything goes through five `security definer` functions that check `auth.uid()`: `send_coach_request`, `approve_coach` (only the trainee), `remove_coaching(coach, trainee)` (decline, cancel and remove from either side; both ids because two people can coach each other), `coach_home(week_from)` (trainees with this week and the latest run, requests both ways, coaches) and `trainee_data(trainee)` (only for an accepted coach; null = not your trainee). `friends_home()` says per friend who coaches whom.
- **What a coach reads:** every run from the trainee's `runs_from` on, built by `private.coached_run()` from an explicit field list (a new column in `runs` stays private until added there), with edits applied and `needs_type` false; the trainee's run types, shoes and zone starts. Never Health data. The coach shares nothing back. After any change run `supabase/tests/coach.sql` and `friends.sql`.
- **Memory only:** `useCoachStore` holds `home`, the loaded trainees and `seen`; emptied on logout, answers that were on their way are dropped (`epoch`). Trainees' runs never reach the run store or SQLite: `pullSince()` and the user's own totals, badges and targets would mix them in (same reason as Friends). `drop(id)` removes a trainee's runs from memory when they are removed.
- **Read with the app's own code:** `trainee_data()` sends runs in the synced-row shape, so `fromServer()` (`src/coach/coach.ts`) reads them with `rowToRun()`. A trainee's sub-types (`eff`) are worked out once there, not per screen.
- **`RunSource`** (`src/run/RunSource.tsx`): the run screen, Splits / Zones / Segments and `RunCard` call `useRunSource()`: own stores by default (no change in behaviour), a trainee's runs read-only inside `<RunSourceProvider>`. `readOnly` hides Edit, the type / sub-type / shoe pills as buttons, Share and badges; kudos can be given, and the run can be compared with one of my own (`TraineeKudos`). `useSourceStarts()` is separate because working out the zone starts scans every run. `base` is the route (`/run` or `/trainee/<id>/run`). `useSourceRoute()` gives a run's route and picture name; `maps` is false until the trainee was told that a coach sees maps. The routes under `app/trainee/[tid]/run` wrap the same screens in `TraineeRuns`.
- **Trainees side of the People tab** (`TraineesList`): search (name or `@username`), sorted by the latest run, built for ~100 trainees. "Last run today / yesterday" uses `lastDay` (the run's own date), so a run just after midnight isn't "yesterday"; `lastAt` (UTC) is for sorting and dots.
- **Swipe to remove** (`src/components/SwipeToRemove.tsx`, shared with My shoes and Targets; `edit` adds an Edit button left of the red one): trainee rows, Your coach and Friends rows. `ask(close)` shows the confirmation; `close()` slides the row back on Cancel or a failed save.
- **Lime dots:** per trainee the phone keeps one value, `seen` = the newest run start shown on their page, in `sync_state` (`getMeta` / `setMeta`; wiped when another user signs in; dates only). A run is new when it started after `seen`. Opening the page counts as seeing. A phone that never opened a page shows the dot on the row but none on the runs.
- **Trainee page:** simple cards from `summary()` (30 days, week, 8 weeks; the 8-week bars are Views like the Dashboard's week bars, not `Chart`), not the Dashboard cards, which read the user's own stores. Trainees' runs stay out of the Friends feed.
- **Search a trainee's runs (RA-88)** (spec `docs/superpowers/specs/2027-01-01-coach-search-design.md`): the magnifier on the trainee page opens `app/trainee/[tid]/runs.tsx`: `useRunSearch()` on the loaded `TraineeSet`, with the trainee's own types and sub-types. No server call, nothing stored, no selecting or comparing. `MonthHeader` reads `useSourceStarts()`, so its zone line uses the trainee's zones there and the user's own elsewhere.
- **Where coaching is managed:** the Coach card on someone's profile, opened from Find people (also when that person already sent you a friend request); a received coach request is under the bell; sent ones are at the bottom of the Trainees side; **Remove as coach** is on the coach's page and a swipe in the list.
- **Targets a coach sets (RA-54)** (spec `docs/superpowers/specs/2026-12-19-coach-targets-design.md`): rows in the trainee's own `targets`, so sync, progress and medals are the normal ones. Coaches write only through `set_coach_target()` (create, change, or replace one that was reached; at most 20 per coach and trainee) and `remove_coach_target()` (keeps a reached one for its medals); `trainee_data()` returns only the reader's own. `deleted` / `ended_on` with `set_by` still there = removed by the trainee. The coach's phone works out the progress with `standings()` on the trainee's runs, in the trainee's `week_start` (saved once by the trainee's phone, `useSavedWeek()`), and gets `bests` plus which of distance / time was corrected, so a timed target shows the same on both phones. `saveTarget()` / `removeTarget()` in `useCoachStore` read the trainee again first, because reached or not decides what happens to the medals (`wasReached()`: by the runs, or celebrated on the trainee's phone). Known limit: a run the trainee hasn't uploaded yet (offline) isn't known to the coach's phone, so a change or removal at that moment can cost that medal, and a change the trainee hasn't downloaded can lose its notice. After any change run `supabase/tests/coach-targets.sql`.
- **First version: no SQLite change.** Migration `supabase/migrations/2026-12-18-coach.sql`, index `runs (user_id, date)`.
- **Before the public release (RA-33):** who may coach, blocking, limits on requests, coaching in the privacy policy.

## Phase 2 — Backend + Strava (started 2026-11-08)

**Decision (2026-11-08): Supabase for auth + cloud DB; FastAPI only for ML.** Supabase gives auth (email, Google, Apple), hosted Postgres and per-user Row Level Security without writing a server, so cross-device sync works immediately. Data is plain Postgres → portable if we move to a custom backend later. The lock-in is auth (user accounts).

- **Supabase** (project `cbbalftydzsfbqategub`, region Frankfurt, free tier)
  - **Auth** — email+password (confirmation required), native Google, native Sign in with Apple (App Store 4.8 requires Apple when Google is offered), in-app account deletion (App Store 5.1.1). Spec: `docs/superpowers/specs/2026-11-08-user-auth-design.md`.
  - **Postgres** — full copy of every run (summary, splits, segments, HR histogram, weather) + profile, run types, classifications, notes, overrides. All tables reference `auth.users(id) ON DELETE CASCADE` and use RLS. Run summaries kept forever (~1–2 KB/run); raw HR/GPS streams not stored (only the 80-slice HR curve). Offline: app works on locally cached data and syncs when back online.
- **Boundary rule:** all Supabase calls live in `src/api/`. Screens and stores never import `@supabase/supabase-js`, so swapping to FastAPI later only rewrites `src/api/`.
- **FastAPI (Python)** — only for `POST /suggest-type` (scikit-learn ML classifier), added next to Supabase later.
- **Strava OAuth** — register developer app, fetch `GET /athlete/activities`, map to Run schema (needs a server-side secret → Supabase Edge Function or FastAPI)
- **Garmin / Coros** — no API needed; both write to Apple Health automatically

**Foundation order:** RA-18 auth (`feature/user-auth`) → RA-34 DB (`feature/manage-db`) → RA-3 HealthKit (`feature/healthkit`) → RA-11 personal info (`feature/add-personal-info`) → RA-9 HR zones (`feature/hr-zones`).

**Onboarding flow (target):** Signup → Health permission (RA-3) → Personal info form, prefilled from HealthKit (RA-11) → Dashboard.

---

## Phase 3 — Android + Map (future)

- **Android**: swap `@kingstinct/react-native-healthkit` → Health Connect; Apple Maps → Google Maps (API key required)
- **GPS route map**: built for iPhone (see Routes: still Apple Maps pictures); Android needs its own route source and Google Maps

---

## What Is Not In Scope

- Real-time GPS tracking
- Writing data back to HealthKit
- Web app
