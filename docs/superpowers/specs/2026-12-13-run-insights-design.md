# RA-36 Run Insights — design

Branch: `feature/run-insights` · Agreed with Bar 2026-12-13.

## Goal

The run screen's lime "Fastest km" line becomes 1–3 facts about the run: pacing split, HR drift, comparisons with earlier runs, interval rep consistency, weather. Facts only, never a verdict (no good / bad, no advice).

## Approach

A new pure module `src/runinsights/`, following the RA-45 pattern (rules → rank → phrases), separate from the Insights feed (its `Finding` carries weekly series / sparklines that a single run has no use for).

- `rules.ts` — `run + runs → RunFinding[]`
- `phrases.ts` — the run phrase table; the only place insight text comes from
- `index.ts` — ranking (`pickShown`) + `runInsights(run, runs, types): Shown[]` (rules → rank → words); `types` = run type id → name, for "(a Long run)"
- `runinsights.check.ts` — the one self-check

Reuses: `median` from `src/facts/facts.ts`, `BANNED` from `src/insights/phrases.ts`, `kindOf` from `src/utils/segFilter.ts`, `shownPace` from `src/utils/step.ts`, `fmtPace` / `fmtDate` from `src/utils/format.ts`. Nothing is stored and nothing is fetched.

```ts
type RunKey = 'split' | 'drift' | 'longest' | 'quickest' | 'reps' | 'weather' | 'fastestKm'
interface RunFinding {
  key: RunKey
  direction: 'up' | 'down' | 'steady'               // phrase variant group (a record fills {since} with "yet")
  score: number                                     // ≥ 1 = notable
  values: Record<string, string>                    // formatted phrase slots
  link: { to: 'splits' | 'segments' | 'hrChart' } | { to: 'run'; id: string }
}
interface Shown { key: RunKey; text: string; link: RunFinding['link'] }
```

## Facts

"Earlier runs" = runs whose start (`startedAt`, else `date`) is before this run's start: an old run shows what was true then. An **interval run** = ≥ 3 segments with `kindOf(s) === 'work'` (not "Open") and at least one recovery segment: plan-less steps all at one pace are all typed work and aren't intervals. A **tie is no record**: an earlier run with an equal distance / pace / temperature counts as the "since" run (HealthKit temperatures are whole degrees, so ties are common).

| Key | From | Fires when | Score |
|---|---|---|---|
| `split` | Pace of the 2nd half vs the 1st half by distance, from `splits` (a partial last split weighted by its own distance) | distance ≥ 3 km, has splits, not an interval run | \|Δ\| ÷ 10 s/km. Δ < 0 → `down` (negative split), Δ > 0 → `up` (fade), \|Δ\| < 10 → `steady` ("even pacing") |
| `drift` | Mean HR (midpoint of [min, max]) of the last third vs the first third of `hrCurve`, skipping the first 10 % as warm-up; only if those two thirds' paces (from splits, by distance share) are within 5 % | ≥ 20 min, has `hrCurve`, not an interval run | drift % ÷ 5 %. ≥ 0 → `up`, < 0 → `down`, below 1 → `steady` ("HR held steady") |
| `longest` | Distance vs every earlier run (needs ≥ 3) | no earlier run is longer, or the last longer one is ≥ 30 days back | no longer run ever → 2 ("yet"); else days since that run ÷ 90, max 2 |
| `quickest` | Pace vs earlier runs within ±15 % of this distance (needs ≥ 3 of them) | none of them is quicker, or the last quicker one is ≥ 30 days back | same as `longest` |
| `reps` | `shownPace` of the work steps: the range (fastest–slowest) and the first rep vs the last | interval run | fixed 1.5 |
| `weather` | `weather.tempC` vs earlier runs that have weather (needs ≥ 10) | warmest or coldest compared with them, or the last warmer / colder one is ≥ 30 days back | same as `longest` |
| `fastestKm` | Fastest full km (today's `fastestKm()`, moved here) | has a full-km split | fixed 0.5 |

`longest` / `quickest` / `weather` name the other run's type when it differs from this run's, as "(a Long run)". An unclassified other run gets no type mention. Their link is the other run being compared (the last longer / quicker / warmer / colder one); a record (no such run) links to `splits`.

## Ranking

Sort by score (ties: the table order). Show the findings with score ≥ 1, at most 3. If none reaches 1, show the single best one (may be a `steady` one, `fastestKm` last of all). No finding → no card (as today without splits).

## Wording

`phrases.ts`: per key, per direction, 2–3 variants with `{slot}` placeholders. The variant is chosen by a hash of `run.id + key`, so a run always reads the same. Headline only — no "meaning" line. km hardcoded like the other screens (RA-6 adds units). Examples:

- split: "Negative split: second half {delta} quicker than the first" · "Second half {delta} slower than the first" · "Even pacing: halves within {delta}"
- drift: "Heart rate rose {pct} from the first third to the last, at a similar pace" · "Heart rate fell {pct} from the first third to the last" · "Heart rate held within {pct} at a steady pace"
- longest: "Your longest run since {day}{type}" · "Your longest run yet"
- quickest: "Quickest run around this distance since {day}{type}"
- reps: "{n} reps between {fast} and {slow}" · "Last rep {delta} quicker than the first"
- weather: "Warmest run since {day}: {temp}, {hum} humidity" · "Coldest run since {day}: {temp}"
- fastestKm: "Fastest km: km {km} · {pace}"

## Screen (`app/run/[id].tsx`)

- `useMemo(() => runInsights(run, runs, typeMap), [run, runs, typeMap])` with runs from `useRunStore`.
- First fact → the lime card (the one lime fill on the screen); the others → plain card rows below (card `#271f39`, lavender text, `›`).
- Tap: `splits` → `/run/[id]/splits`; `segments` → `/run/[id]/segments`; `hrChart` → scroll the ScrollView to the HR chart (onLayout y of the charts section); `run` → `/run/<other id>`.
- `fastestKm()` is removed from the screen.

## Edge cases

- No splits: `split` and `fastestKm` are skipped.
- Edited runs: rules read the fields with edits applied (as every screen does).
- Same-day runs: an earlier start the same day counts as earlier.
- Interval runs: `split` / `drift` are skipped (halves and thirds mean nothing across reps).

## Testing

`node src/runinsights/runinsights.check.ts`, built from small hand-made runs:
- each rule just below vs at its threshold
- ranking: top 3 with score ≥ 1, best-one fallback, `fastestKm` last
- history ignores later runs; the other type is named only when it differs
- every phrase variant: all slots filled (no `{` left), no `BANNED` word

Then on the iPhone: a steady run, an interval plan run, a long run.

## Docs

`architecture.md` → new "Run insights" section; `CLAUDE.md` → one stack line; `docs/HANDOFF.md` updated.
