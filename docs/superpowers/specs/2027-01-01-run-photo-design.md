# Photo on a run, and a new run screen header (RA-70)

A runner can add one photo to a run, to remember the day. The run screen gets a full-width header: the photo, or the map when there is no photo.

Branch `feature/run-photo` (on top of `feature/avatars`). Needs build 1.7.0, no new build.

## Run screen

**Header:** full width, from the very top of the screen (under the status bar and the bar buttons), height = width × 1.35, fading into the page colour at the bottom. On the fade, centred: run name · date, the distance (big), then time, avg pace, avg HR. The old Distance card is not shown when there is a header.

| The run has | Header | Map card at the end of the screen |
|---|---|---|
| a photo and a route | photo | yes |
| a photo, no route | photo | no |
| a route, no photo | map | yes |
| neither (e.g. treadmill) | none: the screen stays as today | no |

- Tap the photo → the whole photo, full screen. Tap a map (header or end) → the live map, as today.
- The map card at the end is today's card (with the place name), after the charts.
- Below the header, in today's order: type / sub-type / shoe buttons, "Synced from", kudos, How it felt, stat cards, insights, Achievements, Splits, Target pace, Structure, charts, map. The name and date are only on the header.
- The photo is centre-cropped to fill the header (a landscape photo loses its sides).
- The top of the header gets a light fade too, so the status bar and buttons stay readable on a dark photo.
- The fades are drawn with `react-native-svg`.
- The map header frames the route above the bottom fade (`frame()` in `src/routes/route.ts` takes a bottom inset, with a case in `route.check.ts`). The Apple Maps mark must not be covered.

**Bar button:** a camera button next to Share, Compare and Edit. The iOS action sheet: Take photo · Choose from library · Remove photo (only with a photo) · Cancel. A spinner while saving. Failure → "Couldn't save the photo. Check your internet and try again." and the old photo stays. Camera refused → the same alert as for the profile photo.

**Trainee's run** (coach): the same screen, read-only, no camera button.

**Friend's run:** the same header rule with what they share (photo, else map, else as today) and the map card at the end when the route is shared. The person row moves below the header. The name (shared with the run type) and HR are on the header only when shared.

## Lists

Where a run card shows the small map or the treadmill picture (own lists, Home, calendar, compare, trainee lists), it shows the photo instead. A friend's card in the feed and on their page does the same. Without a photo, cards are as today.

## Who sees a photo

- The owner.
- Their coach: always, on the runs the coach already sees. No new approval (Bar, 2027-01-01: Bar has the trainees' permission).
- A friend: only with the new share `photo` ("Photos" switch), off by default. It does not depend on sharing the map.

A link that ends or a switch turned off stops new access at once. An address already handed out works for up to an hour, and a picture already loaded can stay in that phone's cache until logout.

## Storage and data

- Private Storage bucket `run-photos`, JPEG only, 2 MB at most. Path `<user id>/<run id>_<random>.jpg`.
- `runs.photo text`, null = none, with a check that the path is the row's own user and run.
- Policies: add, list and delete only in the own folder. Reading: the owner, or `public.can_see_run_photo(path)` (security definer: a friend whose shares include `photo`, or the coach, through the same rules that decide who sees the run).
- The app shows a photo through a signed address (1 hour), asked for in one call per list, and cached by `expo-image` under the path, so a photo seen once also shows offline. A photo that can't load leaves a grey header or box.
- `photo` joins the shares check on `friendships`, `private.shared_run()`, `friend_feed()` (only with the share) and `private.coached_run()`.
- SQLite `runs` gets `photo`.
- The picked image is shrunk to 1600 px on its long side, JPEG 0.8. No forced square crop (`pickPhoto.ts` gets an option).

## Saving

Server first, like the profile photo, so it needs a connection.

1. Upload the new file.
2. Set `runs.photo`. A run that has not reached the server yet → `syncNow()` and try once more.
3. Write it to the phone only, never through the outbox.
4. Delete the old file. If the server definitely refused step 2, delete the new file; after a lost reply keep it.

HealthKit import never writes `photo` (tripwire in `src/db/sync.check.ts`).

**Delete account:** the app deletes all of the user's run photos first (the list call is paged). If that fails, the account is not deleted and the user is told. **Logout** clears the picture cache.

## Testing

- Self-checks: `sync.check.ts` (column, tripwire), `route.check.ts` (inset), `friends.check.ts` (the new share).
- SQL: `friends.sql` (a friend reads the path only with the share; another user's path is refused), `coach.sql` (the coach reads it), then all seven.
- Phone, two accounts: add from library and camera, change, remove, offline, a dark and a landscape photo, a run with and without a route, the friend's and the coach's view, the switch off, delete an account with photos.

## Left out

Several photos per run, a photo on the Share run page, report and block (with the release, RA-33, as for profile photos; the privacy policy must mention photos).

## Also to update

RA-70 says a run without a photo looks as today; with the map header that is no longer true. New Jira text goes to Bar for approval first.
