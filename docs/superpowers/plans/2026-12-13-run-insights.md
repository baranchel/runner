# RA-36 Run Insights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Project rule:** never run git commands. Bar commits himself; the last task lists the commits for him.

**Goal:** Replace the run screen's lime "Fastest km" line with 1–3 ranked facts about the run (pacing split, HR drift, longest / quickest / weather since…, interval reps, fastest km).

**Architecture:** New pure folder `src/runinsights/`: `rules.ts` (run + earlier runs → findings with a score and phrase slots), `phrases.ts` (the only source of text, variant seeded by run id), `index.ts` (ranking + `runInsights()`). The run screen calls `runInsights()` in a `useMemo`; nothing is stored. Spec: `docs/superpowers/specs/2026-12-13-run-insights-design.md`.

**Tech Stack:** TypeScript, Expo / React Native, expo-router. Self-checks run with plain `node` (v24 strips types; imports use `.ts` extensions).

**Note vs spec:** ranking lives in `index.ts` (about 10 lines) instead of a separate `rank.ts`. `longest` also needs ≥ 3 earlier runs, so a new user's second run isn't "your longest run yet".

---

## Files

- Create `src/runinsights/rules.ts` — types, helpers, the 7 rules, `findings()`
- Create `src/runinsights/phrases.ts` — `PHRASES`, `word()`
- Create `src/runinsights/index.ts` — `pickShown()`, `runInsights()`, `Shown`
- Create `src/runinsights/runinsights.check.ts` — the one self-check
- Modify `app/run/[id].tsx` — remove `fastestKm()`, render the facts, taps, scroll to HR chart
- Modify `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`

Reused: `kindOf` (`src/utils/segFilter.ts`), `shownPace` (`src/utils/step.ts`), `fmtDate` / `fmtPace` (`src/utils/format.ts`), `hash` + `BANNED` (`src/insights/phrases.ts`).

---

### Task 1: Helpers, pacing split, fastest km

**Files:** Create `src/runinsights/rules.ts`, `src/runinsights/runinsights.check.ts`

- [ ] **Step 1: Write the failing check**

`src/runinsights/runinsights.check.ts`:

```ts
// Run: node src/runinsights/runinsights.check.ts
import type { Run, Segment, Split } from '../types/index.ts'
import { fastestKm, kmAt, split, timeBetween } from './rules.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const run = (o: Partial<Run> = {}): Run => ({
  id: 'r1', healthkitUuid: 'r1', typeId: null, name: 'Run', date: '2026-12-01', startedAt: null,
  distanceKm: 8, timeSec: 2400, avgHr: 140, maxHr: 170, minHr: 100, elevGain: null, cadence: null, calories: null,
  source: 'apple_health', notes: null, segments: null, splits: [], weather: null,
  hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...o,
})
/** Whole-km splits from a list of s/km paces (+ optional partial last km). */
const kms = (paces: number[], last?: { km: number; sec: number }): Split[] => [
  ...paces.map((p, i) => ({ km: i + 1, timeSec: p, avgHr: null })),
  ...(last ? [{ km: paces.length + last.km, timeSec: last.sec, avgHr: null }] : []),
]
const seg = (o: Partial<Segment>): Segment => ({ type: 'rep', label: 'Step', distanceKm: 1, timeSec: 240, avgHr: null, ...o })

// ─── helpers ─────────────────────────────────────────────────────────────────
eq(timeBetween(kms([300, 320]), 0, 1), 300, 'time in km 0–1')
eq(timeBetween(kms([300, 320]), 0.5, 1.5), 310, 'half of each split')
eq(kmAt(kms([300, 320]), 460), 1.5, '300 s + half of 320 s → 1.5 km')

// ─── split ───────────────────────────────────────────────────────────────────
eq(split(run({ splits: kms([300, 300, 300, 290, 290, 290]) }))?.direction, 'down', 'second half 10 s/km quicker → negative split')
eq(split(run({ splits: kms([300, 300, 300, 290, 290, 290]) }))?.score, 1, 'score = 10 ÷ 10')
eq(split(run({ splits: kms([300, 300, 300, 291, 291, 291]) }))?.direction, 'steady', '9 s/km → even pacing')
eq(split(run({ splits: kms([300, 300, 300, 315, 315, 315]) }))?.values, { delta: '15 s/km' }, 'fade: 15 s/km slower')
eq(split(run({ splits: kms([300, 300]) })), null, 'under 3 km → none')
eq(split(run({ splits: kms([300, 300, 300, 300, 300]), segments: [seg({}), seg({}), seg({})] })), null, 'interval run → none')
// partial last km: 5.5 km, halves split at 2.75 km
eq(Math.round(split(run({ splits: kms([300, 300, 300, 300, 300], { km: 0.5, sec: 150 }) }))!.score * 10), 0, '5.5 km all 300 s/km → even')

// ─── fastestKm ───────────────────────────────────────────────────────────────
eq(fastestKm(run({ splits: kms([300, 280, 310], { km: 0.4, sec: 100 }) }))?.values, { km: '2', pace: '4:40/km' }, 'km 2 is fastest; partial ignored')
eq(fastestKm(run({ splits: [] })), null, 'no splits → none')
eq(fastestKm(run({ splits: kms([300]) }))?.score, 0.5, 'fixed low score')

console.log('runinsights.check: ok')
```

- [ ] **Step 2: Run it, expect a failure**

Run: `node src/runinsights/runinsights.check.ts`
Expected: FAIL, `Cannot find module …/src/runinsights/rules.ts`

- [ ] **Step 3: Write `src/runinsights/rules.ts`**

```ts
// RA-36 run insights: one run + earlier runs → findings (numbers + formatted phrase slots, no sentences).
// Pure — `node src/runinsights/runinsights.check.ts`. Thresholds: docs/superpowers/specs/2026-12-13-run-insights-design.md.
import type { Run, Segment, Split } from '../types/index.ts'
import { fmtDate, fmtPace } from '../utils/format.ts'
import { kindOf } from '../utils/segFilter.ts'
import { shownPace } from '../utils/step.ts'

export type RunKey = 'split' | 'drift' | 'longest' | 'quickest' | 'reps' | 'weather' | 'fastestKm'
export type Direction = 'up' | 'down' | 'steady'
export type Link = { to: 'splits' | 'segments' | 'hrChart' } | { to: 'run'; id: string }
export interface RunFinding {
  key: RunKey
  direction: Direction             // phrase variant group
  score: number                    // ≥ 1 = notable
  values: Record<string, string>   // formatted phrase slots
  link: Link
}

const sPerKm = (x: number) => `${Math.round(Math.abs(x))} s/km`

/** Watch-plan work steps (not the "Open" time after the last step). */
const workSteps = (r: Run): Segment[] =>
  (r.segments ?? []).filter(s => s.label !== 'Open' && s.distanceKm > 0 && kindOf(s) === 'work')
export const isInterval = (r: Run): boolean => workSteps(r).length >= 3

/** Seconds spent between km a and km b (each split's time spread evenly over its distance). */
export function timeBetween(splits: Split[], a: number, b: number): number {
  let prev = 0, t = 0
  for (const sp of splits) {
    const len = sp.km - prev
    if (len > 0) t += (sp.timeSec * Math.max(0, Math.min(b, sp.km) - Math.max(a, prev))) / len
    prev = sp.km
  }
  return t
}

/** Km reached after t seconds of running. */
export function kmAt(splits: Split[], t: number): number {
  let prev = 0, used = 0
  for (const sp of splits) {
    if (used + sp.timeSec >= t) return prev + (sp.km - prev) * (sp.timeSec > 0 ? (t - used) / sp.timeSec : 0)
    used += sp.timeSec
    prev = sp.km
  }
  return prev
}

// ─── rules ───────────────────────────────────────────────────────────────────

/** 2nd half vs 1st half pace, by distance. */
export function split(r: Run): RunFinding | null {
  const D = r.splits.length ? r.splits[r.splits.length - 1].km : 0
  if (D < 3 || isInterval(r)) return null
  const h = D / 2
  const delta = (timeBetween(r.splits, h, D) - timeBetween(r.splits, 0, h)) / h
  const score = Math.abs(delta) / 10
  return {
    key: 'split', direction: score < 1 ? 'steady' : delta < 0 ? 'down' : 'up', score,
    values: { delta: sPerKm(delta) }, link: { to: 'splits' },
  }
}

/** Fastest full km (was fastestKm() in app/run/[id].tsx). Last-resort fact. */
export function fastestKm(r: Run): RunFinding | null {
  let best: { km: number; pace: number } | null = null
  let prev = 0
  for (let i = 0; i < r.splits.length; i++) {
    const sp = r.splits[i], len = sp.km - prev
    prev = sp.km
    if (len < 0.99) continue // a partial last split
    const pace = sp.timeSec / len
    if (!best || pace < best.pace) best = { km: i + 1, pace }
  }
  if (!best) return null
  return {
    key: 'fastestKm', direction: 'steady', score: 0.5,
    values: { km: String(best.km), pace: fmtPace(best.pace, 'km') }, link: { to: 'splits' },
  }
}
```

(`fmtDate` and `shownPace` are used in later tasks; the imports can stay.)

- [ ] **Step 4: Run it, expect a pass**

Run: `node src/runinsights/runinsights.check.ts`
Expected: `runinsights.check: ok`

---

### Task 2: HR drift

**Files:** Modify `src/runinsights/rules.ts`, `src/runinsights/runinsights.check.ts`

- [ ] **Step 1: Add the failing checks**

In the check, change the import to `import { drift, fastestKm, kmAt, split, timeBetween } from './rules.ts'` and add before the `console.log`:

```ts
// ─── drift ───────────────────────────────────────────────────────────────────
/** 80 slices: HR a for the first 40, b for the last 40 (min = max). */
const curve = (a: number, b: number): [number, number][] => Array.from({ length: 80 }, (_, i) => (i < 40 ? [a, a] : [b, b]))
const steady8 = kms([300, 300, 300, 300, 300, 300, 300, 300])   // 8 km, 40 min
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(140, 147) }))?.direction, 'up', '140 → 147 = 5 % → up')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(140, 147) }))?.values, { pct: '5 %' }, 'pct slot')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(140, 144) }))?.direction, 'steady', '≈ 2.9 % → held steady')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(150, 140) }))?.direction, 'down', 'HR fell 6.7 %')
eq(drift(run({ splits: steady8, timeSec: 1100, hrCurve: curve(140, 150) })), null, 'under 20 min → none')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: null })), null, 'no HR → none')
eq(drift(run({ splits: kms([300, 300, 300, 300, 300, 270, 270, 270]), timeSec: 2310, hrCurve: curve(140, 150) })), null,
  'last third 10 % quicker → paces differ → none')
```

- [ ] **Step 2: Run it, expect a failure**

Run: `node src/runinsights/runinsights.check.ts`
Expected: FAIL, `does not provide an export named 'drift'`

- [ ] **Step 3: Add `drift` to `rules.ts`** (after `split`)

```ts
/** Mean HR (slice midpoints) of slices [from, to). */
const meanHr = (c: [number, number][], from: number, to: number) =>
  c.slice(from, to).reduce((a, [lo, hi]) => a + (lo + hi) / 2, 0) / (to - from)

/** HR of the last third vs the first third (first 10 % skipped as warm-up), only when their paces are within 5 %. */
export function drift(r: Run): RunFinding | null {
  const c = r.hrCurve
  if (!c || c.length < 10 || r.timeSec < 1200 || !r.splits.length || isInterval(r)) return null
  const T = r.splits.reduce((a, s) => a + s.timeSec, 0)
  const paceIn = (f0: number, f1: number) => ((f1 - f0) * T) / (kmAt(r.splits, f1 * T) - kmAt(r.splits, f0 * T))
  const p1 = paceIn(0.1, 0.4), p3 = paceIn(0.7, 1)
  if (!isFinite(p1) || !isFinite(p3) || Math.abs(p3 - p1) / p1 > 0.05) return null
  const at = (f: number) => Math.round(f * c.length)
  const h1 = meanHr(c, at(0.1), at(0.4)), h3 = meanHr(c, at(0.7), c.length)
  const pct = ((h3 - h1) / h1) * 100, score = Math.abs(pct) / 5
  return {
    key: 'drift', direction: score < 1 ? 'steady' : pct > 0 ? 'up' : 'down', score,
    values: { pct: `${Math.round(Math.abs(pct))} %` }, link: { to: 'hrChart' },
  }
}
```

- [ ] **Step 4: Run it, expect a pass**

Run: `node src/runinsights/runinsights.check.ts`
Expected: `runinsights.check: ok`

---

### Task 3: Longest / quickest / weather since…

**Files:** Modify `src/runinsights/rules.ts`, `src/runinsights/runinsights.check.ts`

- [ ] **Step 1: Add the failing checks**

Change the import to `import { drift, earlier, fastestKm, kmAt, longest, quickest, split, timeBetween, weather } from './rules.ts'` and add before the `console.log`:

```ts
// ─── history ─────────────────────────────────────────────────────────────────
const T = { e: { name: 'Easy' }, l: { name: 'Long' }, i: { name: 'Interval run' } }
const old = (id: string, date: string, o: Partial<Run> = {}) => run({ id, date, ...o })
const me = run({ id: 'me', date: '2026-12-01', distanceKm: 12, timeSec: 3600, typeId: 'e' })

// earlier = started before this run; later runs never count
eq(earlier(me, [me, old('a', '2026-11-01'), old('b', '2026-12-05')]).map(r => r.id), ['a'], 'only earlier runs')
eq(earlier(run({ id: 'x', date: '2026-12-01', startedAt: '2026-12-01T18:00:00Z' }),
  [run({ id: 'y', date: '2026-12-01', startedAt: '2026-12-01T07:00:00Z' })]).map(r => r.id), ['y'], 'same day, earlier start counts')

const three = [old('a', '2026-11-20', { distanceKm: 5 }), old('b', '2026-11-25', { distanceKm: 6 }), old('c', '2026-11-28', { distanceKm: 7 })]
eq(longest(me, three, T)?.values, { since: 'yet' }, 'nothing longer → yet')
eq(longest(me, three, T)?.score, 2, 'record = 2')
eq(longest(me, three.slice(0, 2), T), null, 'under 3 earlier runs → none')
eq(longest(me, [...three, old('z', '2026-11-10', { distanceKm: 15 })], T), null, 'longer run 21 days ago → none')
const lng = longest(me, [...three, old('z', '2026-08-03', { distanceKm: 15, typeId: 'l' })], T)!
eq(lng.values, { since: 'since Aug 3 (a Long run)' }, 'other type named')
eq(lng.link, { to: 'run', id: 'z' }, 'links the longer run')
eq(Math.round(lng.score * 100), 133, '120 days ÷ 90')
eq(longest(me, [...three, old('z', '2025-08-03', { distanceKm: 15, typeId: 'e' })], T)?.values,
  { since: 'since Aug 3, 2025' }, 'same type not named; other year shown; score capped')
eq(longest(me, [...three, old('z', '2026-08-03', { distanceKm: 15, typeId: 'i' })], T)?.values.since,
  'since Aug 3 (an Interval run)', 'an + trailing "run" not doubled')

// quickest: only runs within ±15 % of 12 km (10.2–13.8), needs 3
const sim = (id: string, date: string, km: number, sec: number) => old(id, date, { distanceKm: km, timeSec: sec })
const similar = [sim('a', '2026-11-01', 11, 3500), sim('b', '2026-11-08', 12, 3800), sim('c', '2026-11-15', 13, 4100)]
eq(quickest(me, similar, T)?.values, { since: 'yet' }, '300 s/km beats all similar runs')
eq(quickest(me, [...similar, sim('q', '2026-11-20', 5, 1000)], T)?.values, { since: 'yet' }, 'a quicker 5K is not similar')
eq(quickest(me, similar.slice(0, 2), T), null, 'under 3 similar → none')
eq(quickest(me, [...similar, sim('q', '2026-06-01', 12.5, 3600)], T)?.link, { to: 'run', id: 'q' }, 'quicker in June → since June')

// weather: needs ≥ 10 earlier runs with weather
const w = (t: number) => ({ tempC: t, humidity: 60 })
const ten = Array.from({ length: 10 }, (_, i) => old(`w${i}`, `2026-11-${String(10 + i).padStart(2, '0')}`, { weather: w(15) }))
eq(weather(run({ id: 'me', date: '2026-12-01', weather: { tempC: 29, humidity: 70 } }), ten, T)?.values,
  { since: 'yet', temp: '29 °C', hum: '70 %' }, 'warmest yet')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: w(2) }), ten, T)?.direction, 'down', 'coldest')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: w(15) }), ten.slice(0, 9), T), null, 'under 10 → none')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: w(20) }), [...ten, old('h', '2026-11-25', { weather: w(25) })], T),
  null, 'neither warmest nor coldest → none')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: null }), ten, T), null, 'no weather → none')
```

- [ ] **Step 2: Run it, expect a failure**

Run: `node src/runinsights/runinsights.check.ts`
Expected: FAIL, `does not provide an export named 'earlier'`

- [ ] **Step 3: Add the history rules to `rules.ts`**

Add to the type exports at the top:

```ts
export type TypeNames = Record<string, { name: string }>   // useTypeMap() fits this shape
```

Add after `drift`:

```ts
const startOf = (r: Run) => r.startedAt ?? r.date
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
const pace = (r: Run) => r.timeSec / r.distanceKm

/** Runs that started before r (an old run shows what was true then). */
export const earlier = (r: Run, runs: Run[]): Run[] => runs.filter(o => o.id !== r.id && startOf(o) < startOf(r))

/** "(a Long run)" when the other run's type differs from r's; "" otherwise. */
function typeNote(r: Run, o: Run, types: TypeNames): string {
  const name = o.typeId && o.typeId !== r.typeId ? types[o.typeId]?.name.replace(/\s+run$/i, '') : undefined
  return name ? ` (${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name} run)` : ''
}

/** The latest earlier run that beats r: none → "yet" (score 2); < 30 days ago → null; else "since <day>" (days ÷ 90, max 2). */
function since(r: Run, pool: Run[], beats: (o: Run) => boolean, types: TypeNames):
  { score: number; since: string; link: Link } | null {
  const better = pool.filter(beats).sort((a, b) => startOf(b).localeCompare(startOf(a)))[0]
  if (!better) return { score: 2, since: 'yet', link: { to: 'splits' } }
  const d = days(better.date, r.date)
  if (d < 30) return null
  const year = better.date.slice(0, 4) === r.date.slice(0, 4) ? '' : `, ${better.date.slice(0, 4)}`
  return { score: Math.min(2, d / 90), since: `since ${fmtDate(better.date)}${year}${typeNote(r, better, types)}`, link: { to: 'run', id: better.id } }
}

/** Distance vs every earlier run (needs ≥ 3). `prior` = earlier(r, runs). */
export function longest(r: Run, prior: Run[], types: TypeNames): RunFinding | null {
  if (prior.length < 3) return null
  const s = since(r, prior, o => o.distanceKm > r.distanceKm, types)
  return s && { key: 'longest', direction: 'up', score: s.score, values: { since: s.since }, link: s.link }
}

/** Pace vs earlier runs within ±15 % of this distance (needs ≥ 3 of them). */
export function quickest(r: Run, prior: Run[], types: TypeNames): RunFinding | null {
  if (r.distanceKm <= 0) return null
  const similar = prior.filter(o => o.distanceKm > 0 && Math.abs(o.distanceKm - r.distanceKm) <= 0.15 * r.distanceKm)
  if (similar.length < 3) return null
  const s = since(r, similar, o => pace(o) < pace(r), types)
  return s && { key: 'quickest', direction: 'up', score: s.score, values: { since: s.since }, link: s.link }
}

/** Warmest (up) or coldest (down) vs earlier runs with weather (needs ≥ 10). */
export function weather(r: Run, prior: Run[], types: TypeNames): RunFinding | null {
  const t = r.weather?.tempC
  if (t == null) return null
  const pool = prior.filter(o => o.weather)
  if (pool.length < 10) return null
  const warm = since(r, pool, o => o.weather!.tempC > t, types)
  const cold = since(r, pool, o => o.weather!.tempC < t, types)
  const [s, direction] = warm && (!cold || warm.score >= cold.score) ? [warm, 'up' as const] : cold ? [cold, 'down' as const] : [null, 'up' as const]
  if (!s) return null
  return {
    key: 'weather', direction, score: s.score, link: s.link,
    values: { since: s.since, temp: `${Math.round(t)} °C`, hum: `${Math.round(r.weather!.humidity)} %` },
  }
}
```

- [ ] **Step 4: Run it, expect a pass**

Run: `node src/runinsights/runinsights.check.ts`
Expected: `runinsights.check: ok`

---

### Task 4: Interval reps + `findings()`

**Files:** Modify `src/runinsights/rules.ts`, `src/runinsights/runinsights.check.ts`

- [ ] **Step 1: Add the failing checks**

Change the import to `import { drift, earlier, fastestKm, findings, kmAt, longest, quickest, reps, split, timeBetween, weather } from './rules.ts'` and add before the `console.log`:

```ts
// ─── reps ────────────────────────────────────────────────────────────────────
const rest = seg({ type: 'rest', distanceKm: 0.2, timeSec: 90 })
const rep = (sec: number) => seg({ distanceKm: 1, timeSec: sec })
eq(reps(run({ segments: [rep(250), rest, rep(255), rest, rep(252)] }))?.values,
  { n: '3', fast: '4:10/km', slow: '4:15/km', delta: '2 s/km' }, '3 reps, range + first→last')
eq(reps(run({ segments: [rep(250), rest, rep(255), rest, rep(252)] }))?.direction, 'steady', 'last within 5 s/km of first')
eq(reps(run({ segments: [rep(250), rest, rep(248), rest, rep(244)] }))?.direction, 'down', 'last 6 s/km quicker')
eq(reps(run({ segments: [rep(250), rest, rep(250)] })), null, '2 reps → none')
eq(reps(run({ segments: [rep(250), rest, rep(250), rest, seg({ label: 'Open', distanceKm: 1, timeSec: 400 })] })), null, '"Open" is not a rep')
eq(reps(run({ segments: [rep(250), rep(250), rep(250)] }))?.score, 1.5, 'fixed score')

// ─── findings ────────────────────────────────────────────────────────────────
eq(findings(run({ splits: kms([300, 300, 300, 290, 290, 290]) }), [], {}).map(f => f.key), ['split', 'fastestKm'],
  'plain 6 km run with no history: split + fastest km')
```

- [ ] **Step 2: Run it, expect a failure**

Run: `node src/runinsights/runinsights.check.ts`
Expected: FAIL, `does not provide an export named 'findings'`

- [ ] **Step 3: Add `reps` and `findings` to `rules.ts`**

After `weather`:

```ts
/** Work-step paces (as shown, via shownPace): range, and the last rep vs the first. */
export function reps(r: Run): RunFinding | null {
  const w = workSteps(r)
  if (w.length < 3) return null
  const p = w.map(shownPace), d = p[p.length - 1] - p[0]
  return {
    key: 'reps', direction: Math.abs(d) < 5 ? 'steady' : d < 0 ? 'down' : 'up', score: 1.5, link: { to: 'segments' },
    values: { n: String(w.length), fast: fmtPace(Math.min(...p), 'km'), slow: fmtPace(Math.max(...p), 'km'), delta: sPerKm(d) },
  }
}

/** Every rule that fires for r. `runs` = all runs (r may be among them); `types` = run type id → name. */
export function findings(r: Run, runs: Run[], types: TypeNames): RunFinding[] {
  const prior = earlier(r, runs)
  return [split(r), drift(r), longest(r, prior, types), quickest(r, prior, types), reps(r), weather(r, prior, types), fastestKm(r)]
    .filter((f): f is RunFinding => f != null)
}
```

- [ ] **Step 4: Run it, expect a pass**

Run: `node src/runinsights/runinsights.check.ts`
Expected: `runinsights.check: ok`

---

### Task 5: Phrases + ranking + `runInsights()`

**Files:** Create `src/runinsights/phrases.ts`, `src/runinsights/index.ts`; modify the check

- [ ] **Step 1: Add the failing checks**

Add these imports at the top of the check:

```ts
import { BANNED } from '../insights/phrases.ts'
import { pickShown, runInsights } from './index.ts'
import { PHRASES, word } from './phrases.ts'
import type { RunFinding } from './rules.ts'
```

And before the `console.log`:

```ts
// ─── ranking ─────────────────────────────────────────────────────────────────
const f = (key: RunFinding['key'], score: number): RunFinding => ({ key, direction: 'steady', score, values: {}, link: { to: 'splits' } })
eq(pickShown([f('fastestKm', 0.5), f('split', 1.2), f('reps', 1.5), f('drift', 1), f('weather', 1.9)]).map(x => x.key),
  ['weather', 'reps', 'split'], 'score ≥ 1, best first, max 3')
eq(pickShown([f('quickest', 1), f('longest', 1)]).map(x => x.key), ['longest', 'quickest'], 'tie → table order')
eq(pickShown([f('fastestKm', 0.5), f('split', 0.3)]).map(x => x.key), ['split'], 'none notable → best non-fastestKm')
eq(pickShown([f('fastestKm', 0.5)]).map(x => x.key), ['fastestKm'], 'fastest km as last resort')
eq(pickShown([]), [], 'nothing → no card')

// ─── phrases ─────────────────────────────────────────────────────────────────
const SLOTS: Record<string, string> = { delta: '6 s/km', pct: '4 %', since: 'since Aug 3 (a Long run)', n: '6', fast: '4:10/km',
  slow: '4:18/km', temp: '29 °C', hum: '70 %', km: '4', pace: '4:32/km' }
const banned = new RegExp(`\\b(${BANNED.join('|')})\\b`, 'i')
for (const [key, byDir] of Object.entries(PHRASES))
  for (const [dir, ts] of Object.entries(byDir))
    for (const t of ts!) {
      const text = t.replace(/\{(\w+)\}/g, (m, k: string) => SLOTS[k] ?? m)
      if (text.includes('{')) throw new Error(`${key}.${dir}: unfilled slot in "${t}"`)
      if (banned.test(text)) throw new Error(`${key}.${dir}: banned word in "${t}"`)
    }
eq(word(fastestKm(run({ splits: kms([300, 280]) }))!, 'r1'), 'Fastest km: km 2 · 4:40/km', 'fastest km text')
eq(word(f('split', 2), 'r1') === word(f('split', 2), 'r1'), true, 'same run → same text')

// ─── runInsights ─────────────────────────────────────────────────────────────
const out = runInsights(run({ splits: kms([300, 300, 300, 285, 285, 285]) }), [], {})
eq(out.map(x => x.key), ['split'], 'negative split shows alone (fastest km stays hidden)')
eq(out[0].text.includes('15 s/km'), true, 'text carries the number')
```

The rule checks above must cover every key/direction that `PHRASES` uses: `split` up/down/steady, `drift` up/down/steady, `longest` up, `quickest` up, `reps` up/down/steady, `weather` up/down, `fastestKm` steady.

- [ ] **Step 2: Run it, expect a failure**

Run: `node src/runinsights/runinsights.check.ts`
Expected: FAIL, `Cannot find module …/src/runinsights/index.ts`

- [ ] **Step 3: Write `src/runinsights/phrases.ts`**

```ts
// RA-36 run insight wording: findings → one headline each, from this fixed table only. Facts, never a verdict.
// The variant is seeded by run id + key, so a run always reads the same. Pure — runinsights.check.ts checks every
// template against BANNED and for unfilled slots.
import { hash } from '../insights/phrases.ts'
import type { Direction, RunFinding, RunKey } from './rules.ts'

export const PHRASES: Record<RunKey, Partial<Record<Direction, string[]>>> = {
  split: {
    down: ['Negative split: second half {delta} quicker than the first', 'Second half {delta} quicker than the first'],
    up: ['Second half {delta} slower than the first', 'The second half came in {delta} slower than the first'],
    steady: ['Even pacing: halves within {delta}', 'First and second half within {delta} of each other'],
  },
  drift: {
    up: ['Heart rate rose {pct} from the first third to the last, at a similar pace', 'At a similar pace, heart rate climbed {pct} by the last third'],
    down: ['Heart rate fell {pct} from the first third to the last', 'At a similar pace, heart rate dropped {pct} by the last third'],
    steady: ['Heart rate held within {pct} at a steady pace', 'Steady pace, heart rate within {pct} from start to finish'],
  },
  longest: { up: ['Your longest run {since}', 'Longest run {since}'] },
  quickest: { up: ['Quickest run around this distance {since}', 'Your quickest pace at this distance {since}'] },
  reps: {
    steady: ['{n} reps between {fast} and {slow}', 'All {n} reps between {fast} and {slow}'],
    down: ['Last rep {delta} quicker than the first', '{n} reps, the last {delta} quicker than the first'],
    up: ['Last rep {delta} slower than the first', '{n} reps, the last {delta} slower than the first'],
  },
  weather: {
    up: ['Warmest run {since}: {temp}, {hum} humidity', 'Warmest run {since}, at {temp}'],
    down: ['Coldest run {since}: {temp}', 'Coldest run {since}, at {temp}'],
  },
  fastestKm: { steady: ['Fastest km: km {km} · {pace}'] },
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m)

/** The headline for one finding of run `runId`. */
export function word(f: RunFinding, runId: string): string {
  const ts = PHRASES[f.key][f.direction] ?? []
  return ts.length ? fill(ts[hash(runId + f.key) % ts.length], f.values) : ''
}
```

- [ ] **Step 4: Write `src/runinsights/index.ts`**

```ts
// RA-36 run insights: rank the findings and word them. The run screen calls runInsights(). Pure.
import type { Run } from '../types/index.ts'
import { word } from './phrases.ts'
import { findings, type Link, type RunFinding, type RunKey, type TypeNames } from './rules.ts'

export interface Shown { key: RunKey; text: string; link: Link }

const ORDER: RunKey[] = ['split', 'drift', 'longest', 'quickest', 'reps', 'weather', 'fastestKm']   // tie-break

/** Up to 3 notable findings (score ≥ 1), best first; none → the single best (fastest km only as last resort). */
export function pickShown(fs: RunFinding[]): RunFinding[] {
  const sorted = [...fs].sort((a, b) => b.score - a.score || ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
  const notable = sorted.filter(f => f.score >= 1).slice(0, 3)
  if (notable.length) return notable
  const best = sorted.find(f => f.key !== 'fastestKm') ?? sorted[0]
  return best ? [best] : []
}

/** The facts for one run: the first goes in the lime card. */
export const runInsights = (run: Run, runs: Run[], types: TypeNames): Shown[] =>
  pickShown(findings(run, runs, types)).map(f => ({ key: f.key, text: word(f, run.id), link: f.link }))
```

- [ ] **Step 5: Run it, expect a pass**

Run: `node src/runinsights/runinsights.check.ts`
Expected: `runinsights.check: ok`

- [ ] **Step 6: Run the neighbouring self-checks (shared helpers untouched, but confirm)**

Run: `node src/insights/phrases.check.ts; node src/utils/segFilter.check.ts; node src/utils/step.check.ts`
Expected: each prints its ok line

---

### Task 6: Run screen

**Files:** Modify `app/run/[id].tsx`

- [ ] **Step 1: Imports**

Line 1: `import { useMemo, useRef, useState, type ComponentProps } from 'react'`
Add after the `shownPace` import (line 22): `import { runInsights } from '../../src/runinsights/index'`
In the `../../src/types` import (line 12), drop `Split` if nothing else uses it (search the file for `Split` first).

- [ ] **Step 2: Delete `fastestKm()`**

Remove the `// fastest full km — placeholder for RA-36` comment and the whole `fastestKm` function (around lines 153–165).

- [ ] **Step 3: Let `ChartsSection` report the HR chart's position**

Change its signature to:

```tsx
function ChartsSection({ run, typeColor, unit, onHrY }: { run: Run; typeColor: string; unit: 'km' | 'mi'; onHrY: (y: number) => void }) {
```

and on the HR block's `TouchableOpacity` (the one under `{run.hrCurve && (`), add:

```tsx
onLayout={e => onHrY(e.nativeEvent.layout.y)}
```

(The fragment's children sit directly in the ScrollView content, so this `y` is a scroll offset.)

- [ ] **Step 4: Compute the facts (before the `if (!run)` early return — hooks must not be skipped)**

After `const typeMap = useTypeMap()`:

```tsx
  const runs = useRunStore(s => s.runs)
  const facts = useMemo(() => (run ? runInsights(run, runs, typeMap) : []), [run, runs, typeMap])
  const scroll = useRef<ScrollView>(null)
  const hrY = useRef(0)
```

and remove `const fast = fastestKm(run.splits)`.

- [ ] **Step 5: Render**

`<ScrollView contentContainerStyle={s.content}>` → `<ScrollView ref={scroll} contentContainerStyle={s.content}>`

Replace the `{fast && ( <View style={s.lime}> … </View> )}` block with:

```tsx
          {facts.map((f, i) => (
            <TouchableOpacity
              key={f.key}
              style={i === 0 ? [s.lime, s.factRow] : [s.factPlain, s.factRow]}
              activeOpacity={0.7}
              onPress={() =>
                f.link.to === 'run' ? router.push(`/run/${f.link.id}`)
                : f.link.to === 'hrChart' ? scroll.current?.scrollTo({ y: hrY.current - 12, animated: true })
                : router.push(`/run/${run.id}/${f.link.to}`)}
            >
              <Text style={i === 0 ? s.limeText : s.factText}>{f.text}</Text>
              <Text style={i === 0 ? s.limeText : s.factText}>›</Text>
            </TouchableOpacity>
          ))}
```

and pass the callback: `<ChartsSection run={run} typeColor={typeColor} unit={UNIT} onHrY={y => { hrY.current = y }} />`

- [ ] **Step 6: Styles** (next to `lime` / `limeText` in `s`)

```ts
  factRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  factPlain: { backgroundColor: colors.bgSurface, borderRadius: 17, paddingVertical: 15, paddingHorizontal: 17 },
  factText:  { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
```

and add `flexShrink: 1` to `limeText` so long headlines wrap instead of pushing the `›` off the card.

- [ ] **Step 7: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors in `app/run/[id].tsx` or `src/runinsights/`

- [ ] **Step 8: Expo Go check (Bar)**

`npx expo start --tunnel`, open a run with mock data: the lime card shows a fact, more rows sit below it when notable, each tap opens Splits / Segments / the other run, and HR drift scrolls to the HR chart.

---

### Task 7: Docs + handoff for Bar

**Files:** Modify `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`

- [ ] **Step 1: `architecture.md`** — add a "Run insights" section: the folder and its 3 files, the 7 facts with thresholds (link the spec), ranking (score ≥ 1, max 3, best-one fallback, fastest km last), "earlier = started before this run", text only from `phrases.ts` (variant seeded by run id, `BANNED` checked), taps, nothing stored.

- [ ] **Step 2: `CLAUDE.md`** — under Stack, after the Filters line:

```md
- **Run insights (RA-36)** — `src/runinsights/` pure (self-check `node src/runinsights/runinsights.check.ts`): rules → rank → phrases for one run (pacing split, HR drift, longest / quickest / weather since…, interval reps, fastest km); compared with earlier runs only; top fact = the run screen's lime card, up to 2 plain rows; nothing stored. See `architecture.md` → Run insights.
```

- [ ] **Step 3: `docs/HANDOFF.md`** — turn "Next task: RA-36" into "Current task" with status (built, self-check passing, device test left) and what Bar checks on the iPhone: a steady run, an interval plan run, a long run.

- [ ] **Step 4: Tell Bar it's ready to commit** and, when he says so, give the commands split by subject (never run them):
  1. Logic: `src/runinsights/` (all 4 files)
  2. Screen: `app/run/[id].tsx`
  3. Docs: `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`, `docs/superpowers/specs/2026-12-13-run-insights-design.md`, `docs/superpowers/plans/2026-12-13-run-insights.md`

  No `Co-Authored-By` lines. Then the push command and the PR description (title, what / why, no migration, how tested).
