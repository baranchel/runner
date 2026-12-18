# Map on the run screen — design

Date: 2026-12-18 · Branch: `feature/live-map` · Status: approved by Bar

## Goal

The run screen shows where the run was: a map with the route and the place name ("Tel Aviv, Israel"). A tap opens a real Apple map that can be zoomed and moved.

## Decisions (Bar, 2026-12-18)

- The map sits near the top, above the Distance card.
- It looks like Apple Maps: Apple's own map (MapKit) with the route drawn on top, in the card and in full screen.
- Still picture on the run screen, live map in full screen on tap.
- Place name = city and country; the area when the run crossed several cities.
- The live map is built in our own module `modules/route-map/`, no new package.
- Later, not now: km markers, route coloured by pace, satellite view, place names in run rows or Search.

## Run screen (`app/run/[id].tsx`)

- New card between the header and the Distance card: the existing `RouteMap` at full card width and 200 pt high, route in the run type's colour (grey when Unclassified), start and finish dots.
- The place name is one line under the map, inside the card. No name → no line.
- The whole card is one button that opens the full-screen map. VoiceOver: "Route map, Tel Aviv, Israel", role button.
- The "Map" section and its placeholder at the bottom are removed.
- No saved route (treadmill, not read yet) → no card. `useRoute()` already redraws the screen when a route arrives.
- A trainee's run (`readOnly`) → no card.
- Offline without a saved picture: the line on a plain background, as in the run rows.
- The friend's run screen keeps `MapPlaceholder` as it is.

- The picture uses Apple's standard map style with places and colours, like the Apple Maps app. The run rows keep their paler style, which is easier to read at 84 pt.

`RouteMap` gets an option for the dots and one for the map style. Run rows use neither and look the same as today.

## Full-screen map (`app/run/[id]/map.tsx`)

- `fullScreenModal` with the native bar: close button on the left, place name as the title ("Route" without a name).
- Apple's standard map in the light style, with places, like the Apple Maps app: zoom, move, rotate. It opens with the whole route in view, clear of the bar and the bottom edge.
- The route has the same colour and white outline as the still picture.
- Start = larger white dot with a dark ring. Finish = smaller dark dot, drawn on top, so both are visible when a run ends where it began.
- A glass button at the bottom right ("Show whole route") brings the route back into view.
- The user's live position is never shown, and no location permission is asked for.
- Offline: the map has no streets, the line and dots still show.

### A sharper line for zooming

Saved routes are simplified to 1/400 of the route's size. For a run that stretches over 10 km, that is up to 25 m off, which is invisible in a still picture but cuts corners on a zoomed map.

So the full-screen map shows the saved line at once, then reads this one workout's route from Apple Health again, simplified to about 2 m, and swaps the line without moving the camera. The sharper line is only kept in memory while the map is open. If the read fails, the saved line stays.

`toRoute()` gets an optional tolerance. The read of one workout's route moves out of `readRoutes()` into a shared function.

## Place name

**Lookup:** the first time a run with a route is opened, 5 points spread evenly along the saved line are sent to Apple's geocoder, one after the other. Names are asked for in English. There is no background lookup for old runs, because Apple limits the number of requests.

**Rules** (`src/routes/place.ts`, pure). Points without a city or area don't count against a match:

| Points | Name |
|---|---|
| One city | City, Country |
| Several cities, or no city known, in one area | Area, Country |
| Several areas, or no area known | Country |
| Several countries | The countries in route order, "France · Switzerland" |
| City or area has the country's name | Only once: "Singapore" |
| Nothing found at any point | No name |

**Storage:** a new column `place` in the local `routes` table: `NULL` = not looked up, `''` = looked up and nothing found, else the name. It is never put in the outbox or the cloud, and `clearAll()` already deletes the table.

**Errors:** if any lookup fails (offline, Apple's limit), nothing is saved and the next opening of the run tries again. "No result" from Apple is an answer, not a failure. A lookup that ends after a logout is thrown away (`getEpoch()`).

**Known limit:** 5 points can miss a short pass through another city.

## Native module (`modules/route-map/`)

- `picture(…)` gets the map style as an extra value.
- `places(points)`: shares of the world map in, `{ city, area, country }` per point out, or nil when a lookup failed. Uses `CLGeocoder`, which works on every iOS version we support (16.4+).
- A view around `MKMapView` with the props `points`, `color` and edge insets, and a `fit()` function for the button.
- Points stay in our Web Mercator units; MapKit uses the same projection, so there is no conversion to latitude and longitude in JS.
- Expo Go has no module: the card still shows the line, but has no place name and doesn't open the map.

## Privacy

- The geocoder sends 5 route points to Apple. The map pictures already ask Apple for the same area. Check the wording of the privacy policy and App Store labels at the release (RA-33).
- The route, place name and pictures stay on the phone. Friends and coaches get none of them.

## Release

- Raise `version` in `app.json` to **1.4.0**, then `eas build --profile preview --platform ios`. The Swift code can't be compiled on Windows, so this build is its first real check.
- After the raise, `eas update` only reaches phones with 1.4.0: friends need the new build too.
- No Supabase migration.

## Testing

- `node src/routes/place.check.ts`: every row of the rules table, plus points with missing parts.
- `node src/routes/route.check.ts`: the new tolerance; the default result stays the same.
- `npx tsc --noEmit`, the other self-checks and the iOS bundle.
- On Bar's phone:
  1. A run in one city, and one through several.
  2. A treadmill run: no card.
  3. A long run zoomed in: the line follows the streets.
  4. A run that ends where it began: both dots visible.
  5. Zoom, move, rotate, then "Show whole route".
  6. Flight mode: open a run never opened before, then again online; the name appears.
  7. Scrolling the run screen with a finger on the map card.
  8. A trainee's run and a friend's run: no route, no place name.

## Docs to update with the code

`architecture.md` → Routes, `FRONTEND_SPEC.md` (run screen, full-screen map), `CLAUDE.md` → Routes, `docs/HANDOFF.md`.
