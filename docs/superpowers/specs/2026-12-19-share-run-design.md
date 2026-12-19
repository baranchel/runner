# Share a run, hold and slide — design

Date: 2026-12-19 · Branch: `feature/share-run` (from `main`) · Status: approved by Bar
Tickets: RA-62 (share a run, includes RA-61 video), RA-63 (hold and slide). Build **1.5.0**.

Replaces step 2 of `2026-12-19-map-replay-design.md`: "Hold and slide" is taken over unchanged, "Share as a video" is replaced by this document.

## Decisions (Bar, 2026-12-19)

- Share sits on the **run screen**, not on the map.
- Four choices: **Map**, **Sticker**, **Numbers**, **Video**.
- Content: the route, distance, time and pace. Nothing else about the run: no name, place, date or heart rate.
- The whole route is always shown, start and end included.
- The video is the replay at 1× in the run type's colour. It ignores the map's own settings.
- Under the preview: **Copy**, **Save**, **More** (the iPhone's share menu, with WhatsApp, Instagram and so on). No Instagram button: it needs a Facebook App ID. Adding one later needs a new build.

Proposed in chat with a mockup, no objection: the small "Soleprint" on every choice, own runs only, no satellite or km markers in the video, the page layout.

## Part 1: share a run

### Share page

A Share button (`square.and.arrow.up`) in the run screen's top bar, next to Compare and Edit. Only on the user's own runs. It opens a full page "Share run" with a close button:

1. A switch: Map | Sticker | Numbers | Video.
2. The preview. For the pictures it is the very file that will be sent.
3. Three round buttons with a word under each: Copy, Save, More.

It opens on Map, or on Numbers when the run has no route.

### The four choices

| | Shows | Format |
|---|---|---|
| **Map** | Apple map with the route in the run type's colour, start and end dots; below it a white strip with the three numbers and "Soleprint" | JPEG, 1080 × 1920 |
| **Sticker** | White route line, under it distance (big), time · pace, "Soleprint" | PNG, see-through, 1080 wide, cut to its content |
| **Numbers** | The same without the line | PNG, see-through, 1080 wide, cut to its content |
| **Video** | Like Map. The route starts grey and gets its colour up to a moving dot; the numbers count along | MP4 (H.264), 1080 × 1920, 30 frames a second |

- **Numbers:** the run's distance, time and average pace as on the run screen: edits count, in the user's units.
- **Preview of Sticker and Numbers:** on a dark grey background, because the text is white. The grey is not in the file.
- **Map frame:** the whole route with space around it, never closer than about 400 m. Apple's logo stays visible: the strip is below the map, not on it.
- **Video:** 30 s for any run, then the last picture stays for 1.5 s. While it plays, the strip shows the distance and time so far and the pace at the dot, as in the app's replay. The last picture is the same as Map, so it shows the average pace. On an edited run the counting numbers are scaled, so that they end at the edited totals.
- **Preview of Video:** the Map picture with a play symbol. The app itself doesn't play the video.

### The buttons

| Button | Pictures | Video |
|---|---|---|
| **Copy** | Puts the picture on the clipboard (PNG stays see-through); the word becomes "Copied" for 2 s | Greyed out |
| **Save** | Adds it to Photos; "Saved" for 2 s | Makes the video, then the same |
| **More** | Opens the share menu | Makes the video, then the same |

While the video is made, its preview shows a progress ring and a Cancel button, and the switch and the three buttons are off. A finished video is kept while the page is open, so Save and then More makes it once.

### When something isn't there

| Case | What happens |
|---|---|
| No route (treadmill, or none from Apple Health) | Only Numbers works; the other three show "This run has no route." in place of the preview |
| A route, but no detailed times | Only Video is off: "This route has no times, so there is no replay." |
| Detailed route still loading | The preview shows a spinner; no answer = the saved route is used and Video is off, as above |
| No internet | Map and Video: "The map couldn't be loaded. Check your connection and try again." with Try again. Sticker and Numbers work |
| App left while the video is made, or another error | "The video couldn't be made. Try again." |
| Page closed while the video is made | It is cancelled |
| Photos not allowed | "Soleprint can't save to Photos. You can allow it in Settings." with Open Settings |

The switch (`Segmented`) can't grey out single choices. So every choice can be tapped; one that doesn't work shows its reason in place of the preview, and the three buttons are off.

### How it is made

The app draws everything itself. A screenshot of a React Native view was the alternative: it needs a new package and can't make the video, so the two would be drawn by different code and drift apart.

- **JS decides what is shown.** It sends a *scene*: size, background (a map rectangle or none), lines, dots and texts, each with place, size and colour. For the video also, for each frame, how much of the route is done, the dot's place and the three numbers. So wording, colours and layout can be fixed by `eas update`.
- **Swift only draws.** `modules/route-map` gets one drawing function, used for the pictures and for every video frame, plus copy and save. The video reports progress and can be cancelled.
- **More** is React Native's own `Share` with the file. No new package.
- **Files** are in a `share` folder in the caches. The folder is emptied when the share page opens and at logout, not when the share menu closes: React Native doesn't report every way of closing it, and the other app may still be reading.

## Part 2: hold and slide (RA-63)

On the live map, for own runs and a trainee's. Not on a friend's simple map, which has no times.

- Holding a finger on the route for about 0.2 s grabs it, with a light vibration. A dot and the details box appear: distance, time, pace, heart rate.
- While the finger is down the map doesn't move, and the dot follows the finger along the route, also when the finger slides a bit beside it.
- Lifting the finger hides the dot and the box, like on the charts.
- A quick drag moves the map as today, also when it starts on the route. Holding beside the route does nothing.
- **Same pass:** on laps and out-and-back runs the dot moves only to nearby parts of the run, so it never jumps to another lap. At the turn of an out-and-back run it goes on to the way back.
- **Next pass:** holding the same spot again shows the next time the runner passed there; after the last one, the first again.
- The single tap is gone. Double tap still zooms. The menu's "Tap for details" becomes **Hold for details**, on at first.
- Off during a replay, and when Hold for details is off. After a replay the dot and box always disappear.

Swift finds out whether the finger is on the route, holds the map still and reports grab, move and release with the finger's place. JS decides which moment of the run that is and moves the dot. The 0.2 s and the width of a finger come from JS, so they can be tuned without a build.

## Structure

| Part | Job |
|---|---|
| `src/share/scene.ts` (new, pure, + check) | The four choices as scenes; the video's frames and numbers |
| `src/share/share.ts` (new) | Calls the native module: make, cancel, copy, save, empty the folder |
| `app/run/[id]/share.tsx` (new) | The share page |
| `app/run/[id].tsx` | The Share button |
| `src/routes/track.ts` (+ check) | `follow()`: the next moment while sliding; next pass instead of `tapped()` |
| `src/routes/mapOptions.ts` | `tap` becomes `hold` |
| `src/run/MapScreen.tsx`, `src/components/LiveMap.tsx` | Hold instead of tap |
| `modules/route-map/ios/RunShare.swift` (new), `RouteMapModule.swift` | Draws pictures and video, clipboard, Photos |
| `modules/route-map/ios/LiveMapView.swift` | The hold gesture |
| `app.json` | 1.5.0; `NSPhotoLibraryAddUsageDescription`, also needed for "Save Image" in the share menu |

No Supabase migration and no new package.

## Privacy

- A picture or video leaves the phone only through Copy, Save or More. The app uploads nothing.
- Map and Video show streets and the whole route, so possibly where the user lives; Sticker shows its shape. Bar decided this on purpose. Keep it in mind for the privacy policy (RA-33).
- No heart rate or other health values. Location data isn't written into the files.

## Testing

Self-checks:
- scenes: texts in km and miles, an edited run, a run without a route has no line; everything lies inside the picture, for very wide and very tall routes too;
- video: 900 frames + 45 for the last picture, the first at 0, the last picture equal to Map, numbers never go down except pace;
- `follow()`: stays on its lap, goes around the turn, no jump where the route crosses itself, stops at both ends;
- holding again gives the next pass and starts over after the last.

Plus type check, the other self-checks, the iOS bundle, and a review that reads the Swift as a compiler would, because Swift can't be compiled on Windows.

On Bar's phone:
1. All four choices on a normal run; a treadmill run offers only Numbers; an edited run shows the edited numbers.
2. Copy a sticker and paste it into an Instagram story and WhatsApp: is the background still see-through, is the text readable?
3. More → WhatsApp and Instagram, with Map, Sticker and Video. Save each to Photos; refuse the permission once.
4. Video of a short and a long run: numbers right, how long it takes to make. Cancel it, close the page, leave the app meanwhile.
5. Flight mode: the right message, Sticker and Numbers still work.
6. Apple's logo is visible on Map and Video.
7. Hold and slide on a normal run, an out-and-back run and laps; the map stays still; the same spot again shows the next pass.
8. A quick drag that starts on the route moves the map; pinch and double tap still zoom; a replay still works.

## Release

Version **1.5.0**, one `eas build --profile preview --platform ios`. After that `eas update` reaches only phones with 1.5.0, so raise the version last. Notifications (RA-59) were planned for the same build; they get their own design. If they take too long, 1.5.0 goes out without them.
