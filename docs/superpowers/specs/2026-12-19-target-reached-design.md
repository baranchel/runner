# Reached targets move to Reached (RA-58)

Changes the Targets list (Targets page and Progress side of the Runs tab, both `TargetsList`). Replaces the "Once reached" column and the *Reached* list of `2026-12-15-personal-targets-design.md`. JS only, no migration, nothing new is stored.

## Decisions (Bar, 2026-12-19)

- A reached repeating target waits inside Reached, on its newest entry, with a ⋯ button. No section of its own.

## Behaviour

| Target | Once reached | Afterwards |
|---|---|---|
| Repeat | Leaves the active list at once, new entry in Reached | Back in the active list at 0 when its next week / month / year starts; its entries stay |
| Once | Leaves at once, finished | Can be removed, not edited |
| One run | Leaves at once, finished (the 7 days are gone) | Can be removed, not edited |

If the run that reached it is deleted or edited so that the target is no longer reached, the entry goes and the target is active again (medals are computed). "Date passed" doesn't change.

**Active list:** the same targets as Home (`isActive()`). The first one is marked "Main". If the main target is waiting, the next one is marked until it is back.

**Reached list:** one entry per time reached, of all targets, newest first.
- Medal, name with its period ("100 km in December", "5K under 25:00"), date ("on Dec 24, 2026"). The "3×" count goes.
- Tap: the run (one-run target), or the runs of that entry's period.
- A waiting target's newest entry adds "Back on Jan 1" (the day after its period ends) and a ⋯ button: **Edit**, **Stop**, Cancel. Stop asks first, as today; the entries stay.
- Edit works as today for a target that was reached: the old one is stopped and keeps its medals, a new one takes its place.
- A finished or stopped target has ✕ on its newest entry only. It asks first and removes the target with all its medals. One medal can't be removed alone.
- The latest 5 entries show, then "Show all (23)". Opening it is not remembered.

**More tab:** the count from the ticket no longer exists (the row went with the design refresh), so nothing changes there.

**Suggestions in New target (Bar, 2026-12-19):** + sets the target at once and goes back to the list. Tapping the suggestion's text still fills the form, to change it first.

**Swipe left (Bar, 2026-12-19):** like My shoes, with Edit next to Delete (Delete at the edge). A long swipe goes straight to Delete, like Apple Music. Delete always asks first.
- Active, Date passed, and a waiting target's newest entry: Edit + Delete. A finished target's newest entry: Delete. Older entries have no swipe, because one medal can't be deleted alone.
- A running target that has medals offers "Stop, keep its 3 medals", "Delete with its 3 medals", Cancel. All others: Delete, Cancel.

## Code

- `src/targets/targets.ts`: `SHOW_DAYS` goes, `onDashboard()` is now called `isActive()`. `standing()` gives `done` as soon as a Once or one-run target is reached; a waiting Repeat target stays `running` with `now` set. New pure `reachedList(standings)` → `{ s, medal, last, back }[]`, newest first (`last` = the target's newest entry, `back` = the day a waiting target is active again).
- `src/targets/words.ts`: `medalText()` takes one entry and gives its date plus "Back on …".
- `src/components/TargetsList.tsx`: active = `isActive()`, Reached from `reachedList()`, ⋯ menu, Show all.
- `app/targets/edit.tsx`: + on a suggestion calls `add()`.
- `src/components/TargetCard.tsx`: `TargetRow` loses its "✓ Reached" look, which nothing shows any more.

Suggestions for a new target stay hidden while a waiting target covers the same kind and period.

## Check

`node src/targets/targets.check.ts`: Once and one-run finished on the day they are reached; Repeat waiting, then back; a reaching run deleted → active again; two entries for two months, newest first, across several targets; `last` and `back` only on the right entry; texts.

**On Bar's phone:** a reached target is gone from the active list; entries open the right runs; ⋯ → Edit and Stop; ✕ only on finished ones; Show all; + on a suggestion.
