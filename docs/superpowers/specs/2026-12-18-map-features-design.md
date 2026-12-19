# Map features — design

Date: 2026-12-18 · Branch: `feature/live-map` · Status: approved by Bar

Builds on `2026-12-18-live-map-design.md` (built, not yet on a phone). Same native build, 1.4.0.

## Goal

The full-screen map shows more about the run: satellite view, km markers, pace colours, the fastest km, details at any point, and a replay. Every feature can be switched on and off.

## Decisions (Bar, 2026-12-18)

- What is used while looking at the map is one tap; what is set once is in a menu.
- Features that can't work together block each other.
- Start point green, end point red.
- Everything here is on the full-screen map only. The map card on the run screen only gets the new start and end colours.

## Controls

**Glass buttons, bottom right, one tap:**

| Button | Does |
|---|---|
| Satellite | Standard map ↔ satellite with street names |
| Replay | Starts the replay; while it runs the button is Stop |
| Show whole route | As built |

**Settings menu, top right in the bar** (Apple's own menu with check marks):

| Section | Items | Kind |
|---|---|---|
| Route colour | Run type · Pace · Fastest km (mile) | One of three |
| Show | Km (mile) markers · Tap for details | Each on / off |

**First use:** standard map, Run type, markers on, Tap for details on. After that the map opens with the last choices, on every run. They are saved on this phone and reset at logout. A replay never starts by itself.

### What blocks what

| Pair | Rule |
|---|---|
| Pace / Fastest km / Run type | One choice, so picking one turns the other off |
| Replay / Tap for details | Taps on the route do nothing during a replay; they work again when it ends. Starting a replay closes an open details box |
| Everything else | Works together |

## Features

**Start and end.** Start = green dot, end = smaller red dot on top, both with a white ring, so both show when a run ends where it began. Also on the run screen's card. New roles in `palette`, no raw hex.

**Markers.** A small white dot with the number at every full km, or every mile in mile mode. MapKit hides some when they would overlap (zoomed out, laps); start and end are never hidden.

**Pace.** The line is coloured in 5 shades of blue, light = slower, dark = faster, with a legend at the bottom left showing the slowest and fastest pace in the user's unit.
- Pace is averaged over about 200 m around each point, because GPS is jumpy.
- The scale is this run's own, without the most extreme 5 % at each end. It spans at least 30 s/km, so an even run looks even.

**Fastest km.** The fastest full split, the same one the run insight names. It is drawn in `running`, the rest of the route in grey. Legend: "Fastest km: km 5, 4:48 /km". Mile mode: the fastest mile.

**Tap for details.** A tap on or near the route puts a dot there and opens a box: distance, time, pace, and heart rate when the run has it. A tap away from the route closes it.
- Where the route passes the same place more than once (out and back, laps), the first tap shows the first pass and another tap there shows the next.
- Heart rate comes from the saved chart line (80 slices of the run), shown as the middle of that slice.

**Replay.** The map shows the whole route, then a dot runs it in 30 seconds with the same box counting along. Pauses are skipped. At the end the dot and box stay if Tap for details is on, else they disappear. Zooming and moving work during a replay. Leaving the screen stops it.

## Where the numbers come from

The sharper line that the live map already reads from Apple Health has a time for every point. It becomes a **track**: for each point the place, the active time (pauses left out, the same rule as the import) and the distance.

GPS distance never quite matches Apple's distance. So the track is bent to pass through the saved splits: at the end of split 5 the track says exactly 5 km at that split's time. This way:
- markers sit where Apple counted the km,
- the average pace between two markers equals the Splits table,
- the fastest km on the map is the one in the table.

The track is only kept in memory while the map is open. Nothing about it is stored or sent.

**Without a track** (Health can't be read, or the run has no splits): Pace, Fastest km, markers, Tap for details and Replay are greyed out, and the plain route shows. The saved choices aren't changed. While the track is loading it looks the same, then the chosen features appear. Fastest km is also greyed out when the run has no full km.

## Structure

| Part | Job |
|---|---|
| `src/routes/track.ts` (new, pure) | Points + pauses + splits → track; markers, pace shades, fastest stretch, point at a time, passes near a tap |
| `src/routes/track.check.ts` (new) | Its self-check |
| `src/routes/readRoutes.ts` | `fineRoute()` also returns times and pauses |
| `src/healthkit/mapWorkout.ts` | Its pause functions are exported and reused, not copied |
| `src/routes/mapOptions.ts` (new) | Last choices, read and saved in `sync_state` |
| `LiveMapView.swift`, `LiveMap.tsx` | Draws what it is told: coloured pieces, markers, dot, map style; reports taps. No running logic in Swift |
| `app/run/[id]/map.tsx` | Controls, box, legend, replay clock |
| `RouteMap.tsx`, `tokens.ts` | Start and end colours |

The replay moves only the dot. The line and markers are redrawn only when they change.

## Accessibility

- Every button and menu item has a label; Satellite and Replay say whether they are on.
- Start and end differ in size as well as colour, and pace shades differ in lightness, for colour-blind users.
- The box is read out after a tap, not during a replay.
- Box and legend text is ink on white, readable over satellite pictures.

## Release

Still one build for everything: `eas build --profile preview --platform ios`, version 1.4.0, which hasn't been built yet. No Supabase migration.

## Testing

`node src/routes/track.check.ts`:
- the track passes through every split, with and without pauses;
- markers at full km and miles, none at the very end of the run;
- pace between two markers equals the split; an even run gets few shades;
- fastest split, the first one on a tie, none under 1 km;
- passes near a tap on an out-and-back run and on laps;
- no splits, or a single point → no track.

Plus `npx tsc --noEmit`, the other self-checks and the iOS bundle.

On Bar's phone, after the checks of the live map spec:
1. Pace colours and markers on three real runs (steady, intervals, with a pause) against the Splits table.
2. Each menu item and button on and off; choices kept on the next run.
3. Pace and Fastest km can't both be on; taps do nothing during a replay.
4. Out and back, and laps on a track: tapping again shows the next pass.
5. Replay with zooming, and closing the screen in the middle.
6. Box, legend and buttons readable on satellite.
7. A long run stays smooth when zooming.

## Not now

- Later, own Jira tickets: replay speed, sharing a replay as a video, sharing a picture of the run.
- Dropped (Bar, 2026-12-18): route coloured by heart rate, interval steps on the map.
