# Comments on runs (RA-52, RA-75): design

Date: 2027-01-01 · Branch: `feature/comments` (from `feature/ui-ux`) · Status: approved (Bar, 2027-01-01)

Mockup: https://claude.ai/artifact/2vRNwAgp5f4mfkr3H1m3X6 (source `.superpowers/brainstorm/comments/index.html`, not in Git)

## Goal

Friends, coaches and the runner can talk under a run: written comments first, then ready-made ones sent with one tap.

**Decided (Bar, 2027-01-01):**

- Everyone who can see a run reads all its comments, also from people they aren't connected with. That includes a coach's comments: the trainee's friends see them.
- Only the run's owner gets a notification.
- A tap on a commenter opens their profile (not in the mockup).
- The mockup, with its three choices: a ready-made comment leaves the buttons once sent; no ready-made buttons on my own run; the Comments row on my own run shows only when there are comments.

One Supabase migration, then an `eas update` to 1.7.0. No new build.

## Who may do what

| | Read | Write | Delete | Report |
|---|---|---|---|---|
| The run's owner | yes | yes | any comment | others' comments |
| A friend who sees the run | yes | yes | own | others' comments |
| The owner's coach | yes | yes | own | others' comments |
| Anyone else | no | no | no | no |

- "Sees the run" is the rule that already decides about kudos: `private.friend_runs`, or `private.coaches()` with `private.trainee_runs()`.
- **No access any more:** reading, writing and reporting stop at once. Comments between two people go when their last link ends, in both directions, as with kudos. Comments they wrote on a third person's run stay.
- A deleted run or account takes its comments with it.
- Comments can't be edited.

## Screens

**Under someone else's run** (feed, person page, friend's run, trainee's run): the comment button of `Reactions` shows the number of comments (nothing when 0) and opens the comments page.

**My own run:** under the kudos line a row "Comments", with the number and a chevron. Only when there is at least one.

**Comments page**, one page for everybody:

- Title "Comments". Under it one line: "Dana Katz's run, 18.20 km, Dec 30", or "Your run, …" on my own. Distance in the reader's unit.
- Oldest first, opened at the newest. Each comment: photo or initials, short name ("Avi K", "You" for mine), how long ago, text.
- **Tap on the photo or the name** opens who wrote it: a friend or my coach → their page (`app/person/[id].tsx`), my trainee → the trainee page, anyone else → the profile page of the people search (`app/friends/profile.tsx`): photo, name, username, and the cards to add them as friend or trainee, nothing about their runs. My own comments open nothing. VoiceOver: "Dana K, opens their profile".
- At the bottom a text field ("Add a comment", "Reply" on my own run) and a round send button, off while the field is empty. It grows up to 5 lines and stays above the keyboard.
- **Ready-made buttons** above the field, in one row that scrolls sideways: Great run! · Strong pace! · What a distance! · Well earned rest · See you out there. A tap sends at once, as a normal comment. A button is gone while I have that text on this run.
- **Coach:** when I coach the owner, a line above the buttons: "Noa's friends can see this too."
- **Hold a comment:** the iPhone's own action sheet with Delete comment, Report comment or both, and Cancel. VoiceOver gets the same as actions.
- Pull down loads again. Nothing updates live while the page is open.

**Bell:** a group "Comments" above Kudos, one row per run: "Dana and Avi commented on your run", with distance and date; a tap opens the comments. New comments light the dot on the bell and on the People tab.

**When a comment counts as seen:** when its row showed under the bell, or when I opened that run's comments.

**Ending a friendship:** the question now says "… and kudos and comments between you are deleted."

## Texts

| When | Text |
|---|---|
| No comments | No comments yet. |
| Loading failed | Couldn't load the comments. Check your connection, then tap to try again. |
| The run isn't visible any more | This run isn't available any more. |
| Sending failed | Alert "Comment not sent": Check your connection and try again. The text stays in the field. |
| Too many | Alert "Comment not sent": You've written many comments in a short time. Try again in a few minutes. |
| Deleting failed | Alert "Couldn't delete": Check your connection and try again. |
| Reported | Alert "Comment reported": You won't see it any more. |
| Reporting failed | Alert "Couldn't report": Check your connection and try again. |

## Notification

- To the owner, when somebody else comments: "Dana commented on your run", below it "12.4 km · Dec 30". More people on the same run: "Dana and Avi commented on your run", in place of the older message.
- **Never the text of the comment:** it could hold health data, and it would show on the lock screen.
- Sound rules as today: silent from 22 to 7, at most one sound per run per hour.
- A tap opens the comments of that run.
- Switch "Comments" under More → Notifications → Friends, on by default.

## Data

**`public.comments`**: `id` (uuid, made on the phone), `owner` + `run_id` → `runs` (cascade), `writer` → `auth.users` (cascade), `body` (1–500 characters, trimmed), `seen`, `created_at`. Index on `(owner, run_id, created_at)` and on `(writer, created_at)`.

**`public.comment_reports`**: `comment_id` + `reporter` as key, `writer`, `owner`, `run_id`, a copy of `body`, `created_at`. No link to the comment itself, so a report survives its deletion. It goes with the account of the writer or the reporter.

Both have Row Level Security on, no policies and no grants, like `kudos`. The app reaches them only through functions that check `auth.uid()`:

| Function | Does |
|---|---|
| `run_comments(owner_id, run)` | The line at the top (owner's name, distance with edits, date), whether I coach the owner, and the newest 200 comments without those I reported. null = not visible. |
| `add_comment(id, owner_id, run, body)` | `ok`, `gone` or `limit`. The same `id` twice = one comment, so a second try after a lost connection adds nothing. |
| `delete_comment(comment)` | The writer, or the owner of the run. |
| `report_comment(comment)` | Saves the report; from then on the reporter doesn't see the comment. Others still do, until the writer or the owner deletes it. |
| `comments_seen(until, run)` | Marks my new ones as seen; `run` null = on all runs. |

- `private.sees_run(owner, run)` is the one rule for "sees the run", the owner included. `set_kudos` keeps its behaviour: nobody gives kudos on their own run.
- **The writer** comes as in the people search: `private.person(writer, short)` = id, username, photo and the short name, plus whether it's mine. So a commenter's username can be seen by everyone who sees the run; any user can already find it through the search (RA-76). Never anything about their runs.
- **Numbers:** `friend_feed()` and `friend_run()` get `comments` through `private.kudos_of()`; `trainee_data()` gets `comments` per run. A number never counts comments the reader reported.
- `friends_home()` gets `comments`: the unseen ones on my runs, as for kudos.
- **Limit:** 20 comments per writer in 10 minutes, counted in the table. Deleting frees places; that is accepted until the limits of RA-86.
- `private.forget_kudos()` also deletes the comments between the two.

## App

- `src/comments/comments.ts`, pure, self-check `node src/comments/comments.check.ts`: the ready-made texts and which are left, the length rule, grouping for the bell.
- `src/api/comments.ts`: the five calls.
- `app/comments/[owner]/[run].tsx`: the page. Comments live in the page only, never in SQLite or the outbox; without internet they can't be read or sent.
- After adding, deleting or reporting, the page tells `useFriendsStore` / `useCoachStore` the new number, so the feed and the run behind it are right on going back.
- `notify.ts`: kind `comment` and its switch. An app without this update opens Home on such a message.

## Order of work

1. Migration, `schema.sql`, SQL tests.
2. Written comments: page, numbers, own run, delete, report.
3. Bell, notification, switch.
4. Ready-made buttons.

## Tests

- New `supabase/tests/comments.sql`: who reads and writes (owner, friend, coach, a friend whose side is null, a stranger, signed out), runs before the start date, delete by writer / owner / somebody else, report and its copy after a deletion, link ended, the limit, the same id twice, a stranger's full last name and runs never in the answer, numbers without reported ones. The seven other test files after it.
- Notification: one message to the owner, none for the owner's own comment, none with the switch off, no comment text in it.
- `npx tsc --noEmit`, all self-checks, the iOS bundle.
- On the phone, two accounts: every row of the table at the top, keyboard with a long text, holding a comment, a tap on a friend, a trainee and a stranger, aeroplane mode, the message with the app closed, VoiceOver on one comment.

## Not now

- **Blocking a person, and limits on other actions:** RA-86.
- **Before the App Store (RA-33):** blocking, somebody who looks at reports quickly (today they only wait in the table `comment_reports`), a filter for offensive text, a contact address, and comments in the privacy policy. Check Apple's guideline 1.2 again then.
- Editing, answers to one comment, likes on comments, photos in comments, live updates, messages to other commenters.

## Jira

RA-52 says "Comments: not yet"; RA-75 says one ready-made comment per person per run, and tap again to take it back. Here several are possible and they are deleted like any other. New texts need Bar's OK.
