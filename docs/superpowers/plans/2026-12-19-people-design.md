# People tab redesign — plan

Spec: `docs/superpowers/specs/2026-12-19-people-design.md`. Branch `feature/people-design`. JavaScript and SQL only. Nothing is committed until Bar OKs the split.

1. **Database.** `friend_feed(…, who)` with the type when shared; `friends_home` with `lastDay` / `lastLabel`. Same bodies in `supabase/schema.sql` and `supabase/migrations/2026-12-19-people-design.sql`. New cases in `supabase/tests/friends.sql`. Check on local Postgres: the new schema, and the old schema + migration, each with all three test files.
2. **Logic.** In `src/friends/friends.ts`: `byDay`, `dayTitle`, `sharedSummary`, `kudosByRun`, `waiting`. Cases in `friends.check.ts`. `friendFeed(after, who)` in `src/api/friends.ts`.
3. **Feed, list, bar.** `Reactions.tsx`, `FriendRunCard.tsx`, `FriendsList.tsx`, `FriendsFeed.tsx`, `people/index.tsx`, the tab icon in `(tabs)/_layout.tsx`.
4. **Pages.** `app/friends/waiting.tsx` (bell), `app/friends/index.tsx` (add only), `app/person/[id].tsx`, sharing page without Remove. Ending a friendship or coaching lives once in `src/friends/endLinks.ts`.
5. **Trainees.** Sent coach requests under the list; trainee page with the new top and visible Remove buttons.
6. **Check.** tsc, all self-checks, iOS bundle, the SQL runs, an independent review.
7. **Docs.** `FRONTEND_SPEC.md`, `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`.

**Bar, after the build:** run the migration, then `friends.sql`, `people-links.sql`, `coach.sql` in Supabase; publish with `eas update`; phone test with two accounts.
