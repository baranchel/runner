# RA-67 + RA-68 Races and calendar — design

Date: 2026-12-25 · Branch: `feature/races` · Direction agreed with Bar in chat with mockups; approved by Bar on 2026-12-25.

## Goal

One calendar with the runs I did and the races ahead, a live countdown to my next races on Home, and friends I can add to a race.

## Decisions (Bar, 2026-12-25)

- Our own race table with name, date, distances and place. Facts only, no copied texts or pictures. Automatic updates come later.
- The calendar looks like [this post](https://x.com/marten_maxxx/status/2135395547121176906): a wall calendar with rings whose page rolls up to the next month. Races are tiles with a short city code.
- Under the calendar: the races of the month with a picture of the city. A tap on a date shows the details of that day.
- A race can be added by hand.
- Countdown in days, hours, minutes and seconds, to the start time if there is one, otherwise to 00:00 on race day. Home goes through my races from first to last.
- The calendar is a section in **More** and includes past runs.
- A friend I add to a race sees it on their Home and in their calendar.

Proposed by Claude and approved with the design: everything marked ◆ below.

Left out: automatic updates of the table, a map of races, registering for a race, reminders before a race, inviting someone who isn't a friend, free text between friends.

## Calendar (`app/calendar/index.tsx`)

Opened from More → Training → **Calendar** (first row, "Next race in 84 days") and from the countdown on Home. The bar has Today and +.

**Big number on top**, digits roll when the month changes:

| Month | Number |
|---|---|
| Past, and the current one | Distance run, "11 runs in December" |
| Later, with a race I signed up for ahead | Days to my next race |
| Later, without one | "6 races in March" |

**The page:** month and year, arrows, weekdays from the user's week start, six rows so the height never changes. A swipe left or right turns the page too. Next month rolls the page up and away; previous month rolls it back down. About 0.55 s (Bar tried 0.75 s: a little slow); taps wait until it ends.

**One tile per day**, the first that applies:

1. My race: city code on Tartan. ◆ Interested = Tartan outline, Signed up = filled.
2. A race a friend added me to, not answered yet: outline with a small dot.
3. Runs: the day's distance in the user's unit (no unit on the tile), in the run type colour of the longest run, like the consistency map.
4. Another race: city code on grey. Only from today on: past races that aren't mine are not shown.

More than one race on a day: a small "+2" at the top right corner of the tile, never beside the date (Bar). Today is a black circle, or a black ring around its tile.

**Under it:** ◆ a switch **All | Israel | Mine** for the races (the middle one is the phone's region; left out when the table has no race there). Then the month's races and runs by date, runs as the existing `RunCard`. A race row has the city picture, name, date, place and distances.

**Race page** (`app/race/[id].tsx`, Bar 2026-12-25, after a video and a preview): opened from a race anywhere. The city's picture reaches under the bar, the name and the days are large on it, then hours, minutes and seconds, **also for a race that isn't mine**. The colour of the page is the light at the start (night, dawn, day, dusk) and changes with the distance. No line of the day (Bar); maybe the expected weather later. Below: distances, the two buttons, details, credit. A day in the calendar shows a large picture card per race. This replaces the full card described next.

**Tap on a date:** only that day, in full. A race shows picture, date, place, each distance with its start time, a link to the website, and the buttons below. "Whole month" goes back. 

- Not mine: **I'm signed up** (the one filled button; asks for the distance when there are several) and **Interested** (one tap). Approved by Bar on 2026-12-25 with a mockup, in place of a form.
- A distance can be run on another day than the race (Geneva 10 km: the evening before). My race is then on that day.
- Mine: status, distance, target time, who runs with me, Add friends, Edit, Remove.
- Date not confirmed: "Date not confirmed yet" under the date.

## My races

**Add / Edit** (`app/calendar/race.tsx`, native sheet):

- From the table: status Interested | Signed up, distance (one of the race's), ◆ target time (optional). The rest belongs to the table and can't be edited.
- By hand (+): name, date, distance, and optionally city, start time and website. Its tile shows the first three letters of the city, or of the name without a city. It is private: only friends I add see it.

A race date in our table can change. My race then moves with it, on every phone.

**After the race ◆:** from the end of the race day, for 14 days, the app looks for my longest run on that date with a distance within 10 % of mine. Home asks "Is this your Tel Aviv Marathon?" with Confirm and Not this one. Confirmed: the race shows the run's time and opens it, next to the target time if there is one. The calendar also offers "Choose run" on a past race of mine. RA-67's page with all results = the list **Results** at the end of the Mine side.

## Countdown on Home

A card below the New run card, only for races I **signed up** for that haven't started. City picture, name, date and distance, big days, then hours, minutes and seconds, "Race 1 of 3". Swipe to the next race; the digits roll to its numbers. A tap opens the calendar on that day. No race: no card.

- It counts to the start of **my distance**, or to 00:00, in the **race's own time zone**. A race added by hand uses the phone's time zone ◆.
- After the start and until the day ends: "Race day!" in place of the numbers.
- The clock only runs while Home is on screen and the app is open. It is computed from the time each second, never counted down, so it can't drift.
- **Motion rule:** the seconds move by themselves, a new exception in `FRONTEND_SPEC.md`. Reduce Motion: digits change without rolling, and the page changes without the roll. VoiceOver reads "84 days, 7 hours" once, not every second.

## Friends

**Add friends** on a race of mine lists my friends. Everyone chosen gets the race at once:

- **Their Home:** a card "Dana added you to a race" with name, date, place, **I'm in** and **No thanks**.
- **Their calendar:** the outlined tile with the dot, and the same buttons on that day.
- **I'm in** ◆ asks for the distance and makes it their own race, signed up. It joins their countdown. Only then do they count as running it.
- **No thanks** removes it. I see "Not running" beside their name, and can add them again.
- A push message "Dana added you to the Tel Aviv Marathon", with its own switch **Race invitations** in the group Friends, on by default. A tap opens the calendar on that day.

**Who sees whom:** only the two people of an invitation: whoever added me, and whoever I added. Two friends I added don't see each other, unless one adds the other. They see name, distance and status, never the target time ◆.

**Endings:** I remove the race: open invitations go, friends who said yes keep theirs. They remove theirs: I see "Not running". We stop being friends: the invitation goes, and each keeps their own race.

**A race added by hand** is copied to the friend. When I change its name, date, city or start time, their copy changes too, as long as we are friends.

Invitations need a connection, like everything with friends. My own races work offline.

## Data

**`races`**, the shared table, read-only for the app:

`id text` ("tel-aviv-marathon-2027"; one row per edition) · `name` · `date` · `confirmed bool` · `city` · `code` · `country` (ISO) · `country_name` · `tz` ("Asia/Jerusalem") · `surface` (road / trail / null) · `distances jsonb` (`[{"km": 42.195, "start": "06:00" or null}]`, with a `date` when it isn't the race's day) · `website` · `photo` · `photo_credit` · `cancelled bool` · `updated_at`

- Rows are never deleted: a cancelled race gets the flag, and stays only for those who have it, marked "Cancelled".
- Source: `supabase/race-data/races.json`, which also keeps the page each date was read on and the day it was checked. `scripts/gen-races.mjs` checks it and writes the SQL (insert or update). A later automatic update only has to change that file.
- The phone keeps a copy in SQLite, pulled with the rest of the sync by `updated_at`, never written by the app.

**`my_races`**, own rows only, synced through the outbox like `targets`:

`id uuid` (made on the phone) · `user_id` · `race_id` (null = by hand) · `status` (interested / signed) · `distance_km` · `target_sec` · `run_id` · `no_run bool` ("Not this one") · for a race by hand `name`, `date`, `city`, `start_time`, `website` · `deleted` · `updated_at`

- The same race twice (added on two phones offline): the app shows the older one. No unique rule in the database, because a refused change is marked failed for good.
- `run_id` has no foreign key; a run that is gone shows as no result.

**`race_invites`**, no direct access, only through functions:

`entry` (the inviter's `my_races.id`) · `inviter` · `friend` · `state` (open / in / out) · `joined` (the friend's `my_races.id`) · `created_at` · primary key (`entry`, `friend`)

- `invite_to_race(entry, friends)`: the entry must be mine, and each person an accepted friend. At most 20 per race. If the friend already has that race from the table, the invitation is "in" at once.
- `answer_race(entry, yes, distance)`: makes the friend's own race in the same transaction, or marks it out. A second call changes nothing.
- `races_home()`: open invitations to me with the race's facts, and per race of mine who runs with me.
- Triggers: a removed race and an ended friendship tidy the invitations; a changed race by hand updates the copies; a new invitation sends the message through `private.tell()`, with its one-sound-an-hour rule.
- Deleting an account removes all of it.

`runs`, `profiles` and `my_races` get no rule for other users.

## Race data

195 races collected on 2026-12-25 from the races' own pages: 40 in Israel, 155 worldwide (101 of them in Europe). They are in `supabase/race-data/races.json`; `REVIEW.md` beside it is the list for Bar to check.

- 12 have no date yet or only one from another calendar in Israel (Etzba HaGalil, Arad-Masada, Bible Marathon; Istanbul, Munich, Singapore and others). They stay in the file and out of the table until a date is confirmed.
- The others that aren't confirmed go in, marked "Date not confirmed yet": New York, Nice-Cannes and others whose own site couldn't be read, races whose site gives only a range of days, and four that are only on the Israel Athletics Association's calendar.
- Many races share a Sunday, so "+2" on a date will be common in spring and autumn.
- Only `confirmed` when the date was read on a race's own, organiser's or registration page.
- The start times collected are the first start of the day. Each goes to a distance only where the page says so, otherwise to none: 00:00 is better than a wrong time. This needs one more pass over the pages.
- **Bar sees the whole list before the migration is written.**

**City pictures:** chosen by Bar, never generated. Claude suggests free-to-use photos from Wikimedia Commons with their credit; public bucket `race-cities`. The credit shows small on the race's details. A city without one gets a plain tinted tile with its code.

## Look

- The calendar is the one exception to flat cards: rings, page edge and the rolling paper have shading. Everything else keeps `palette`, `font` and `shape`.
- The roll: the old page is cut off along a slightly slanted line, a shaded band of paper runs along that line, and the new month lies below. `react-native-reanimated` and `react-native-svg` only, so no new build. **It is built first and tried on Bar's phone before the rest.** If it isn't smooth, the fallback is a straight roll without the slant.

## Code

- `src/races/races.ts` pure: my races with the table's facts, next races, tile per day, number on top, run suggestion, code of a race by hand.
- `src/races/countdown.ts` pure: start in a time zone → moment, and what is left.
- `src/components/WallCalendar.tsx` (page, rings, roll), `Countdown.tsx` (digits; `Digit` from `Rolling.tsx` gets a duration).
- `src/store/useRaceStore.ts` (table + my races, from SQLite), `src/api/races.ts` (the three calls; invitations in memory only).
- `src/notify/notify.ts`: switch `raceInvite`, tap `race`.

## Testing

- `src/races/races.check.ts`: order of tiles, several races on a day, a table date that moves, doubles, run suggestion at the 10 % edge, miles, both week starts.
- `src/races/countdown.check.ts`: Boston and Tel Aviv seen from Israel, a clock change between now and the race, no start time, exactly at the start, race day over.
- `sync.check.ts` (two new tables, `races` never written), `notify.check.ts`, `gen-races.mjs` refuses bad rows.
- `supabase/tests/races.sql`: a stranger or former friend can't invite, answer or read; nobody writes `races`; no target time leaves; copies change only between friends; endings; account deletion. Then the six other files again.
- Phone: roll speed, countdown, offline adding, two accounts for invitations and the message.

## Order and release

1. The roll on the phone.
2. **Part A:** race table, calendar, my races, countdown, results. Usable on its own.
3. **Part B:** friends and the message.

Each part: its SQL migration **before** the `eas update`. JS only: build 1.6.0 stays.

**Release (RA-33):** names of races typed by hand reach friends (Apple's report and block rules), the privacy policy mentions races and invitations, photo credits.

Docs: `architecture.md`, `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`. Jira RA-67 and RA-68: drafts for Bar to approve.
