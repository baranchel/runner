# Notifications (RA-59)

> **Changed by Bar, 2026-12-27:** runs load when the app is opened, not in the background (§4 no longer holds). The message about a new run and the one about achievements are gone. Instead: a reminder 1 hour after a run loaded, only if it has no type or no effort, with the buttons "Confirm type: …" and "Open app to rate". Requests, race invitations and runs of friends and trainees got buttons too. See `architecture.md` → Notifications.

Branch `feature/notifications`. Decided with Bar on 2026-12-25.

## Goal

Soleprint tells the user when something happened, and the user decides about each kind of message. A new run is already in the app before it is opened.

## Build

Needs build **1.6.0** (new package `expo-notifications`, Health background waking). The recap video is a second PR; Bar makes the one build after both are merged. Because `app.json` goes to 1.6.0, `eas update` no longer reaches phones with 1.5.0 from then on.

## Not in this version

- Messages for features that don't exist yet: comments (RA-75), races (RA-67). Each gets its switch with its feature.
- Reminders to run, streak warnings, weekly summary, marketing.
- Shoes: a run only gets a shoe inside the app, where the 90% / 100% pop-up already shows.
- A number on the app icon; buttons inside a notification.

## 1. The messages

| Message | Example | Tap opens |
|---|---|---|
| New run | "Great run! 🎉" / "10.2 km at 5:12 /km. What type was it?" | Home (New run card) |
| Achievement or target reached | "Your fastest 10K ever! 🏆" / "10.2 km at 5:12 /km. What type was it?" | Home; the full-screen moment opens as usual |
| Friend request | "Dana Levi wants to be your friend" | Waiting for you |
| Request accepted | "Dana Levi accepted your friend request" | Dana's page |
| Kudos | "Dana and 2 others gave you kudos" / "10.2 km · Dec 25" | The run |
| A friend's new run | "Dana ran 8.4 km" / "5:30 /km" | That run |
| Coach request | "Dana Levi wants to coach you" | Waiting for you |
| Coach's target | "New target from Dana" or "Dana changed your target" | Targets |
| Coach request accepted | "Dana Levi accepted you as coach" | Dana's trainee page |
| A trainee's new run | "Dana ran 8.4 km" / "5:30 /km" | That run |
| Daily review | "3 trainees ran" / "Dana, Tom and Noa" | People → Trainees |
| Year recap | "Your 2026 is ready" | The recap |

- Distances and paces use the receiver's own unit.
- Only distance, time, pace, date, names and achievements appear. Never health data.
- **New run lines:** a fixed list of friendly openings (such as "Great run!", "Strong work!", "Nice one!"), chosen by the run's id, so the same run always gets the same line. They never say "today": a run may load later.
- **One message per own run.** With several achievements, the best news wins: 1st place, then a new badge, then a reached target. If Achievements is off, the run gets the normal line. If New run is off, only a run with an achievement gives a message.

## 2. More → Notifications

A new row and page of its own (`app/notifications.tsx`). Each change saves at once and syncs to every device.

| Group | Switch | Default |
|---|---|---|
| My runs | New run | On |
| | Achievements and targets | On |
| Friends | Friend requests | On |
| | Request accepted | On |
| | Kudos | On |
| | Friends' new runs | **Off** |
| My coach | Coach requests | On |
| | New or changed target | On |
| My trainees (only for someone who coaches) | Request accepted | On |
| | Trainees' runs | On |
| | ↳ Per trainee / Daily review (shown while on) | Per trainee |
| | ↳ Time (shown with Daily review) | 20:00 |
| Soleprint | Year recap | On |

- The time is Apple's own time picker, in steps of 15 minutes.
- If notifications are off in iOS, the top of the page says so, with a button to the iOS settings. If iOS was never asked, the button asks.

### One person's runs

The page of a friend and of a trainee gets a switch: "Tell me when Dana runs".

- It starts at the general setting and **the person's own switch is stronger**.

| General setting | A person's switch starts |
|---|---|
| Friends' new runs off | Off |
| Friends' new runs on | On |
| Trainees' runs: Per trainee | On |
| Trainees' runs: Daily review | Off |
| Trainees' runs off | Off |

- So with Friends' new runs off and Dana on, only Dana's runs give a message.
- With Daily review and Dana on, the coach gets a message for each of Dana's runs **and** the daily review, which includes Dana.
- The daily review always covers all trainees, whatever the switches on their pages say.
- Setting the switch back to what the general setting says makes the person follow it again.
- Someone who is friend and trainee has one switch, on the trainee page, with the trainee rules. One run never gives two single messages.
- The switch is only about their runs. Requests and kudos follow the general switches.

## 3. Permission

iOS asks only once, so the app first asks in its own words: "Get notified?" with Not now / Turn on. Turn on opens Apple's question. The app asks once per phone, at the first of these moments, and never at launch:

- after the user sent or approved a friend or coach request;
- after the user chose the type of a new run;
- when the user turns on a switch for a person.

Not now is final for these moments; More → Notifications can always turn them on.

## 4. New runs in the background

1. `background: true` for the Health library in `app.json`. After Health access, the app registers workouts with `configureBackgroundTypes`; logout clears it.
2. iOS wakes the app when a workout is added. The library keeps it awake for about 25 seconds.
3. `importNewRuns()` runs as now, with a short version for the background: the sync before the import waits at most 5 seconds (and is required only until the first full pull), and backfills, routes and shoe pop-ups wait for the next opening.
4. **App closed by iOS:** since SDK 58 Expo starts the app's code only with a screen. A small config plugin (`plugins/background-start.js`) starts it without one, and the screen takes over when the user opens the app. Added after the review.
5. The run is saved and uploaded, then the phone shows the message itself (a local notification with the run's id, so it can't show twice).

**Rules**
- Only for runs that started in the last 24 hours, only while the app is not open, and never for a first import.
- A failed read (phone locked) keeps the import position, so the next wake or opening gets the run.
- **Second read:** the Watch can send heart rate, distance samples and route after the workout. A run saved less than an hour after its end is read again at later openings, until one read happened after that hour. It writes only values from Health, never type, notes, shoe, sub-type, effort or edits, and never replaces splits by fewer splits.
- The app remembers for the last 20 runs when each ended and when it was loaded. The Notifications page shows this in a small "Loading times" row **in preview builds only**, for the phone test.

**Limits we can't remove:** iOS decides when it wakes the app; Health can't be read while the phone is locked; after swiping the app away iOS may not wake it until it is opened again.

If the phone test shows that runs come too late, the new-run message can be turned off with an `eas update`. Loading in the background stays.

## 5. Messages from the server

Everything about people is sent by Supabase: a database trigger → `pg_net` → Expo's push service → Apple. No Edge Function. Expo's docs say it doesn't store message contents beyond delivery.

**Data**

| Where | What |
|---|---|
| `public.devices` (no access for the app, functions only) | push token (key), user, time zone, distance unit, last seen |
| `profiles.notify` (jsonb, null = all defaults) | only the choices that differ from the default |
| `friendships.requester_notify` / `addressee_notify`, `coachings.notify` | true / false = the person's own switch, null = follows the general setting |
| `private.review_runs` | runs waiting for a coach's daily review |

**Functions for the app:** `register_device(token, tz, unit)` at every opening (a token moves to the user who is logged in), `forget_device(token)` before logout, `set_person_notify(other, as_trainee, value)`. `friends_home()` and `coach_home()` also return the person's switch.

**When a message is sent**

| Trigger on | Sends |
|---|---|
| `friendships` insert / accepted | Friend request / Request accepted |
| `coachings` insert / accepted | Coach request / accepted |
| `kudos` insert | Kudos |
| `targets` insert or update with a new `notice` | Coach's target |
| `runs` insert | A friend's or trainee's new run |

- **A run is only announced to someone who may see it**, with the same rules as the feed and the trainee page: accepted link, something shared (friends), on or after `runs_from`. Only runs that started in the last 24 hours, so a first import announces nothing.
- **Kudos:** one message per run, replaced as more arrive (`collapseId`). Only the first one makes a sound.
- **Daily review:** a `pg_cron` job every 15 minutes sends it to coaches whose chosen time it is in their time zone, then empties their list. Nothing on a day without runs. Trainees who are no longer trainees are left out.
- **Night (22:00–7:00 in the receiver's time zone):** messages from people arrive without sound and without lighting the screen. The daily review comes at its chosen time, with sound.
- Sending never blocks the action: if it fails, the request, kudos or run is still saved. There is no second try.
- Devices not seen for 60 days get nothing and are deleted.

## 6. In the app

- While the app is open no banner shows; an arriving message reloads people and targets, so the dot on the bell appears.
- A tap works with the app closed, in the background, and before the data is loaded: it waits for login and the stores, then opens the page. The message carries a kind and ids, never a free address; an unknown kind opens Home.
- A tap on something that is gone (friend removed, run deleted) shows that page's usual "not there any more" text.
- **Year recap:** the phone schedules it for Dec 26, 10:00, from 5 runs in the year on. If the app first gets this version between Dec 26 and Jan 14, it comes at 10:00 the next day, unless the recap was opened or its card closed.
- Logout removes the device, all scheduled messages and those already shown.

## 7. Code

| Piece | Where |
|---|---|
| Kinds, defaults, "who gets it", own-run texts, tap → page (pure) | `src/notify/notify.ts`, self-check `notify.check.ts` |
| Permission, token, local messages, taps | `src/notify/native.ts` (loaded lazily, Expo Go keeps working) |
| Calls to Supabase | `src/api/notify.ts` |
| Page | `app/notifications.tsx` |
| Server | `supabase/schema.sql` → Notifications, `supabase/migrations/2026-12-25-notifications.sql`, `supabase/tests/notifications.sql` |

## 8. Checks

- `notify.check.ts`: defaults, the person's switch against the general one (every row of the tables above), one message per run, texts in km and miles, taps.
- `import.check.ts`: which runs are read a second time, and that the second read leaves the user's fields alone.
- `notifications.sql`, in a transaction that is rolled back (`pg_net` sends only after a commit, so nothing leaves): who gets a message, and above all who doesn't: strangers, waiting requests, a friend who shares nothing, runs before `runs_from`, old runs, own actions, switched off. Also the daily review and a token that changes user. Then the five existing SQL tests.
- Phone test, two accounts: each message, tap with the app closed and in the background, silent at night, no banner while open. New run with the phone unlocked, locked, and after swiping the app away: note the loading times.

## 9. What Bar has to do

1. Run the migration **before** the build is used (it also turns on `pg_net` and `pg_cron`).
2. During the build, let EAS create the Apple push key.
3. After both PRs are merged: build 1.6.0, then the phone test.

**Release (RA-33):** the privacy policy must mention the push token, time zone, and that Expo and Apple deliver the messages.
