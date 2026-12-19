# People tab: feed, list, bell and one page per person — design

Date: 2026-12-19 · Branch: `feature/people-design` · Status: approved by Bar (2026-12-19), with smaller dots, kudos on every run and a comment button · Builds on `2026-12-19-people-links-design.md` (who sees what: unchanged here)

Today the add-person icon opens one page with everything on it: search, requests, sent requests, coach and friends. Removing someone is a hidden swipe, and notices pile up above the feed. This spec gives each of those its own place.

Bar agreed to the direction on a sketch (2026-12-19). Details marked *proposed* are Claude's and not discussed yet.

**Not here:** friends' maps (next branch), coach targets (RA-54), the comments themselves (only their button), push notifications (RA-59), profile photos, a feed of trainees' runs.

## The bar

| Place | Friends side | Trainees side |
|---|---|---|
| Left | bell | the same |
| Middle | Friends \| Trainees switch | the same |
| Right | add person | the same |

The bar is the same on both sides, so the switch never moves (Bar, 2026-12-19, after trying the first version).

- **Feed / list button:** on the page, not in the bar: at the right of the first line of the Friends side, the same place in both views. It scrolls away with the content. It shows the icon of the view it switches to: `list.bullet` in the feed, `rectangle.grid.1x2` (stacked cards) in the list. VoiceOver: "Show list of friends" / "Show feed". The app opens on the feed and keeps the chosen view while it stays open.
- **Bell:** `bell`, with a small red dot when something waits (red: Bar, 2026-12-19, a dot in the icon's colour was almost unseen). It is the same rule as the dot on the People tab.
- **Small dots (Bar, 2026-12-19):** the People tab's icon has the same small red dot as the bell, without an edge around it. iOS gives its own badge one big size, so the app draws the icon with the dot as a picture; if that fails, the normal badge shows.

## Feed

- Runs are grouped by day: Today, Yesterday, then the date (*proposed*: "Thu, Dec 17").
- Card: initials, name, run type with its colour dot (only if that friend shares the type); the distance big; time and pace below; then the reactions.
- **Reactions (Bar, 2026-12-19):** a thumbs-up with the number of kudos, and a comment button, on every run of someone else: feed, person page, friend's run and trainee's run. Tapping the thumbs-up gives or takes back kudos; there is no other kudos button. Outline = not given, filled = given. Each touch area is at least 44 pt.
- **Comment button:** shown now, works later. Until then a tap says "Comments are coming later." Hide it before the App Store release (RA-33) if comments aren't built by then.
- Tap the card = the run. Tap the initials or name = that person's page (*proposed*).
- Above the first run only the line with the feed / list button, and a connection error.
- No empty map box now. When maps come, the map goes between the name and the distance, only on runs that have one.
- No friends yet: "Add a friend to see their runs here." with Add a friend, as today.

## List

In this order; a group without people isn't shown:

1. **Your coach** (or Your coaches): name, and "Also your friend" when so.
2. **Friends**: by name, with "Last run yesterday · Long run" (the type only if shared). A friend with no run to show: "No runs to show yet".
3. **Sent**: friend requests, with Cancel.

- A tap opens the person's page. Swipe left to remove stays as a shortcut, with the same question first.
- Trainees never show here.
- Coach requests I sent move to the bottom of the Trainees side, under Sent, with Cancel (*proposed*: they are future trainees).

## Bell page

Title "Waiting for you". In this order:

1. **Coach requests** and **friend requests**: the texts and Approve / Decline of today. Approving a friend opens the sharing choice, as today.
2. **"Avi no longer coaches you. You're still friends. Choose what Avi sees."** Opens that choice.
3. **New kudos**, one row per run, newest first: "Avi and Noa gave you kudos" with the run's distance and day. A tap opens the run. A run that is not on this phone (older than my start date): names only, no tap.

- Kudos count as seen when the page opens; they stay on screen until it closes. Today all of them count as seen after opening one run (*proposed*).
- Requests and choices stay until they are answered.
- Empty: "Nothing is waiting for you."

## Add a person

The page behind the add-person icon keeps only: own username, search by exact username, and the result with Add friend and Coach. The rest of today's page moves to the list and the bell.

## One page per person

For coaches and friends. From top to bottom:

1. Large initials, name, @username, and who they are to me: "Your coach", "Your friend" or both.
2. **What Avi sees**
   - Friend: a row with a short summary, such as "Basics + 3 more" ("Basics" = date, distance, time, pace). It opens the switches, which save per tap, as today.
   - Coach: "All your runs, because Avi coaches you." Nothing to change.
   - Not chosen yet: "Nothing until you choose", opens the choice.
3. **Avi's runs**, if we are friends: the 3 latest, then "Show all runs" (more load while scrolling). Only a few at first, so that Remove stays in reach. The same cards as in the feed, without the name. A tap opens the run.
4. **Remove as coach** and / or **Remove friend**: red text, always visible at the end of the page. They use today's questions. After Remove as coach, if still friends, the choice of what they see opens right away.

Special cases:
- **Coach who isn't a friend:** no runs part.
- **We coach each other:** in place of the runs, a row "Also your trainee" that opens the trainee page.
- **A friend who shows nothing yet** (no runs, or they haven't chosen): "No runs from Dana to show yet." The app doesn't say which of the two it is.
- **Removed by the other side while the page is open:** after the next load it says "You and Avi aren't connected any more."

The **trainee page** keeps its numbers, weeks and runs. It gets the same top, and its end shows Remove trainee, and Remove friend when they are also a friend. "Also your friend · What Dana sees" stays.

## Data

No new table or column, and no change in who may see what. One migration, `supabase/migrations/2026-12-19-people-design.sql`:

| Function | Change |
|---|---|
| `friend_feed` | new optional `who`: only that friend's runs. Also sends `typeName` and `typeHue` when the owner shares the type (today the feed gets no type at all) |
| `friends_home` | each friend also gets `lastDay`, and `lastLabel` (the type, only if shared) |

- Both read through `private.friend_runs`, the one place that decides what a friend may see. A stranger, a trainee or someone who hasn't chosen gives an empty answer.
- `friend_feed` gets a new parameter, so the old one is dropped and created again with the same rights. The installed app keeps working after the migration; the new app needs the migration first.

## App

| File | Change |
|---|---|
| `app/(tabs)/people/index.tsx` | the bar: bell, switch, add person |
| `src/components/FriendsFeed.tsx` | day groups, no notices on top |
| `src/components/FriendRunCard.tsx`, `Reactions.tsx` (new) | one run card for the feed and the person page; kudos and comment button for every screen |
| `src/components/FriendsList.tsx` (new) | the list |
| `app/friends/waiting.tsx` (new) | the bell page |
| `app/friends/index.tsx` | only username and search |
| `app/person/[id].tsx` (new) | the person page |
| `app/friends/[id].tsx` | stays the sharing choice; Remove friend moves to the person page |
| `src/components/TraineesList.tsx`, `app/trainee/[tid].tsx` | Sent group; same top and end |
| `src/friends/friends.ts` | pure helpers: day groups, sharing summary, kudos per run, "something waits" (one rule for the dot and the bell) |

- A person's runs live in the page's memory only, like the feed; never in SQLite or the run store.
- Removing a coach or friend is written once and used by the list and the page.
- JavaScript and SQL only: `eas update`, no new build.

## Errors

- Offline: what was loaded stays, with today's "Couldn't load" line. A failed kudos goes back and says so.
- A failed Approve, Decline or Remove changes nothing on screen and says so.

## Tests

- `supabase/tests/friends.sql`, new cases: `who` returns only that friend; a stranger, a waiting request, a trainee and a friend who hasn't chosen give nothing; the type comes only when shared, in the feed and in the last run. Then also `people-links.sql` and `coach.sql`.
- `node src/friends/friends.check.ts` for the helpers; `npx tsc --noEmit` and all other self-checks; the iOS bundle.
- On the phone, two accounts: feed and list, the bell with each kind of row, remove from the page and by swipe, change what is shared, a small iPhone or larger text for the bar.

## Docs when done

`FRONTEND_SPEC.md` (People), `architecture.md` (Friends, Coach), `CLAUDE.md` (Friends), `docs/HANDOFF.md`.
