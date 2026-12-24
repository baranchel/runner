# Replay speed, hold and slide, share as a video — design

Date: 2026-12-19 · Branch: `feature/map-replay` (from `main`, after `feature/live-map` is merged) · Status: approved by Bar
Tickets: RA-60 (speed), RA-63 (hold), RA-61 (video). RA-62, a picture of a run, belongs to the run screen and is not part of this.

> **Step 2 is replaced** by `2026-12-19-share-run-design.md` (2026-12-19): Share moved to the run screen, the video has a fixed look, hold and slide is unchanged.

## Decisions (Bar, 2026-12-19)

- **Two steps**, because EAS builds are limited (3 left in December 2026):
  1. **Now, by `eas update` on 1.4.0:** replay speed. Tap for details stays as it is.
  2. **Next build, 1.5.0, together with other native work, before the end of December:** hold and slide (replaces the tap) and the video.
- Holding replaces the single tap.
- A shared video always shows the whole route, start and end included.

Proposed in chat with a mockup, no objection: the speeds, how to reach the next pass, the look of the video, no heart rate in it, a still camera.

## Buttons

Round glass buttons, bottom right, top to bottom: Share (step 2), Speed, Satellite, Replay, Show whole route. Satellite and the menu stay as they are. In step 2 the menu's "Tap for details" becomes **Hold for details**.

## Replay speed

- The button shows the speed as text. Each tap goes to the next one: 1×, 2×, 4×, 0.5×.
- A whole replay takes 30 s at 1×, 15 s at 2×, 7.5 s at 4×, 60 s at 0.5×, however long the run was.
- Changing it during a replay keeps the dot where it is and only changes how fast it goes on.
- The speed is saved with the other map choices. First use: 1×.
- VoiceOver: "Replay speed, 2 times".

## Hold and slide

- Holding a finger on the route for about 0.2 s grabs it, with a light vibration. A dot and the details box appear: distance, time, pace, heart rate.
- While the finger is down the map doesn't move, and the dot follows the finger along the route, also when the finger slides a bit beside it.
- Lifting the finger hides the dot and the box, like on the charts.
- A quick drag moves the map as today, also when it starts on the route. Holding beside the route does nothing.
- **Same pass:** on laps and out-and-back runs the dot moves only to nearby parts of the run, so it never jumps to another lap. At the turn of an out-and-back run it goes on to the way back.
- **Next pass:** holding the same spot again shows the next time the runner passed there; after the last one, the first again.
- The single tap is gone. Double tap still zooms.
- Off during a replay, and when Hold for details is off. After a replay the dot and box always disappear, because nothing would hide them any more.

## Share as a video

**Flow:** Share button → the video is made, with a progress ring on the button (tap = cancel) → the iPhone's own share menu opens with the video.

**Look:** portrait, 1080 × 1920, 30 frames a second, light.
- White strip on top: run name, under it place and date. No place name → the date only.
- The map with the whole route in view. The route starts grey and gets its colour up to the dot.
- White strip at the bottom: distance, time and pace counting along, and "Soleprint" small.
- The last picture stays for 1.5 s, with the run's total distance and time and its average pace.

**It follows the map choices:** route colour, markers, satellite and speed. Pace colours and Fastest km bring their legend, above the bottom strip. The numbers are in the user's units.

**Not in the video:** heart rate (health data never leaves the phone this way), and a camera that follows the dot (maybe later).

**When it can't be made:**

| Case | What happens |
|---|---|
| No detailed route from Apple Health | Share is greyed out, like Replay |
| No internet for the map | "The map couldn't be loaded. Check your connection and try again." |
| App left while making it, or any other error | "The video couldn't be made. Try again." |
| Screen closed while making it | It is cancelled |

A replay that is running stops when Share is tapped, and Replay is greyed out until the video is ready.

## How the video is made

The app draws every frame itself and writes them to a file. A screen recording was the alternative: it would also show the buttons, ask for permission each time, and take as long as the replay.

- **JS decides what is shown.** It sends the line and colours, the markers, the texts, and for each frame the dot's place, how much of the route is done, and the three numbers. All rules about pace and distance stay in `track.ts`.
- **Swift only draws.** `modules/route-map` gets `makeVideo`: one still Apple map for the background, the frames on top, an MP4 (H.264) in the caches folder. It reports progress and can be cancelled.
- **Share menu:** React Native's own `Share` opens it. No new package.
- Apple's logo on the map stays visible: the strips are above and below the map, not on it.

The file is deleted when the share menu closes, and leftovers are deleted with the map pictures at logout.

## Structure

| Part | Job |
|---|---|
| `src/routes/track.ts` (+ check) | `follow()`: the next moment while sliding. Progress of a replay when the speed changes |
| `src/routes/video.ts` (new, pure, + check) | Everything the video shows: frames, numbers, titles, legend |
| `src/routes/mapOptions.ts` | `speed`; `tap` becomes `hold` |
| `modules/route-map/ios/LiveMapView.swift` | The hold gesture instead of the tap; reports grab, move and release |
| `modules/route-map/ios/RouteVideo.swift` (new) | Draws the frames and writes the file |
| `src/components/LiveMap.tsx`, `app/run/[id]/map.tsx` | Buttons, box, share flow |
| `app.json` | 1.5.0, and the text iOS shows when someone picks "Save Video" (without it the app would crash) |

## Privacy

- A video leaves the phone only through the share menu, to whoever the user picks. The app uploads nothing.
- It shows the whole route, so possibly where the user lives. Bar decided this on purpose. Keep it in mind for the privacy policy (RA-33).

## Testing

Self-checks:
- `follow()`: stays on its lap, goes around the turn, no jump where the route crosses itself, stops at both ends;
- holding again gives the next pass and starts over after the last;
- a speed change never moves the dot;
- video frames: right number for each speed, first at 0, last at the full distance, texts in km and miles.

Plus type check, the other self-checks, the iOS bundle, and a review that reads the Swift as a compiler would.

On Bar's phone:
1. Every speed, and changing it during a replay; kept on the next run.
2. Hold and slide on a normal run, an out-and-back run and laps; the map stays still.
3. A quick drag that starts on the route moves the map; pinch and double tap still zoom.
4. Holding the same spot again shows the next pass.
5. A video at 1× and 4×, with pace colours, with satellite, and of a long run: numbers right, text readable, how long it takes.
6. Send it on WhatsApp and save it to Photos.
7. Cancel it, leave the app while it is being made, flight mode: the right message and no crash.
8. Apple's logo is visible on the video's map.

## Release

Step 1: `eas update --branch preview --environment preview`, version stays 1.4.0, so no Swift change may be in it.

Step 2: version **1.5.0**, one `eas build --profile preview --platform ios`. After that `eas update` only reaches phones with 1.5.0. No Supabase migration.
