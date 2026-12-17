# RA-48 Friends (first version) — design

Date: 2026-12-16 · Branch: `feature/friends` · Status: approved by Bar 2026-12-16 · Plan: `../plans/2026-12-16-friends.md`

Runners connect with friends, choose what each friend sees, follow their runs in a feed and give kudos. Covers the friend parts of RA-49 and RA-51, and RA-52 without comments.

## Username

- **Mandatory, like date of birth.** It is a required field (red `*`) on the "About you" form, which every new account fills in right after registering, whether with email, Apple or Google. Without it the form can't be saved and the app doesn't open.
- **Existing accounts** get the same form once after the update, already filled in, with only the username missing. `isComplete()` then also asks for a username.
- 3–20 characters: a–z, 0–9 and `_`. Capitals are turned into small letters while typing.
- **Unique.** The server decides. When it is taken, the form says "That username is taken. Try another." and stays open.
- **Visible in the profile:** `@username` under the name on the More tab's profile card, and in Personal info, where it can be changed. Friends stay connected after a change; the old name becomes free.
- **Needs internet** to set or change. Saving the form without touching the username works offline as today.

## Connecting

- Find someone by typing their **exact** username. There is no list, no suggestions and no partial match. The result shows `@username`, first name and first letter of the last name ("Dana K").
- **Friends see each other's full name** everywhere: feed, friend list, runs, kudos (Bar, 2026-12-16). A request shows the sender's full name too, so the receiver knows who is asking. Only a search result, before any connection, has the short form.
- **Send:** the sender first chooses what to share, then sends the request.
- **Receive:** the request shows who it is and what they will share. **Approve** asks what to share back; **Decline** removes the request without telling the sender.
- The sender can cancel a waiting request.
- If the other person already sent a request, searching for them points to that request, under Waiting for you, instead of sending a second one.
- **Remove friend** asks for confirmation. Access stops at once in both directions, and kudos between the two are deleted.

## Sharing

Set per friend, and each side chooses its own.

| Group | What the friend gets |
|---|---|
| Always | date and start time, distance, time, pace |
| Map | nothing yet: a placeholder on the run. **On by default** |
| Run type and structure | run name, type, saved sub-type, Watch steps |
| Splits | time per km / mile |
| Heart rate and zones | average, lowest, highest, the chart, time per zone |
| Elevation | climbed metres |
| Cadence and stride | run average |
| Notes | the note |
| Shoe | brand, model, own name |

- Everything except Map is off by default. Changes apply at once, to past runs too.
- The run **name** belongs to type and structure, because it can say what kind of run it was.
- Values inside splits and steps follow their own switch: splits show heart rate only when heart rate is shared, and cadence only when cadence is shared.
- Friends see the user's **corrected** values (`runs.edits`), never the raw ones behind them.
- Runs before the owner's start date (`runs_from`) are never shown.
- Never shared: calories, weather, Apple Health data, date of birth, email, weight, zone settings, targets, achievements.
- **Map:** when real routes arrive (Phase 3), the app asks each user again before any route is shared, whatever this switch says. A route can show where someone lives.

## Screens

**Runs tab.** A switch **Mine | Friends** under the title; the title becomes "Runs". Mine is today's All runs, unchanged. Moving to Friends leaves Select / Compare mode. The tab icon gets a lime dot while a request or new kudos is waiting.

**Friends feed.** Friends' runs, newest first, 30 at a time, pull to refresh. A card shows initials and full name, day, distance · time · pace in the **viewer's** units, the number of kudos and **Give kudos** / **Kudos given** (tap again to take it back). "Friends (3) ›" at the top opens the Friends screen. New kudos are one row above the feed ("Dana Katz and Yoni Levi gave you kudos"), which opens the run, or the latest one when there are several. Opening it clears the row and the dot.

Empty states: no friends → "Add a friend to see their runs here." + **Add a friend**; friends without runs → "No runs from your friends yet."

**Friends screen.** Your own `@username`, the find box, Waiting for you, Sent, Your friends.

**Friend screen.** The sharing switches and Remove friend.

**Friend's run.** Name and date; the map placeholder ("Route map coming later") when the friend shares the map; distance, time, pace; then only the parts that are shared. Parts that aren't shared are left out, with no "hidden" message. Read-only: no edit, compare or insights. Kudos button.

**Own run screen.** A line "Kudos from Dana Katz and Yoni Levi" when there are any. The map placeholder already there stays.

Kudos is a text button. An icon can replace it if Bar provides a PNG.

## Privacy: how it is enforced

`runs`, `profiles`, `shoes` and `run_types` keep their "own rows only" rules. Two reasons:

1. Row rules can't hide single columns, so a friend allowed to read a run could read its heart rate.
2. `pullSince()` downloads every row it may read. Opening `runs` to friends would put their runs into the user's own history, totals, badges and targets.

Everything about friends goes through Supabase functions (`security definer`, empty `search_path`, execute only for signed-in users) that check `auth.uid()` themselves. The new tables have Row Level Security on and no direct access for the app.

One internal function, `shared_run(run, shares)`, builds what a friend gets. It starts from nothing and adds the shared fields, so a column added to `runs` later stays private until someone adds it there. The app can't call it directly.

| Function | Does |
|---|---|
| `find_user(username)` | exact match → short name (full for a friend or someone who sent you a request) and how you are connected; nothing for unknown names |
| `send_request(user, shares)` | creates the request; asking again while it waits replaces what is shared; refuses yourself, and says how you are connected if you already are |
| `approve_request(user, shares)` | only the receiver can |
| `remove_friend(user)` | decline, cancel and remove |
| `set_shares(user, shares)` | only your own side; unknown names refused |
| `friends_home()` | friends, requests in both directions, new kudos |
| `friend_feed(before, limit)` | accepted friends' runs, basic fields + kudos; `limit` at most 50 |
| `friend_run(owner, run)` | one run with its shared fields |
| `set_kudos(owner, run, on)` | accepted friends only, on runs they can see |
| `run_kudos(run)` | names, only for your own run |
| `kudos_seen(until)` | clears the new kudos up to the newest one shown, so later ones stay new |

## Data

Migration `supabase/migrations/2026-12-16-friends.sql`. **Bar runs it before opening the new code.** No change to existing rows.

- `profiles.username` text, unique, with the character rule as a check. Null for existing accounts until they fill the form. Other users reach it only through the functions.
- `profiles.zone_starts` jsonb: the 4 heart rates where zones 2–5 start, as the owner's phone computes them. The server needs them to add up time per zone without copying the zone formulas. The friend receives only the 5 totals. The phone saves them whenever the computed value differs from the stored one. Missing → no zone part.
- `friendships`: `requester`, `addressee`, `accepted_at` (null = waiting), `requester_shares`, `addressee_shares` (text arrays), `created_at`. One row per pair, whoever asked first. Deleted with either account.
- `kudos`: `owner`, `run_id`, `giver`, `seen`, `created_at`. One per person per run. Deleted with the run or either account.
- No extra index on `runs`: the feed sorts the friends' runs per request, which is fine for a handful of friends.

Coach links (RA-50) will get their own table, since a coach can also be a friend.

On the phone: `username` and `zone_starts` join `profiles` in SQLite. **The version goes to 16**, not 15: some phones are already at 15 (see the handoff, RA-31). Friends, their runs and kudos are **never written to SQLite**.

**Saving a username:** the form first updates `profiles.username` on the server and waits for the answer. Only after that does the normal profile save run, with the same username in it (left out when it didn't change, so an old name on one phone can't undo a rename made on another). A taken name can therefore never reach the outbox, where a rejected change would take the rest of the form with it.

## Code

- `src/friends/friends.ts` — pure: username rule, share groups and defaults, names in a sentence, server answer → feed items, merging pages. Self-check `src/friends/friends.check.ts`.
- `src/api/friends.ts` — all the calls above.
- `src/store/useFriendsStore.ts` — in memory only: friends, requests, feed, new kudos. Emptied on logout.
- `src/components/Person.tsx` — initials, name and small line, used by every friends screen.
- `src/components/FriendsFeed.tsx` — the Friends side of the Runs tab, so `runs.tsx` only gains the switch.
- `src/components/MapPlaceholder.tsx` — moved out of `app/run/[id].tsx`, used by both run screens.
- `app/friends/index.tsx`, `app/friends/[id].tsx`, `app/friend-run/[owner]/[id].tsx`.
- `app/personal-info.tsx`, `src/utils/profile.ts`, `app/(tabs)/more.tsx`, `app/(tabs)/_layout.tsx` — username and the dot.

The friend's run screen reuses the charts and the splits / steps tables, not the whole run screen: that one reads the user's own stores and has editing in it.

JavaScript and SQL only. No new package and no new build.

## Errors and edge cases

- **Offline:** the feed keeps what was loaded since the app opened, with "Couldn't load new runs. Check your connection and pull down to try again." Mine works as today. A new account, or an existing one right after the update, can't get past the form without internet; the form says so.
- **Kudos** show at once and go back if the server refuses.
- **Removed while looking:** the run closes with "This run isn't available any more."
- **Both send at the same moment:** one row per pair; the second gets the first one's request to approve.
- **Deleted or hidden run:** leaves the feed at the next refresh.
- **Logout during a call:** the answer is dropped, so it can't show up for the next user.
- **Refresh:** `friends_home()` runs when the app opens or returns to the front, and when the Friends side opens. There is no live update.

## Tests

- `node src/friends/friends.check.ts`: username rule, sharing groups, one / two / many names, page merging without doubles, a run with nothing extra shared.
- `supabase/tests/friends.sql`: makes three test users inside a transaction, checks, and rolls back. A search gives a stranger only the short name; friends and the receiver of a request get the full name. Strangers and waiting requests see nothing; each switch adds only its own fields; heart rate inside splits and steps is removed; corrected values are used; runs before the start date are hidden; a removed friend loses access; nobody can approve their own request; direct reads of `runs`, `friendships` and `kudos` return nothing of others.
- `src/utils/profile.check.ts`: a profile without a username isn't complete. `sync.check.ts` keeps passing; `npx tsc --noEmit` is clean.
- **On the phone, with two accounts:** register with a taken and a free username; existing account sees the form once; request, approve, decline, cancel, remove; each switch; kudos and the dot; miles on one side; offline; own totals, badges and targets unchanged.

## Not in this version

Comments, comparing with a friend's run (RA-53), coach (RA-50, RA-54), groups (RA-55), QR codes, push notifications, the real map.

Before the public release (RA-33): blocking a user and a limit on searches and requests. Friends also have to be covered by the privacy policy.
