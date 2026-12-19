# Friends and coaches: one place per person — design

Date: 2026-12-19 · Branch: `feature/people` · Status: approved by Bar (2026-12-19) · Builds on `2026-12-16-friends-design.md` and `2026-12-18-coach-design.md`

Two people can be friends and coach and trainee at the same time. Today such a person is listed twice, and a trainee's runs also come in the Friends feed. This spec sets the rules. Example used throughout: **Avi coaches Dana**.

**Not here:** how the People tab looks and how people are managed (next spec, with mockups), coach targets (RA-54, own branch), push notifications (RA-59), coach code (RA-50).

## Rules

Decided by Bar (2026-12-19), unless marked *proposed*.

**Who sees whom**
- Avi sees Dana **only under Trainees**: not in his friends list, its count, or the Friends feed.
- Dana sees Avi in **one row**, marked as coach and, if so, friend. If they are friends, Avi's runs are in her Friends feed with what he shares.
- They coach each other: each sees the other under Trainees, and in the Your coach row, the place to end that side. Never under Your friends or in the feed (*proposed*).

**Becoming friends while Avi coaches Dana**
- Only Avi chooses what to share. Dana is never asked, because her coach already sees everything.
- Avi asks: he chooses in the request; Dana approves with one tap.
- Dana asks: she sends with one tap; Avi chooses when he approves.

**When coaching starts between friends**
- Dana's earlier choice for Avi is cleared. Avi's choice for Dana stays.

**When coaching ends, whoever ends it**
- Friends: Dana moves to Avi's friends list, but **he sees none of her runs until she chooses again**. Dana still sees Avi's runs.
- Dana gets a row in the app: "Avi no longer coaches you. You're still friends. Choose what Avi sees." It stays, and lights the People dot, until she chooses or removes him. The choice starts from the default (map only). If Dana ended it herself, the same choice opens right away (*proposed*).
- Avi's confirmation says: "You're still friends. You'll see Dana's runs again once she chooses what to share." (*proposed*)
- Not friends: the link is gone, as today, with no message to the other person.

**When the friendship ends but coaching goes on**
- Dana stops seeing Avi's runs. Avi still sees hers, as her coach.

**Kudos**
- A coach can give kudos on a trainee's runs, friends or not.
- Dana sees kudos from friends and coaches together, as today.
- Kudos between two people are deleted only when their last link ends (*proposed*; today, removing a friend deletes them).

## Data

`friendships` and `coachings` stay two tables. No new table.

`requester_shares` and `addressee_shares` may now be **null = not chosen**, and the other person then sees nothing. An empty list still means "only date, distance, time and pace".

One rule keeps everything above true: **a trainee's side towards their coach is always null.** When coaching ends, the null is simply still there, so access stays closed without any extra step that could fail.

Migration `supabase/migrations/2026-12-19-people-links.sql` drops the `not null` on both columns, clears the trainee's side for pairs who are already both, and replaces these functions:

| Function | Change |
|---|---|
| `private.friend_runs` (view) | skips an owner whose side is null. This also keeps trainees out of their coach's feed, so `friend_feed` itself stays as it is |
| `send_request`, `approve_request`, `set_shares` | store null when the other person coaches the caller, whatever the phone sent |
| `set_shares` | from a friend who doesn't coach the caller, null is refused |
| `approve_coach` | clears the trainee's side of a friendship or waiting friend request |
| `friends_home` | each person also gets `coachesMe` and `coachedByMe` (accepted links only) |
| `find_user` | also returns `coachesMe` |
| `set_kudos` | also allowed on a run the caller sees as a coach (from the trainee's start date on) |
| `trainee_data` | also returns kudos per run: count, and whether the caller gave one |
| `remove_friend`, `remove_coaching` | delete kudos only when no accepted link is left |

## App

- `src/friends/friends.ts` (pure): `Link.shares` may be null; helpers for "friends without my trainees" and "friends who wait for my choice" (`shares` null and not `coachesMe`).
- Friends list, its count, the feed's empty state and the dot use those helpers. The coach row gets the friend mark instead of a second row.
- `app/friends/[id].tsx`: skipped when asking or approving someone who coaches me. From the row of a coach who is also a friend it opens without switches, with Remove friend. It gets the "choose again" case, saved with a button, not per tap.
- A received request without a choice, from a trainee, says "You already see all their runs as their coach."
- Trainee page: when also friends, a row "What Dana sees" opens Avi's sharing choice, which has Remove friend.
- A trainee's run: `KudosButton`, reading and changing the kudos in `useCoachStore`. The rest stays read-only.
- JavaScript and SQL only: `eas update`, no new build.

## Errors and edge cases

- **Offline:** nothing changes on screen until the server answers, as today. A kudos that fails goes back.
- **Coaching ends while Avi has Dana's run open:** "Dana isn't your trainee any more", as today. Kudos are refused.
- **Dana's friend request still waits when coaching ends:** if Avi approves it later, they are friends and Dana gets the same "choose" row.
- **A coach request that was never approved** changes nothing when declined or cancelled.
- **Old app version after the migration:** the Friends screen can fail on a waiting request from a trainee. Publish the update straight after the migration.

## Tests

- `supabase/tests/coach.sql` and `friends.sql`, new cases: friends → coaching → ended gives Avi nothing until Dana chooses; a trainee's phone can't store a choice for her coach; feed without trainees and with full pages; kudos by a coach, by a stranger and after the end; kudos kept while one link is left; both coaching each other.
- `node src/friends/friends.check.ts`: the two helpers. `npx tsc --noEmit` and all other self-checks.
- **On the phone, two accounts:** both ways of asking; end coaching from each side; choose again; kudos from a coach; remove the friend but keep coaching.
