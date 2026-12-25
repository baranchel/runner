# Recap Video, Vibrations and Build 1.6.0 Implementation Plan

Spec: `docs/superpowers/specs/2026-12-25-recap-video-design.md`. Branch `feature/video-recap`. One new package (`expo-haptics`), new Swift, no migration; `version` in `app.json` is already 1.6.0.
The code in the repo is the truth; this file says what goes where and why.

**Idea:** the film is one more function of time, `at(t)`, made of the cards' own `at(t)`. The page draws it, and the same frames go to Swift, a few at a time.

- [x] **Task 1: facts and cards.** `recap.ts` (`each`, `when`), `cards.ts` (nine cards in Bar's order, new motion), `recapGrounds` in `tokens.ts` with contrast checks.
- [x] **Task 2: the film.** `film.ts` + `film.check.ts`: opening, sweeps, bars, `joined()` (neighbours become one line), `shots()` (a resting card = one picture shown many times).
- [x] **Task 3: Swift.** `RunShare.swift`: `Recorder` moved out of `video()` and shared, `filmStart` / `filmAdd` / `filmEnd`, `parts`, `fill`, `over`, text `opacity` and `scale`.
- [x] **Task 4: page.** `Story` in `RecapCard.tsx` (tap, hold, `film.jump()`), `Making.tsx` moved out of Share run, `makeFilm()` in `share.ts`, `useShare()` in `ShareActions.tsx`, the full-screen story with its menu in `app/recap/[year].tsx`, the single cards in `app/recap/[year]/cards.tsx`, both fed by `src/recap/useRecap.ts`.
- [x] **Task 5: vibrations.** `src/utils/haptics.ts`, three places.
- [x] **Task 6: checks.** Spec §5, two independent reviews (Swift, app), fixes.
- [x] **Task 7: docs and commits.** Show Bar the commits; commit after his OK. No AI attribution.
- [ ] **Task 8 (Bar):** the build (spec §6) after the merge, then the phone test (spec §7).
