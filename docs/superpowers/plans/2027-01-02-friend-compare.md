# Compare with a friend (RA-53): plan

Spec: `docs/superpowers/specs/2027-01-02-friend-compare-design.md`. Built inline on `feature/friend-compare`. JS only.

**Approach:** the comparison reads two *sides* (a run + how to get its zones + whose it is). Own runs come from the run store; the other person's run is loaded into the screen's memory only. One sheet is used for every choice.

- [ ] **1. Logic** — `src/utils/compare.ts`, `compare.check.ts`, `src/utils/zones.ts`. `CompareSide`, `metricsFor()`, `betterValue()`, `paceTakeaway()`, `hiddenShares()` / `hiddenText()`, `nearest()`; `topZone()` from sent zone seconds. Check first, then the code: `node src/utils/compare.check.ts`.
- [ ] **2. Loading** — `src/compare/theirs.ts`: `loadTheirs()` and `useTheirs()` (loading / ready / gone / failed, late answers dropped). `useRunsOf()` moves from `app/person/[id].tsx` to `src/friends/useRunsOf.ts`.
- [ ] **3. Choosing** — `RunPickerList` reads `useRunSource()`, gets `near` and `filter`. `src/components/PickSheet.tsx`: sheet with the switch My runs / People, people, their runs; `PickMine` for someone else's run.
- [ ] **4. Screens** — `CompareView` shows two sides; `app/compare/result.tsx` holds which runs; Compare on `app/friend-run/[owner]/[id].tsx` and a trainee's run (`app/run/[id].tsx`, `readOnly`); People in the sheet of my own run.
- [ ] **5. Checks** — tsc, every `*.check.ts`, iOS bundle, independent review.
- [ ] **6. Docs** — `FRONTEND_SPEC.md`, `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`.

Pitfall: a trainee's run screen sits inside `RunSourceProvider`, so my own list needs `<RunSourceProvider value={null}>` around it, or it would show the trainee's runs.
