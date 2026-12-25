# Year Recap Implementation Plan

Spec: `docs/superpowers/specs/2026-12-25-year-recap-design.md`. Branch `feature/year-recap`. JS only: no package, no migration, `version` in `app.json` stays 1.5.0.
Built in one session, task by task, then one independent review. The code in the repo is the truth; this file says what goes where and why.

**Idea:** a card is a function of time, `at(t)`, that returns the same kind of `Scene` the share page uses. The screen draws `at(t)` while it plays; the picture is `at(Infinity)`. Screen and picture can't differ.

- [ ] **Task 1: the year's facts.** `src/recap/recap.ts` + `recap.check.ts`: `yearFacts()`, `recapYears()`, `homeYear()`. Test first the ties, dates, few typed runs and first bests.
- [ ] **Task 2: the cards.** `src/recap/cards.ts`: `cardsOf()`. Looks in `tokens.ts` (`recapLooks`), contrast in `tokens.check.ts`. `fitted()` in `scene.ts` is exported with a size. Day dots are very short lines with round ends: the native `dot()` paints white under every dot, which would leave a light edge on red.
- [ ] **Task 3: shared parts out of `app/run/[id]/share.tsx`.** `CardDeck.tsx` (the swipe deck, by index) and `ShareActions.tsx` (Copy, Save, More). Share run keeps its behaviour.
- [ ] **Task 4: drawing.** `RecapCard.tsx`: lines as SVG paths (neighbours with the same colour and width become one path), texts as RN `Text`, confetti from `Pop.tsx`.
- [ ] **Task 5: page and ways in.** `app/recap/[year].tsx`, route in `app/_layout.tsx`, card on Home, "Your years" in `ProgressView`.
- [ ] **Task 6: checks.** `npx tsc --noEmit`, every `*.check.ts`, the iOS bundle, one independent review, fixes.
- [ ] **Task 7: docs and commits.** `architecture.md`, `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`. Show Bar the commits; commit after his OK. No AI attribution.
- [ ] **Task 8 (Bar):** `eas update --branch preview --environment preview --message "Year recap"`, then the phone test in spec §7.
