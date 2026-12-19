# Friends' maps: routes for friends and coaches — design

Date: 2026-12-19 · Branch: `feature/friends-maps` · Status: approved by Bar (2026-12-19) · Builds on `2026-12-19-people-design.md` (feed and person page), `2026-12-19-people-links-design.md` (who sees what) and `2026-12-18-map-features-design.md` (the live map)

Until now a route never leaves the phone. This spec lets a friend see the map of a run when the runner allows it, and lets a coach see every map.

Details marked *proposed* are Claude's and not discussed yet.

**Not here:** hiding the start and end of a route, sharing a run as a picture or video (RA-61, RA-62), place names on other people's maps, sharing a single run, comments, coach targets (RA-54).

## Decisions

| Question | Decision |
|---|---|
| How much of the route | All of it, start and end included (Bar) |
| Coaches | See maps too, no separate switch (Bar) |
| Friend opens the map | **Simple map** (Bar) |
| Coach opens the map | **Full map**, with the time at every point (Bar) |
| Starting point | Maps are off for everyone until they choose (Bar agreed to the proposal) |
| Where routes are kept | A new Supabase table, only while someone may see them (Bar agreed to the proposal) |

| | Simple map (friend) | Full map (coach) |
|---|---|---|
| Move, zoom, satellite, show whole route, start and end | yes | yes |
| Km markers, pace colours, fastest km, tap for details, replay | no | yes |
| What the server sends | the plain line | the plain line, and the line with times |

The server decides which one is sent. A friend's phone never receives the times, also when that friend shares the splits.

## Asking first

The sharing page has said "We'll ask you again before showing any route" since the first version, with the Map switch on by default. So the old choice doesn't count:

- **Every Map switch goes off** with the migration, also in requests that still wait. It is off by default for new friends.
- The server uses a **new name** for the choice (`route`). An app that isn't updated yet still sends the old `map`; the server ignores it. So nobody can allow maps by accepting the old text.

**One row under the bell**, with the red dot: "Maps of your runs can now be shared. Choose who sees them." It shows for people who had a friend, an open friend request of their own or a coach when the migration ran, and later for anyone who approved a coach in an app that isn't updated yet. It stays until they answer, or until nobody is left to ask about. It opens one page:

> **Maps of your runs**
> A map shows the whole route, with the start and the end. People can see where you live from it.
>
> **Your coach** (only with a coach)
> Avi coaches you and sees all your runs. From now on that includes the map, with where you were at each moment. If you don't want that, remove Avi as your coach.
>
> **Friends** (only with friends)
> Noa — switch, off
> Dan — switch, off
>
> [ Done ]

- The coach's row opens the coach's page, where Remove as coach is.
- Nothing is uploaded before Done. Going back without Done leaves the row under the bell.
- A person who is friend and coach shows only as coach. A trainee who is also a friend is under Friends. A friend who hasn't approved yet is there too, marked "Request sent". A former coach who still waits for a choice is not: they have their own row under the bell.
- Done without a connection: "Couldn't save", and the page stays.

**Later changes** are made where they are today: the person's page → What Noa sees → Map. Text under the switch: "The whole route, with the start and end. It can show where you live."

**New coach requests** say it before Approve: "A coach sees all your runs: maps with the start and end and where you were at each moment, charts, splits, heart rate, notes, shoe. Never your Apple Health data." (*proposed* wording)

**A former coach** who is still a friend sees nothing until the trainee chooses, as today. Map is off in that choice too.

## Where maps show

| Place | Map | Tap |
|---|---|---|
| Feed and a friend's page | between the name and the distance, full width of the card, 140 pt high (*proposed*) | opens the run, like the rest of the card |
| A friend's run | the same map card as on the own run screen, replaces "Route map coming later" | simple map, full screen |
| A trainee's page | the small map in every run row, like the own list | opens the run |
| A trainee's run | map card near the top, like the own run screen | full map, full screen |

- Only runs that have a route get a map. No empty box and no text in its place. In a trainee's list the rows keep the small box with the runner symbol, like the own list, so that the rows line up.
- A trainee who hasn't answered yet, or whose phone has the old app: the list stays without maps, as today.
- Line colour: the run type's colour when it is shared, otherwise Tartan (*proposed*).
- The title of someone else's live map is "Route": the place name would mean sending their route points to Apple for a lookup (*proposed*).
- Offline: friends' and trainees' data is never stored, so there is no map either, as with the rest of their runs.
- In a build before 1.4.0 the card shows but doesn't open.

## Server

One migration, `supabase/migrations/2026-12-19-friends-maps.sql`, and the same in `schema.sql`.

**Table `routes`**: `user_id`, `run_id`, `line` (the saved points, null = this run has no route), `track` (points with times, null = not uploaded or not available), `full_sent` (the version with times was uploaded or can't be made). Key `(user_id, run_id)`, deleted with the run. Row Level Security on, no policies and no grants, like `friendships`: only the functions reach it. Size limits on both columns, so that a wrong or hostile upload can't fill the database.

**Who may see a route**
- *Line:* an accepted friend whose owner's side has `route`, or an accepted coach whose trainee has been told.
- *Track:* only an accepted coach whose trainee has been told.
- Only runs from the owner's start date on, as everywhere.

**"Has been told"** = `coachings.maps`, false for every coaching that exists today. Done sets it, and so does approving a coach in the new app. An old app approves without it, and then the bell row asks.

**Functions**

| Function | What it does |
|---|---|
| `routes_missing()` | For the owner's phone: what is needed (nothing / line / line and times) and for which runs, newest first |
| `save_routes(rows)` | Takes up to 20 runs. Only the caller's own runs, and only what someone may see at that moment; the rest is ignored |
| `answer_maps(friends, coaches)` | Done: turns Map on for the chosen friends, marks the listed coaches as told, closes the question. All or nothing |
| `friend_feed()`, `friend_run()` | Add the line when the owner shares it. Never the track |
| `trainee_routes(trainee, runs)` | The lines of up to 30 runs, for the rows on screen. `trainee_data()` stays without them, or a trainee with 1,000 runs would load megabytes |
| `trainee_track(trainee, run)` | The points with times of one run, when the coach opens the map |
| `friends_home()` | Says whether the question is still open (set by the migration, or a coach whose trainee hasn't been told) |
| `approve_coach(coach, maps)` | The second part is new; left out = false, so an old app keeps working |

**Deleting.** A trigger on `friendships` and `coachings` runs after every change for both people, also when one of them deletes their account:
- nobody may see the routes any more → all rows of that owner are deleted
- only friends are left → the times are deleted, the lines stay

This sits in one trigger and not in each function, so a new way to end a link can't forget it. `routes_missing()` cleans up the same way, and also removes routes from before the start date.

## The owner's phone

- **When:** after the import has synced the new runs and read their routes, and right after a choice that needs routes (Done, a Map switch, approving a friend or coach). In the background, 20 runs at a time, newest first.
- **What:** the line is the one already saved for the run. The times come from Apple Health, read again per run with the existing `fineRoute()`.
- **Not through the outbox.** The rule "routes are never in the outbox" stays. What is missing is asked from the server each time, so a lost upload, a second phone or a change in sharing needs no bookkeeping on the phone.
- A run whose route is known to be missing is sent as "no route", so it isn't asked for again. A run this phone doesn't know about is left alone.
- **Stops** at logout and when offline; the next opening continues. When Apple Health doesn't give the times, the line is sent without them and the times are tried again at the next app start.
- **Fewer points with times:** Apple records one point per second. `thin()` (pure, in `src/routes/timed.ts`) keeps the first and last point, both sides of every pause, the points needed for the shape (2 m) and at least one every 10 seconds. Coordinates and times are whole numbers, stored as steps from the point before.

A run that stays on one spot for hours (a treadmill recorded as an outdoor run) would keep nearly every point of its line, so a line is simplified further until it has at most 1,500 points.

The coach's phone builds the track itself with `toTrack()`, from these points and the trainee's splits. So the km markers agree with the trainee's Splits table, in the coach's own km or miles.

## The other person's phone

- Lines and tracks stay in memory, with the friends' and trainees' runs, and go at logout.
- The street picture (without the line) is kept in the app's cache, like the own ones, so a feed doesn't ask Apple for the same map again. Its name includes the owner. It is never shown without a route from the server, and is wiped at logout. When I end the link, it is deleted right away; when the other person ends it, it can stay in the cache unseen until logout or until iOS clears it.
- **One map screen.** `app/run/[id]/map.tsx` becomes a shared screen that is given a run, its line, its track and what it may show. Three routes use it: own run, trainee's run (full), friend's run (simple). The simple one has only satellite and whole route.
- `RunSource` gets the route of a run next to its type and shoe, so `RunCard` and the run screen need no special case for trainees.
- `MapPlaceholder` is removed.

## Check on real runs first

Before any screen is built, the thinned points are compared with the full ones on Bar's phone, on all runs of the last 8 weeks and the 5 longest runs. A temporary button, removed afterwards, shows the result:

- km markers at most 10 m apart
- pace at any point at most 5 s/km apart, for 95 % of the points
- the average and largest size per run, for line and times

**Result (Bar's phone, 2026-12-19): passed.** 19 runs, none skipped. With times 4.9 KB on average, 8.6 KB at most; plain line 1.5 KB on average, 2.6 KB at most. Km markers at most 5.4 m apart, pace within 4.4 s/km for 95 %. The 10 seconds stay.

If the pace or markers fail, the points get closer together (5 seconds). If a run takes over 15 KB on average, we talk before going on: with many trainees the size decides how soon the free Supabase plan is full.

## Errors

| What happens | What the user sees |
|---|---|
| Route not uploaded yet | The run without a map; it appears at the next refresh |
| The times couldn't be made (no splits, Health access off) | The coach gets the map; markers, pace, tap and replay are greyed out, as on the own map today |
| Loading the times fails | The map with the line only, as above; opening it again tries again |
| Sharing ends while the map is open | It stays until the page is closed; the next load has no route |

## Testing

- **Self-checks:** `thin()` in `timed.check.ts` (pauses kept, end kept, splits still exact, pace within the limit); sharing and bell rules in `friends.check.ts`; `sync.check.ts` keeps its rule that routes are never in the outbox.
- **SQL** (new `routes.sql`, plus `friends.sql`, `coach.sql`, `people-links.sql`), with leaks planted on purpose while building:
  - a friend without Map gets no line; a friend with Map gets the line and never the times, also with Splits shared
  - the old `map` value gives nothing
  - a coach gets nothing before the trainee is told, then line and times; nothing after coaching ends
  - a stranger gets nothing, and nobody can save a route for someone else's run
  - Map off, friend removed, coach removed, account deleted: the rows are gone
  - runs before the start date stay hidden
- **Phone, two accounts:**
  1. The bell row shows; back without Done: the friend sees no map.
  2. Map on for one friend: the map appears in their feed, page and run, and opens as the simple map.
  3. Map off again: gone after a refresh.
  4. Coach: no maps before Done; after it, small maps in the list, and the full map with markers that match the Splits table.
  5. Coaching ends: the former coach sees no maps until the trainee chooses.
  6. A treadmill run: no map in the feed.
  7. Old runs fill in by themselves; the app stays quick meanwhile.

## Release

1. Bar runs the migration in the SQL Editor, then the four SQL tests.
2. Straight after it, `eas update --branch preview --environment preview`. JS only, no new build.

Between the two steps old apps keep working; they show no map placeholder any more.

**Docs to change:** `architecture.md` → Routes, Friends, Coach ("only on this phone" is no longer true), `CLAUDE.md` → Routes, Friends, Coach, `docs/HANDOFF.md`. For the release (RA-33): the privacy policy and the App Store labels must say that routes are stored on the server when they are shared.
