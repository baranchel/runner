# RA-15 Auto-suggest run type — design

Date: 2026-11-29 · Branch: `feature/auto-type` · Jira: RA-15 · Approved by Bar in the brainstorm (2026-11-29).

## Goal

The Dashboard New run card suggests a run type ("● Tempo", Confirm / Change) instead of asking from scratch. Suggestions come from the Watch plan's shape, from the run vs Bar's own history, and — as answers pile up — from Bar's own past choices. No good guess → the card stays as today.

## Decisions (with Bar)

- **New runs only** (the New run card). Old Unclassified runs are not suggested; a past-runs review can be its own ticket later.
- **On the phone, pure TypeScript** (approach A). No FastAPI, no server, works offline. `POST /suggest-type` (Phase 2) can replace `suggestType()` later without touching the screen.
- **No plan name**: Bar never names his Watch workouts, so `CustomWorkout.displayName` is not read (no new build).
- **Learning = runs that already have a type.** Every Confirm / Change goes through `setType`, which already writes and syncs `typeId`. No new table, no stored "training examples", no stored suggestion.
- Few labelled runs today (only runs since signup), so rules carry the start and learning takes over per shape as answers pile up.

## How a suggestion is chosen

First step that gives an answer wins.

### Shape of a run

From `segments[].goal` (RA-40 plan steps; warm-up / cool-down have no `goal.kind` of work/recovery):

| Shape | When |
|---|---|
| `interval` | ≥ 2 work steps and ≥ 1 recovery step |
| `mixed` | ≥ 2 work steps, no recovery, work efforts not all the same |
| `steady` | exactly 1 work step, or ≥ 2 work steps all the same effort and no recovery |
| `none` | no step has `goal.kind` (no Watch plan, or a pre-RA-40 row) |

### 1. Learned from Bar's answers

Typed runs (`typeId` not null, type not deleted, not the run itself, any date) with the **same shape**, distance within **±25 %** and pace within **±20 s/km** are "similar". With **≥ 3 similar runs** and **≥ ⅔ of them sharing one type** → that type. Reason: "Like your last {n} {Type} runs".

This step is the only way Hills (on flat-ish data), custom types and renamed types get suggested beyond the rules.

### 2. Plan shape (runs with a Watch plan)

| Type | Rule | Reason |
|---|---|---|
| **Hills** | shape `interval`, every work step ≤ 2 min or ≤ 500 m (by `goal.sec` / `goal.km`, else measured), and `elevGain / km ≥ 10 m` | "Short repeats with climbing" |
| **Interval** | shape `interval` | "Repeats with recoveries" |
| **Fartlek** | shape `mixed` | "Changing efforts, no rest" |
| **Tempo** | shape `steady` and the work steps' pace ≥ **15 s/km** faster than usual (step 3's usual; no history → no Tempo). Otherwise the run goes on to step 3 (an easy "warm-up + 8 km" plan → Easy / Long), because `plan.ts` marks every single work step `steady` | "Steady block after a warm-up" (no warm-up step → "One steady block") |

Hills is checked before Interval. A `steady` run whose work effort is `easy` is not Tempo: it skips to step 3 as if it had no plan (an easy run done with a one-step Watch plan).

### 3. Bar's history (shape `none`, or `steady` that isn't Tempo)

"Usual" = median distance, median pace and median avg HR of all runs (typed or not) that started in the **56 days** before this run. Fewer than **3** such runs → this step is skipped.

| Type | Rule | Reason |
|---|---|---|
| **Race** | distance within ±2 % of 5 / 10 / 21.0975 / 42.195 km **and** pace ≥ 15 s/km faster than usual | "Race distance, faster than usual" |
| **Long** | distance ≥ 1.5 × usual | "{x}× your usual distance" (one decimal) |
| **Easy** | pace no faster than usual − 10 s/km **and** avg HR ≤ usual + 5 bpm | "Your usual pace and heart rate" |

### 4. No guess

Return `null` → today's card (NEEDS A TYPE · Choose type ▾).

### Rule → type

A rule names a default type (Race, Tempo, Hills, Easy, Long, Fartlek, Interval). It suggests the user's non-deleted type with that name (case-insensitive, trimmed). None → the rule gives no answer and the next step is tried.

### Missing data

Any value a rule needs that is missing (pace, avg HR, `elevGain`, distance 0) → that rule skips. Never guess from missing data. Unclassified answers (`typeId` null) are not examples.

### Starting values (tune on device)

3 similar runs, ⅔ agreement, ±25 % distance, ±20 s/km pace, 10 m/km climbing, 2 min / 500 m short step, 56 days, 1.5× long, ±2 % race distance, 15 s/km race, 15 s/km tempo, −10 s/km / +5 bpm easy. Kept as named constants at the top of `suggest.ts`.

## New run card

```
NEW RUN · SUGGESTED TYPE                1 of 3
Morning Run
Sat 28 Nov · 8.02 km · 41:10
● Tempo
Steady block after a warm-up
[ Confirm ]  [ Change ]                Set all 3 ›
```

- Same dark card (`bgCard`, lime border). Kicker "NEW RUN · SUGGESTED TYPE". Type line = colour dot (`oklch(0.66 0.17 <hue>)`) + type name. Reason = one line, `textSecondary`.
- **Confirm** (lime main button): `setType([id], typeId)`, then the existing RA-42 sub-type step 2.
- **Change** (outline button): `pickRunType(run.name, suggestedTypeId, …)` — the suggestion is ticked; the pick goes through `setType` + step 2 as today.
- "1 of N" badge and "Set all N ›" stay. Tapping the card still opens Run Detail.
- No suggestion → the card is exactly today's.
- Run Detail and bulk Set type are unchanged.
- Reason texts come only from the fixed table above (no generated text).

### One tap (Bar, 2026-12-08)

The sub-type step is folded into the suggested card: the blocks the run would get with the suggested type (`detect()` with that type) show under the type row, one line per block, at most 3, then "+ N more blocks" (Bar chose this over one wrapped label). **Confirm** saves the type and those blocks in one tap. **Edit blocks** saves the type and opens the sub-type sheet. **Change** and runs without detected blocks keep the old flow. Mockups were shown in the session (one-tap card, many blocks A/B).

## Code

- `src/autotype/suggest.ts` — pure, no React / DB / Supabase. Exports `suggestType(run: Run, runs: readonly Run[], types: readonly RunType[]): { typeId: string; reason: string } | null` and `shape(run)`.
- `src/autotype/suggest.check.ts` — `node src/autotype/suggest.check.ts`. Cases: each rule (Hills, Interval, Fartlek, Tempo, Race, Long, Easy), Hills vs flat intervals, learned beats rules, < 3 similar or < ⅔ agreement → falls through, renamed default type → no rule answer, deleted type ignored, missing HR / elevation / history → skip, null when nothing fits.
- `app/(tabs)/dashboard.tsx` `NewRunCard` — `useMemo` of `suggestType` for the shown run; suggested state as above.
- No SQLite / Supabase / native change. No migration, no new dev build.

## Docs

`architecture.md` (Auto run type section), `CLAUDE.md` stack line, `FRONTEND_SPEC.md` (New run card suggested state), `docs/HANDOFF.md`. Jira RA-15 rewrite: draft for Bar first.

## Device test (Bar)

1. A new Watch plan run (intervals / tempo / hills) → card shows the expected type and reason.
2. A new run without a plan → Easy / Long / Race or no guess.
3. Confirm → type saved, sub-type step 2 appears.
4. Change → picker with the suggestion ticked; another pick is saved.
5. After 3 answers of one type for similar runs, the reason becomes "Like your last … runs".

## Out of scope

Old-runs backfill / review screen, plan names (`displayName`), FastAPI classifier, suggestions on Run Detail or in bulk Set type.
