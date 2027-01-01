# Profile picture (RA-71)

Status: design approved by Bar 2026-12-31. Needs build 1.7.0 and one SQL migration.

## Goal

A user can have a photo so that friends recognise them. Without one, the initials stay (as today).

Ready-made avatars are dropped for now (Bar, 2026-12-31). RA-71 still lists them; the ticket text is to be changed.

## What the user sees

- **More:** tapping the big circle opens the iOS action sheet: Take photo · Choose from library · Remove photo (only with a photo) · Cancel. Tapping the name still opens Personal info, as does the row below.
- **Choosing:** the iPhone's own picker with its square crop. The result is shrunk to 512 × 512 JPEG before upload.
- **While saving:** a spinner on the circle; a second tap does nothing.
- **Errors:** no internet or a failed upload → "Couldn't save the photo. Check your internet and try again." The old photo stays. Camera refused → an alert with a button to Settings.
- **Everywhere else:** every initials circle shows the photo: `PersonRow` and `PersonTop` (lists, friend search, feed, person and trainee pages, races, sharing and map pages).
- **Text only, unchanged:** kudos line, race invitation card, "From Dana" on targets, notifications, the tab bar.

## Who sees it

Anyone who finds the user by username, and everyone linked with them (Bar, 2026-12-31). No new share switch. Report and block come with the release (RA-33).

## Data

- `profiles.photo text`, null = initials. A check allows only `<own user id>/<random>.jpg`, so nobody can point their profile at another file or a web address.
- Storage bucket `avatars`: public to read, JPEG only, 1 MB at most. A signed-in user may add, list and delete only in the folder named by their user id. The file name is random, so a new photo has a new address and no cache shows the old one. Anyone who has the exact address can open the file.
- `private.person()` also returns `photo`. All lists of people go through it.
- SQLite `profiles` gets `photo` too, so More shows it offline (from the picture cache).

## Saving

Server first, like the username (`claimUsername`):

1. Upload the new file.
2. Set `profiles.photo` on the server and wait for the answer.
3. Write it to the phone only (`setLocalPhoto`): an upload queued from here could undo a newer photo from another device.
4. Delete every other file in the user's folder (this also clears leftovers of an earlier failure).

Remove = steps 2–4 with null. If step 2 fails, the uploaded file is deleted again where possible.

**Delete account:** the app clears `profiles.photo` and deletes the user's files first, then calls `delete_account()`. If the files can't be deleted, the account is not deleted and the user is told. Deleting `storage.objects` rows in SQL would leave the files, so this is done from the app. A user removed by hand in the Supabase dashboard leaves files behind.

## Code

| Piece | Where |
|---|---|
| Upload, remove, delete all, public address | new `src/api/photos.ts` |
| Pick, crop, shrink (lazy-loads the two packages) | new `src/components/pickPhoto.ts` |
| Circle with initials underneath and `expo-image` on top (a missing or broken file shows the initials) | `src/components/Person.tsx` |
| Action sheet and spinner | `app/(tabs)/more/index.tsx` |
| `photo` in `Person` type and in the route params that already carry `name` | `src/friends/friends.ts`, the screens that open `person/[id]`, `trainee/[tid]`, `friends/[id]` |
| Column, check, bucket, policies, `private.person` | `supabase/schema.sql` + `supabase/migrations/2026-12-31-profile-photo.sql` |

## Testing

- `supabase/tests/friends.sql`: `find_user` returns the photo to a stranger; a path outside the own folder is refused. All seven SQL tests after the migration.
- `tsc`, all self-checks (the sync check covers the new column), the iOS bundle.
- Phone, two accounts: add from library and camera, change, remove, offline, seen by the other account in search, lists and pages, delete an account with a photo.

## Order

Migration first, then `eas update` (a profile change sent to a missing column is marked failed for good).
