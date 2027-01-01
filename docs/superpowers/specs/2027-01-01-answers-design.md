# Clearer answers: requests, races, new run

Branch `feature/ui-ux`. JS only, sent with `eas update` to build 1.7.0: no package, no migration, nothing new stored.

**Bar, 2027-01-01:** all five ideas approved from tappable mockups, with two additions: the type step of the New run card offers the blocks, and "Signed up" works both ways (tap again = off).

**New button rule:** a question with two answers has two equal buttons side by side, the quiet one (grey) left, the main one (filled) right, 46 pt high. Links stay for everything that isn't an answer.

## 1. Requests (the bell)

- Friend and coach request: **Decline | Accept** (was: Approve, and Decline as a link).
- **Accept** never shares anything by itself: for a friend it opens "What Dana sees", as today. Back under the bell, the request has become "You and Dana are friends", with both photos sliding together and what Dana sees. A coach: "Dana coaches you now". It stands until the page is closed.
- **Decline** shows "Request declined" with **Undo** for 5 s, and only then tells the server. Leaving the page or the app sends it at once.

## 2. Add a person

- After sending, the found person stays on the page and the button is **✓ Requested**. A tap takes the request back.

## 3. Race page

- **Interested | Signed up** over the tabs, so they show on every tab. Tap = chosen, tap the chosen one again = off, tap the other one = change. It takes the place of "I'm signed up", "Interested", "Change to …", the line "✓ Signed up" and Remove.
- Turning it off removes the race from my races. It asks first when something would be lost: a target time, friends in the race, or a race typed by hand (which is deleted).
- Signed up for a race with several distances: **Which distance?** with one button per distance. Only a distance the user opened or tapped is taken over by itself.
- A race that is over or cancelled keeps the old line and Remove.

## 4. Invitation to a race (Home, calendar, race page)

- **No thanks | I'm in.** "I'm in" asks for the distance in the card (a race typed by hand: in the iOS prompt, as today).
- On Home the card then shows the days to go and "You and Dana are in · Marathon" for 3 s, and leaves; the countdown is below it.
- "No thanks" can be undone for 5 s, as in §1.

## 5. New run on Home

- Two bars on top show the steps: type, effort.
- **Type:** the suggestion with its blocks, **Other type | Confirm**, and below it **Edit blocks** (or **Add blocks** when none were found): saves the type and opens the blocks. Without a suggestion: Choose type.
- **Effort:** 1–10 as ten coloured buttons in the card. A tap saves, then "7 · Hard" stands for 4 s with a link to change it or add a note. Skip stays.
- "Set all N" stays.

## Checks

- tsc, all self-checks, the iOS bundle, an independent review.
- **Phone test:** each answer; undo in time, too late, and by leaving the page; aeroplane mode for each (message, nothing lost); sign up, change distance, off, with and without a target time; a new run with and without blocks; large text; VoiceOver.
