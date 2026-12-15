# Personal Targets (RA-23) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Runners set distance, run-count and one-run targets; progress, medals and the full-screen moment come from their runs.

**Architecture:** A synced `targets` table holds only what the user set. `src/targets/` is pure and computes progress, medals and suggestions from the runs. Screens read `useTargets()`; a reached target joins the RA-37 full-screen moment.

**Tech Stack:** Expo Router, Zustand, expo-sqlite, Supabase. No new packages, no new iPhone build.

Spec: `docs/superpowers/specs/2026-12-15-personal-targets-design.md`. Branch: `feature/personal-targets`.

**The code below was built and run in a scratch copy of the project** (2026-12-15): `npx tsc --noEmit` clean, `targets` / `sync` / `achievements` self-checks pass, the iOS bundle builds. It was not run on a phone.

**Commits:** none per task. Bar approves the split and messages first (Task 7).

**Types used across tasks** (all from Task 1): `Goal` (what the user sets) ⊂ `TargetRow` (the stored row) → `standing()` → `Standing` (`state`, `value`, `medals`, `now`).

---

### Task 1: Pure logic

**Files:**
- Modify: `src/achievements/badges.ts` (`timeFor` asks for any distance)
- Create: `src/targets/targets.ts`, `words.ts`, `form.ts`, `suggest.ts`
- Test: `src/targets/targets.check.ts`

- [ ] **Step 1: Write the failing self-check**

Create `src/targets/targets.check.ts`:

```ts
// Run: node src/targets/targets.check.ts
import type { Run } from '../types/index.ts'
import { BLANK, distField, parseTime, toForm, toGoal } from './form.ts'
import { suggestions } from './suggest.ts'
import { newMedal, problem, standing, standings, startAfterEdit, type Goal, type TargetRow } from './targets.ts'
import { eyebrow, leftText, meaning, medalName, medalText, nameOf, progressOf, titleOf } from './words.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

let n = 0
const run = (date: string, distanceKm: number, timeSec = distanceKm * 360, more: Partial<Run> = {}): Run => ({
  id: `r${++n}`, healthkitUuid: '', typeId: null, name: 'Run', date, startedAt: `${date}T06:00:00.000Z`, distanceKm, timeSec,
  avgHr: null, maxHr: null, minHr: null, elevGain: null, cadence: null, strideM: null, calories: null, source: 'apple_health', notes: null,
  segments: null, splits: [], splitsMi: null, weather: null, hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...more,
})
const T = (g: Partial<TargetRow>): TargetRow => ({
  id: 't', kind: 'km', period: 'month', repeats: true, goal_km: null, goal_runs: null, goal_sec: null, due_on: null,
  starts_on: '2026-12-15', ended_on: null, position: 0, celebrated_on: null, ...g,
})
const one = (g: Partial<TargetRow>) => T({ kind: 'run', period: null, repeats: false, ...g })
const at = (t: TargetRow, runs: Run[], today: string, ws: 0 | 1 = 1) => standing(t, runs, ws, today)

// ─── distance and runs per period ────────────────────────────────────────────
const dec = [run('2026-12-02', 40), run('2026-12-10', 28), run('2026-11-20', 500)]
const month = T({ goal_km: 100 })
let s = at(month, dec, '2026-12-15')
eq([s.state, s.value, s.now, s.daysLeft, s.from, s.to], ['running', 68, null, 16, '2026-12-01', '2026-12-31'], 'runs from before the target count, last month does not')
eq(progressOf(s, 'km'), { big: '68 / 100 km', rest: '32 km to go', pct: 68 }, 'progress')
eq([eyebrow(s), leftText(s), titleOf(s, 'km'), meaning(s, 'km')], ['DECEMBER TARGET', '16 days left', '100 km a month', 'So far this month: 68 km'], 'card texts')
const hit = run('2026-12-24', 32)
s = at(month, [...dec, hit, run('2026-12-26', 10)], '2026-12-27')
eq(s.now, { date: '2026-12-24', runId: hit.id, from: '2026-12-01', to: '2026-12-31' }, 'reached by the run that gets there, exactly on the target')
eq(s.state, 'running', 'stays on the Dashboard until the month ends')
eq(at(month, [...dec, run('2026-12-24', 31.96)], '2026-12-27').now, null, '40 m short is not reached')
eq(progressOf(at(month, [...dec, run('2026-12-24', 31.96)], '2026-12-27'), 'km').big, '99.9 / 100 km', 'never rounded up to the target')

// repeats: a gap, a new year
const rep = [...dec, hit, run('2027-01-05', 60), run('2027-02-03', 100)]
s = at(month, rep, '2027-02-10')
eq(s.medals.map(m => m.from), ['2026-12-01', '2027-02-01'], 'December and February, not January')
eq([medalText(s), medalName(month, s.medals[0], 'km')], ['last in February', '100 km in December'], 'medal texts')
s = at(month, rep, '2027-03-01')
eq([s.state, s.value, s.now], ['running', 0, null], 'starts again at 0')

// once
const once = T({ goal_km: 100, repeats: false })
eq(titleOf(at(once, dec, '2026-12-15'), 'km'), '100 km in December', 'Once names its month')
eq(at(once, dec, '2026-12-31').state, 'running', 'last day')
eq(at(once, dec, '2027-01-01').state, 'passed', 'month over, not reached')
eq(at(once, [...dec, hit], '2027-01-01').state, 'done', 'month over, reached')
eq(at(once, rep, '2027-02-10').medals.length, 1, 'later months do not count')

// weeks: first weekday, New Year; year
const wk = T({ kind: 'runs', period: 'week', goal_runs: 3, starts_on: '2026-12-28' })
const ny = [run('2026-12-27', 5), run('2026-12-30', 5), run('2027-01-02', 5), run('2027-01-03', 5)]
eq([at(wk, ny, '2027-01-03').value, at(wk, ny, '2027-01-03').now?.date], [3, '2027-01-03'], 'Monday week over New Year')
eq([at(wk, ny, '2027-01-02', 0).value, at(wk, ny, '2027-01-02', 0).now?.date], [3, '2027-01-02'], 'Sunday week')
eq(progressOf(at(wk, ny.slice(0, 2), '2027-01-01'), 'km'), { big: '1 / 3 runs', rest: '2 to go', pct: 33 }, 'runs')
eq([nameOf(wk, 'km'), nameOf(wk, 'km', '2026-12-28'), leftText(at(wk, ny, '2027-01-03'))], ['3 runs a week', '3 runs in the week of Dec 28', 'Last day'], 'week names')
const yr = T({ period: 'year', goal_km: 1000 })
eq([at(yr, dec, '2026-12-15').value, at(yr, dec, '2026-12-15').to, eyebrow(at(yr, dec, '2026-12-15'))], [568, '2026-12-31', '2026 TARGET'], 'year')

// ─── one run ─────────────────────────────────────────────────────────────────
const far = one({ goal_km: 18 })
eq(at(far, [run('2026-12-14', 20)], '2026-12-16').now, null, 'only runs from the day it was made')
eq(at(far, [run('2026-12-15', 18)], '2026-12-16').now?.date, '2026-12-15', 'that day counts')
s = at(far, [run('2026-12-16', 12)], '2026-12-17')
eq(progressOf(s, 'km'), { big: '12 / 18 km', rest: '6 km to go', pct: 66 }, 'longest so far')
const reached = [run('2026-12-20', 19)]
eq([at(far, reached, '2026-12-26').state, at(far, reached, '2026-12-27').state], ['running', 'done'], 'shown for 7 days')
eq(at(one({ goal_sec: 5400 }), [run('2026-12-20', 14, 5400)], '2026-12-20').now?.date, '2026-12-20', 'time only')
const due = one({ goal_km: 18, due_on: '2026-12-20' })
eq(at(due, reached, '2026-12-21').now?.date, '2026-12-20', 'the date itself counts')
eq([at(due, [], '2026-12-20').state, at(due, [], '2026-12-21').state, at(due, [run('2026-12-21', 19)], '2026-12-21').now], ['running', 'passed', null], 'date passed')

const fast = one({ goal_km: 5, goal_sec: 1500 })
const b = (sec: number) => ({ bests: { '5': sec } })
eq(progressOf(at(fast, [run('2026-12-16', 4)], '2026-12-17'), 'km'), { big: 'No 5K yet', rest: '', pct: null }, 'no run that long')
eq(progressOf(at(fast, [run('2026-12-16', 8, 2700, b(1540)), run('2026-12-17', 8, 2900, b(1600))], '2026-12-17'), 'km'),
  { big: 'Best so far 25:40', rest: '0:40 to go', pct: null }, 'best stretch')
eq(at(fast, [run('2026-12-16', 8, 2700, b(1500))], '2026-12-17').now?.date, '2026-12-16', '25:00 is under 25:00')
eq(at(fast, [run('2026-12-16', 8, 2700, { ...b(1500), edits: { timeSec: 2700 } })], '2026-12-17').value, 1688, 'edited run: average pace')
const km = (...sec: number[]) => ({ splits: sec.map((x, i) => ({ km: i + 1, timeSec: x, avgHr: null })) })
eq(at(one({ goal_km: 3, goal_sec: 870 }), [run('2026-12-16', 5, 1560, km(350, 290, 290, 290, 340))], '2026-12-17').now?.date, '2026-12-16', 'other distances: from the km splits')
const half = { goal_km: 21.1, goal_sec: 6600 }
eq(at(one(half), [run('2026-12-16', 21.1, 6590, { bests: { '21': 6580 } })], '2026-12-17').value, 6580, '21.1 is the half marathon')
eq([nameOf(one(half), 'mi'), nameOf(one({ goal_km: 5 }), 'mi'), nameOf(one({ goal_km: 42.195 }), 'km'), nameOf(far, 'km'), nameOf(one({ goal_sec: 5400 }), 'km')],
  ['Half marathon under 1:50:00', 'Run a 5K', 'Run a marathon', 'Run 18 km', 'Run for 1:30:00'], 'names')
eq(meaning(at(fast, [], '2026-12-17'), 'km'), '25:00 is 5:00/km', 'pace under the form')

// ─── stopped, order, celebrate ───────────────────────────────────────────────
s = at(T({ goal_km: 100, ended_on: '2027-01-10' }), rep, '2027-02-10')
eq([s.state, s.medals.map(m => m.from)], ['done', ['2026-12-01']], 'stopped: later months do not count')
eq(standings([T({ id: 'a', position: 2 }), T({ id: 'b', position: -1 })], [], 1, '2026-12-15').map(x => x.target.id), ['b', 'a'], 'lowest position first')

const all = [...dec, hit]
eq(newMedal(at(month, dec, '2026-12-25')), null, 'nothing reached')
eq(newMedal(at(month, all, '2026-12-25'))?.runId, hit.id, 'new')
eq(newMedal(at({ ...month, celebrated_on: '2026-12-24' }, all, '2026-12-25')), null, 'celebrated')
eq(newMedal(at({ ...month, celebrated_on: '2026-12-24' }, rep, '2027-02-10'))?.from, '2027-02-01', 'next reached month')
eq(newMedal(at({ ...wk, celebrated_on: '2027-01-02' }, ny, '2027-01-03', 1)), null, 'changed first weekday: same week, not twice')
eq(newMedal(at({ ...month, ended_on: '2026-12-25' }, all, '2026-12-25')), null, 'stopped')
eq(newMedal(at({ ...far, celebrated_on: '2026-12-18' }, reached, '2026-12-21')), null, 'one run: only once')

// an edit: period targets start today (no months from before the new amount), one-run targets keep their day
const old = one({ goal_km: 18, starts_on: '2026-11-10' }), oldMonth = T({ goal_km: 900, starts_on: '2026-10-01' })
eq(startAfterEdit(old, far, '2026-12-15'), '2026-11-10', 'one run stays one run: its day stays')
eq(startAfterEdit(old, once, '2026-12-15'), '2026-12-15', 'one run → this month')
eq(at({ ...oldMonth, ...{ goal_km: 400, starts_on: startAfterEdit(oldMonth, oldMonth, '2026-12-15') } }, dec, '2026-12-15').medals, [], 'a lower amount gives no medals for past months')

// ─── form ────────────────────────────────────────────────────────────────────
const G = (g: Partial<Goal>): Goal => ({ kind: 'run', period: null, repeats: false, goal_km: null, goal_runs: null, goal_sec: null, due_on: null, ...g })
eq([parseTime('90'), parseTime('25:00'), parseTime('1:45:00'), parseTime('x')], [5400, 1500, 6300, null], 'times')
eq(toGoal({ ...BLANK, dist: '12,5' }, 'km'), G({ kind: 'km', period: 'month', repeats: true, goal_km: 12.5 }), 'typed distance')
eq(toGoal({ ...BLANK, kind: 'run', ...distField(21.0975, 'mi'), time: '1:50:00' }, 'mi'), G({ goal_km: 21.0975, goal_sec: 6600 }), 'a chip keeps its exact km in miles')
eq(toGoal({ ...BLANK, kind: 'runs', runs: '2.5' }, 'km'), 'Type a whole number of runs.', 'unreadable')
eq(toGoal({ ...BLANK, kind: 'km', dist: '50', time: '25:00', due: '2027-01-01' }, 'km'), G({ kind: 'km', period: 'month', repeats: true, goal_km: 50 }), 'fields of another kind are left out')
for (const g of [month, wk, far, fast, due].map(({ kind, period, repeats, goal_km, goal_runs, goal_sec, due_on }): Goal => ({ kind, period, repeats, goal_km, goal_runs, goal_sec, due_on })))
  eq(toGoal(toForm(g, 'mi'), 'mi'), g, 'a saved target survives the form')
const P = (g: Partial<Goal>) => problem(G(g), '2026-12-15') !== null
eq([P({}), P({ goal_km: 0.5, goal_sec: 100 }), P({ goal_km: 5, due_on: '2026-12-14' }), P({ goal_sec: 86_401 }), P({ kind: 'km', period: 'week' }), P({ kind: 'km', period: 'week', goal_km: 10_001 }), P({ kind: 'runs', period: 'year', goal_runs: 367 })],
  Array(7).fill(true), 'refused')
eq([P({ goal_km: 0.4 }), P({ goal_km: 5, due_on: '2026-12-15' }), P({ kind: 'runs', period: 'year', goal_runs: 366 })], [false, false, false], 'fine')

// ─── suggestions ─────────────────────────────────────────────────────────────
const usual: Run[] = []
for (let d = new Date(2026, 7, 31, 12); d < new Date(2026, 11, 14); d.setDate(d.getDate() + 7))   // 2 runs of 10 km a week
  for (const add of [1, 4]) { const x = new Date(d); x.setDate(x.getDate() + add); usual.push(run(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`, 10, 3300, { bests: { '5': 1540, '10': 3300 } })) }
const S = (runs: Run[], running: Goal[] = [], u: 'km' | 'mi' = 'km') => suggestions(runs, running, 1, '2026-12-15', u)
eq(S(usual).map(x => `${nameOf(x.goal, 'km')} · ${x.why}`), [
  '25 km a week · You usually run 20 km a week', '100 km a month · You usually run 90 km a month', '3 runs a week · You usually run 2 times a week',
  '5K under 25:00 · Your best in a year is 25:40', '10K under 53:30 · Your best in a year is 55:00',
], 'from the usual amounts')
eq(S(usual).length - S(usual, [T({ goal_km: 40 }), fast]).length, 2, 'hidden when a target of that kind runs')
eq(S(usual, [], 'mi').slice(0, 1).map(x => `${nameOf(x.goal, 'mi')} · ${x.why}`), ['14 mi a week · You usually run 12 mi a week'], 'rounded in miles')
eq(S([]).map(x => nameOf(x.goal, 'km')), ['3 runs a week', '50 km a month', 'Run a 5K'], 'no runs: starters')
eq(S([run('2026-03-01', 6, 2100)]).length, 2, 'had a 5K, few runs lately')
eq(S([]).every(x => problem(x.goal, '2026-12-15') === null) && S(usual).every(x => problem(x.goal, '2026-12-15') === null), true, 'every suggestion can be saved')

console.log('targets.check: all passed')
```

- [ ] **Step 2: Run it, see it fail**

Run: `node src/targets/targets.check.ts`
Expected: FAIL, `ERR_MODULE_NOT_FOUND` for `form.ts`.

- [ ] **Step 3: Let `timeFor` ask for any distance**

Modify `src/achievements/badges.ts`:

```diff
@@ -60,11 +60,12 @@ export interface RunBadge { badge: Badge; place: 1 | 2 | 3 | null; earned: boole
 export interface Achievements { list: Standing[]; byKey: Record<string, Standing>; byRun: Record<string, RunBadge[]>; earnedCount: number }
 
-/** A run's seconds for a badge distance; null = the run doesn't contain it (or we can't tell). */
-export function timeFor(r: Run, k: BestKey): number | null {
-  const d = BEST_KM[k]
+/** A run's fastest seconds for any distance; null = the run doesn't contain it (or we can't tell).
+ *  Badge distances (± 10 m) are measured; others come from the km splits. */
+export function timeForKm(r: Run, km: number): number | null {
+  const k = badgeKm(km), d = k ? BEST_KM[k] : km
   if (r.timeSec <= 0 || !reaches(r.distanceKm, d)) return null
   // edited distance / time: the measured stretches no longer fit → average pace
   if (r.edits?.distanceKm != null || r.edits?.timeSec != null) return Math.round((r.timeSec * d) / r.distanceKm)
-  if (r.bests) return r.bests[k] ?? null
+  if (k && r.bests) return r.bests[k] ?? null
   if (r.splits.length === 0) return r.distanceKm <= d * 1.01 ? r.timeSec : null   // the whole run is that distance
   let sec = 0
@@ -72,4 +73,7 @@ export function timeFor(r: Run, k: BestKey): number | null {
   return Math.min(r.timeSec, Math.round(fastest(line, d) ?? r.timeSec))
 }
+/** The badge distance this is (21.1 → half marathon), if any. */
+export const badgeKm = (km: number): BestKey | undefined => BEST_KEYS.find(k => Math.abs(BEST_KM[k] - km) <= 0.01)
+export const timeFor = (r: Run, k: BestKey): number | null => timeForKm(r, BEST_KM[k])
 
 const startOf = (r: Run) => r.startedAt ?? r.date
```

- [ ] **Step 4: Targets: progress, medals, what to celebrate, form check**

Create `src/targets/targets.ts`:

```ts
// RA-23: what a target is and where it stands. Pure — `node src/targets/targets.check.ts`.
// Only the target is stored; progress and medals are computed from the runs. Spec: docs/superpowers/specs/2026-12-15-personal-targets-design.md
import { timeForKm } from '../achievements/badges.ts'
import { addDays, bucketKey } from '../insights/summary.ts'
import type { Run } from '../types/index.ts'
import type { WeekStart } from '../utils/units.ts'

export type Period = 'week' | 'month' | 'year'
/** What the user sets. km / runs = a total per period; run = one run with a distance, a time, or both. */
export interface Goal {
  kind: 'km' | 'runs' | 'run'
  period: Period | null       // null for 'run'
  repeats: boolean            // false for 'run'
  goal_km: number | null
  goal_runs: number | null
  goal_sec: number | null
  due_on: string | null       // 'run' only: last day that counts
}
/** A row of the targets table (same names locally and in the cloud). */
export interface TargetRow extends Goal {
  id: string
  starts_on: string           // day it was made
  ended_on: string | null     // day it was stopped
  position: number            // lowest = main target
  celebrated_on: string | null  // date of the last reaching run already celebrated
}
/** One time the target was reached: the run that did it and its period (one run: its own day). */
export interface Medal { date: string; runId: string; from: string; to: string }
export interface Standing {
  target: TargetRow
  /** running = on the Dashboard; passed = its time ran out unreached; done = over, only its medals are left */
  state: 'running' | 'passed' | 'done'
  from: string                // the period shown (one run: starts_on)
  to: string | null           // last day that counts; null = open
  value: number | null        // total km / runs, longest km / seconds, or best seconds; null = no run that long yet
  medals: Medal[]             // oldest first
  now: Medal | null           // the medal of what is shown now
  daysLeft: number | null
}

export const SHOW_DAYS = 7    // a reached one-run target stays this long, counting the day itself
const startOf = (r: Run) => r.startedAt ?? r.date
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

/** The calendar week / month / year a day is in. */
export function spanOf(day: string, p: Period, ws: WeekStart): { from: string; to: string } {
  if (p === 'year') return { from: `${day.slice(0, 4)}-01-01`, to: `${day.slice(0, 4)}-12-31` }
  const from = bucketKey(day, p, ws)
  return { from, to: p === 'week' ? addDays(from, 6) : addDays(addDays(from, 31).slice(0, 8) + '01', -1) }
}

const amountOf = (t: Goal, r: Run) => (t.kind === 'km' ? r.distanceKm : 1)
const total = (t: Goal, runs: readonly Run[]) => runs.reduce((a, r) => a + amountOf(t, r), 0)

/** One-run targets: what this run brings. Timed distance = seconds (null: not that long), else km or seconds. */
const bringsOf = (t: Goal, r: Run): number | null =>
  t.goal_km != null ? (t.goal_sec != null ? timeForKm(r, t.goal_km) : r.distanceKm) : r.timeSec
function reachesGoal(t: Goal, r: Run): boolean {
  const v = bringsOf(t, r)
  if (v == null) return false
  if (t.goal_km != null && t.goal_sec != null) return v <= t.goal_sec
  return t.goal_km != null ? v >= Math.round(t.goal_km * 100) / 100 - 1e-9 : v >= t.goal_sec!   // runs are stored with two decimals
}

export function standing(t: TargetRow, all: readonly Run[], ws: WeekStart, today: string): Standing {
  const runs = all.filter(r => !t.ended_on || r.date <= t.ended_on).sort((a, b) => (startOf(a) < startOf(b) ? -1 : startOf(a) > startOf(b) ? 1 : 0))   // oldest first

  if (t.kind === 'run' || !t.period) {
    const mine = runs.filter(r => r.date >= t.starts_on && (!t.due_on || r.date <= t.due_on))
    const hit = mine.find(r => reachesGoal(t, r))
    const medals = hit ? [{ date: hit.date, runId: hit.id, from: hit.date, to: hit.date }] : []
    const vs = mine.flatMap(r => bringsOf(t, r) ?? [])
    const value = vs.length ? (t.goal_km != null && t.goal_sec != null ? Math.min(...vs) : Math.max(...vs)) : null
    const state = t.ended_on || (hit && today >= addDays(hit.date, SHOW_DAYS)) ? 'done' : !hit && t.due_on && today > t.due_on ? 'passed' : 'running'
    return { target: t, state, from: t.starts_on, to: t.due_on, value, medals, now: medals[0] ?? null, daysLeft: t.due_on ? between(today, t.due_on) : null }
  }

  const period = t.period, first = spanOf(t.starts_on, period, ws)
  const by = new Map<string, Run[]>()
  for (const r of runs) {
    const k = spanOf(r.date, period, ws).from
    if (t.repeats ? k < first.from : k !== first.from) continue
    const l = by.get(k); if (l) l.push(r); else by.set(k, [r])
  }
  const goal = (t.kind === 'km' ? t.goal_km : t.goal_runs) ?? Infinity
  const medals = [...by.keys()].sort().flatMap((k): Medal[] => {
    let sum = 0
    const r = by.get(k)!.find(x => (sum += amountOf(t, x)) >= goal - 1e-6)
    return r ? [{ date: r.date, runId: r.id, ...spanOf(k, period, ws) }] : []
  })
  const span = t.repeats ? spanOf(today, period, ws) : first
  const now = medals.find(m => m.from === span.from) ?? null
  const state = t.ended_on ? 'done' : today <= span.to ? 'running' : now ? 'done' : 'passed'
  return { target: t, state, ...span, value: total(t, by.get(span.from) ?? []), medals, now, daysLeft: between(today, span.to) }
}

export const standings = (ts: readonly TargetRow[], runs: readonly Run[], ws: WeekStart, today: string): Standing[] =>
  [...ts].sort((a, b) => a.position - b.position).map(t => standing(t, runs, ws, today))

/** The medal still to celebrate: the latest one, unless it (or a later day of its period) was celebrated already. */
export function newMedal(s: Standing): Medal | null {
  const m = s.medals[s.medals.length - 1], seen = s.target.celebrated_on
  if (!m || s.target.ended_on) return null
  return !seen || (s.target.kind !== 'run' && m.from > seen) ? m : null
}

/** The start day after an edit in place. A period target starts today, else it would keep an old period or win medals for past ones. */
export const startAfterEdit = (old: TargetRow, g: Goal, today: string): string => (old.kind === 'run' && g.kind === 'run' ? old.starts_on : today)

/** Why this can't be saved; null = fine. */
export function problem(g: Goal, today: string): string | null {
  if (g.kind === 'run') {
    if (g.goal_km == null && g.goal_sec == null) return 'Set a distance, a time, or both.'
    if (g.goal_km != null && g.goal_sec != null && g.goal_km < 1) return 'A distance with a time needs at least 1 km.'
    if (g.due_on && g.due_on < today) return 'The date has already passed.'
  } else {
    if (!g.period) return 'Choose week, month or year.'
    if (g.kind === 'km' && g.goal_km == null) return 'Set a distance.'
    if (g.kind === 'runs' && g.goal_runs == null) return 'Set a number of runs.'
  }
  if (g.goal_km != null && !(g.goal_km > 0 && g.goal_km <= 10_000)) return 'The distance must be between 0 and 10,000 km.'
  if (g.goal_runs != null && !(Number.isInteger(g.goal_runs) && g.goal_runs >= 1 && g.goal_runs <= 366)) return 'Set between 1 and 366 runs.'
  if (g.goal_sec != null && !(g.goal_sec > 0 && g.goal_sec <= 86_400)) return 'The time must be at most 24 hours.'
  return null
}
```

- [ ] **Step 5: Names and texts**

Create `src/targets/words.ts`:

```ts
// RA-23: names and texts of targets. Pure. Distances follow the user's unit; 5K, 10K … keep their names.
import { badgeKm, badgeOf } from '../achievements/badges.ts'
import { fmtDate, fmtDateFull, fmtMMSS } from '../utils/format.ts'
import { distIn, type DistUnit } from '../utils/units.ts'
import type { Goal, Medal, Standing } from './targets.ts'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1]
const num = (n: number) => n.toLocaleString('en-US')
const count = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`

/** A target distance as typed: 160.9344 km → 100 (mi). */
export const distNum = (km: number, u: DistUnit) => Math.round(distIn(km, u) * 100) / 100
const dist = (km: number, u: DistUnit) => `${num(distNum(km, u))} ${u}`
/** A total, rounded down to one decimal, so 99.96 of 100 km never reads as 100. */
const soFar = (km: number, u: DistUnit) => Math.floor(distIn(km, u) * 10 + 1e-6) / 10
/** 5400 → "1:30:00", 1500 → "25:00". */
export const clock = (sec: number) => fmtMMSS(sec).replace(/^0(?=\d:\d\d:)/, '')
/** "5K", "Half marathon", else "18 km". */
const raceName = (km: number, u: DistUnit) => { const k = badgeKm(km); return k ? badgeOf(`d${k}`)!.name : dist(km, u) }

const when = (p: Goal['period'], from: string) => (p === 'week' ? `in the week of ${fmtDate(from)}` : p === 'month' ? `in ${month(from)}` : `in ${from.slice(0, 4)}`)

/** "100 km a month"; with `from` (Once, or one reached period): "100 km in December". */
export function nameOf(g: Goal, u: DistUnit, from?: string): string {
  if (g.kind === 'run') {
    if (g.goal_km == null) return `Run for ${clock(g.goal_sec ?? 0)}`
    if (g.goal_sec != null) return `${raceName(g.goal_km, u)} under ${clock(g.goal_sec)}`
    return badgeKm(g.goal_km) ? `Run a ${raceName(g.goal_km, u).replace(/^[HM](?=a)/, c => c.toLowerCase())}` : `Run ${dist(g.goal_km, u)}`
  }
  const what = g.kind === 'km' ? dist(g.goal_km ?? 0, u) : count(g.goal_runs ?? 0, 'run')
  return from ? `${what} ${when(g.period, from)}` : `${what} a ${g.period}`
}
/** The name on a card: Once targets say which period. */
export const titleOf = (s: Standing, u: DistUnit) => nameOf(s.target, u, s.target.kind === 'run' || s.target.repeats ? undefined : s.from)
export const medalName = (g: Goal, m: Medal, u: DistUnit) => nameOf(g, u, g.kind === 'run' ? undefined : m.from)

/** "DECEMBER TARGET" above the main card. */
export function eyebrow(s: Standing): string {
  const p = s.target.period
  return p === 'week' ? "THIS WEEK'S TARGET" : p === 'month' ? `${month(s.from).toUpperCase()} TARGET` : p === 'year' ? `${s.from.slice(0, 4)} TARGET` : 'TARGET'
}

export const leftText = (s: Standing): string =>
  s.daysLeft == null || s.daysLeft < 0 ? '' : s.daysLeft === 0 ? 'Last day' : `${count(s.daysLeft, 'day')} left`

/** Progress in words. big = "68 / 100 km"; rest = "32 km to go"; pct null = no bar (a best time isn't a share of the target). */
export function progressOf(s: Standing, u: DistUnit): { big: string; rest: string; pct: number | null } {
  const t = s.target, v = s.value ?? 0
  const pct = (goal: number) => Math.min(100, Math.floor((v / goal) * 100 + 1e-6))
  if (t.kind === 'runs') {
    const g = t.goal_runs ?? 1
    return { big: `${num(v)} / ${count(g, 'run')}`, rest: `${num(Math.max(0, g - v))} to go`, pct: pct(g) }
  }
  if (t.goal_km != null && t.goal_sec != null) {
    if (s.value == null) return { big: `No ${raceName(t.goal_km, u)} yet`, rest: '', pct: null }
    return { big: `Best so far ${clock(v)}`, rest: v > t.goal_sec ? `${clock(v - t.goal_sec)} to go` : '', pct: null }
  }
  if (t.goal_km != null) {
    const g = distNum(t.goal_km, u), at = soFar(v, u)
    return { big: `${num(at)} / ${num(g)} ${u}`, rest: `${num(Math.max(0, Math.round((g - at) * 100) / 100))} ${u} to go`, pct: pct(t.goal_km) }
  }
  const g = t.goal_sec ?? 1
  return { big: `${clock(v)} / ${clock(g)}`, rest: `${clock(Math.max(0, g - v))} to go`, pct: pct(g) }
}

/** Under a name in the Reached list. */
export function medalText(s: Standing): string {
  const m = s.medals[s.medals.length - 1]
  if (!m) return ''
  return s.target.repeats ? `last ${when(s.target.period, m.from)}` : `on ${fmtDateFull(m.date)}`
}

/** The line under the form: what this target means today. */
export function meaning(s: Standing, u: DistUnit): string {
  const t = s.target
  if (t.kind === 'run') {
    if (t.goal_sec == null) return ''
    if (t.goal_km == null) return `Reached with a run of ${clock(t.goal_sec)} or longer`
    return `${clock(t.goal_sec)} is ${clock(t.goal_sec / distIn(t.goal_km, u))}/${u}`
  }
  const v = s.value ?? 0, at = t.kind === 'km' ? `${num(soFar(v, u))} ${u}` : count(v, 'run')
  return `${s.now ? 'Already reached' : 'So far'} this ${t.period}: ${at}`
}
```

- [ ] **Step 6: The form**

Create `src/targets/form.ts`:

```ts
// RA-23: the New / Edit target form ↔ a goal. Pure.
import { parseMMSS } from '../utils/format.ts'
import { parseDist, type DistUnit } from '../utils/units.ts'
import type { Goal } from './targets.ts'
import { clock, distNum } from './words.ts'

export interface Form {
  kind: Goal['kind']
  period: NonNullable<Goal['period']>
  repeats: boolean
  dist: string
  exact: { text: string; km: number } | null   // untouched text keeps the exact km (half marathon, miles)
  runs: string
  time: string
  due: string | null
}
export const BLANK: Form = { kind: 'km', period: 'month', repeats: true, dist: '', exact: null, runs: '', time: '', due: null }

export const distField = (km: number, u: DistUnit): Pick<Form, 'dist' | 'exact'> => {
  const text = String(distNum(km, u))
  return { dist: text, exact: { text, km } }
}

export const toForm = (g: Goal, u: DistUnit): Form => ({
  ...BLANK, kind: g.kind, period: g.period ?? 'month', repeats: g.kind === 'run' ? true : g.repeats,
  ...(g.goal_km != null ? distField(g.goal_km, u) : {}),
  runs: g.goal_runs != null ? String(g.goal_runs) : '', time: g.goal_sec != null ? clock(g.goal_sec) : '', due: g.due_on,
})

/** "90" = minutes, else m:ss / h:mm:ss. null = unreadable. */
export const parseTime = (text: string): number | null => (/^\d+$/.test(text.trim()) ? Number(text) * 60 : parseMMSS(text))

/** The goal typed, or what is unreadable. Amounts and dates are checked by problem(). */
export function toGoal(f: Form, u: DistUnit): Goal | string {
  const one = f.kind === 'run'
  const base: Goal = { kind: f.kind, period: one ? null : f.period, repeats: !one && f.repeats, goal_km: null, goal_runs: null, goal_sec: null, due_on: one ? f.due : null }
  if (f.kind === 'runs') {
    if (f.runs.trim() === '') return base
    return /^\d+$/.test(f.runs.trim()) ? { ...base, goal_runs: Number(f.runs) } : 'Type a whole number of runs.'
  }
  if (f.dist.trim() !== '') {
    const km = f.exact && f.exact.text === f.dist ? f.exact.km : parseDist(f.dist, u)
    if (km == null) return 'Type a distance like 12.5.'
    base.goal_km = km
  }
  if (one && f.time.trim() !== '') {
    const sec = parseTime(f.time)
    if (sec == null) return 'Type a time like 25:00 or 1:45:00.'
    base.goal_sec = sec
  }
  return base
}
```

- [ ] **Step 7: Suggestions**

Create `src/targets/suggest.ts`:

```ts
// RA-23: targets a little above what the user really does. Pure.
import { timeFor } from '../achievements/badges.ts'
import { bucketsBack, median } from '../facts/facts.ts'
import { BEST_KM } from '../healthkit/bests.ts'
import { addDays, bucketKey } from '../insights/summary.ts'
import type { Run } from '../types/index.ts'
import { distIn, miToKm, type DistUnit, type WeekStart } from '../utils/units.ts'
import type { Goal } from './targets.ts'
import { clock } from './words.ts'

export interface Suggestion { goal: Goal; why: string }

const base: Goal = { kind: 'km', period: null, repeats: true, goal_km: null, goal_runs: null, goal_sec: null, due_on: null }
const toKm = (n: number, u: DistUnit) => (u === 'mi' ? miToKm(n) : n)
const upTo = (n: number, step: number) => Math.ceil(n / step - 1e-9) * step

export function suggestions(runs: readonly Run[], running: readonly Goal[], ws: WeekStart, today: string, u: DistUnit): Suggestion[] {
  const out: Suggestion[] = []
  if (runs.filter(r => r.date > addDays(today, -56) && r.date <= today).length < 4) {
    out.push({ goal: { ...base, kind: 'runs', period: 'week', goal_runs: 3 }, why: 'A good start' })
    out.push({ goal: { ...base, period: 'month', goal_km: toKm(u === 'mi' ? 30 : 50, u) }, why: 'A good start' })
    if (!runs.some(r => r.distanceKm >= 5)) out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: 5 }, why: 'Your first 5K' })
  } else {
    const first = runs.reduce((m, r) => (r.date < m ? r.date : m), today)
    /** The usual amount of the last `n` full weeks / months, without those before the first run. */
    const usual = (p: 'week' | 'month', n: number, of: (rs: Run[]) => number) =>
      median(bucketsBack(today, p, n + 1, ws).slice(0, n).filter(k => k >= bucketKey(first, p, ws))
        .map(k => of(runs.filter(r => bucketKey(r.date, p, ws) === k)))) ?? 0
    const km = (rs: Run[]) => rs.reduce((a, r) => a + distIn(r.distanceKm, u), 0)
    const week = usual('week', 8, km), month = usual('month', 3, km), count = Math.round(usual('week', 8, rs => rs.length))
    const why = (x: string, p: string) => `You usually run ${x} a ${p}`
    if (week > 0) out.push({ goal: { ...base, period: 'week', goal_km: toKm(upTo(week * 1.1, week * 1.1 < 20 ? 1 : 5), u) }, why: why(`${Math.round(week)} ${u}`, 'week') })
    if (month > 0) out.push({ goal: { ...base, period: 'month', goal_km: toKm(upTo(month * 1.1, month * 1.1 < 100 ? 5 : 10), u) }, why: why(`${Math.round(month)} ${u}`, 'month') })
    if (count > 0 && count < 7) out.push({ goal: { ...base, kind: 'runs', period: 'week', goal_runs: count + 1 }, why: why(count === 1 ? 'once' : `${count} times`, 'week') })
  }
  const year = runs.filter(r => r.date > addDays(today, -365))
  for (const k of ['5', '10', '21'] as const) {
    const ts = year.flatMap(r => timeFor(r, k) ?? [])
    if (!ts.length) continue
    const best = Math.min(...ts), step = k === '21' ? 60 : 30
    out.push({ goal: { ...base, kind: 'run', repeats: false, goal_km: BEST_KM[k], goal_sec: Math.floor((best * 0.975) / step) * step }, why: `Your best in a year is ${clock(best)}` })
  }
  const same = (a: Goal, b: Goal) => a.kind === b.kind && (a.kind === 'run'
    ? a.goal_km != null && b.goal_km != null && Math.abs(a.goal_km - b.goal_km) <= 0.01 && (a.goal_sec == null) === (b.goal_sec == null)
    : a.period === b.period)
  return out.filter(x => !running.some(g => same(g, x.goal)))
}
```

- [ ] **Step 8: Run the checks**

Run: `node src/targets/targets.check.ts`, then `node src/achievements/achievements.check.ts`
Expected: `targets.check: all passed`, `achievements.check: all passed`

---

### Task 2: Storage and sync

**Files:**
- Create: `supabase/migrations/2026-12-15-targets.sql`
- Modify: `supabase/schema.sql`, `src/db/schema.ts`, `src/db/queries.ts`, `src/db/sync.ts`
- Test: `src/db/sync.check.ts`

- [ ] **Step 1: Extend the self-check**

Modify `src/db/sync.check.ts`:

```diff
@@ -86,4 +86,8 @@ eq(src('../healthkit/importRuns.ts').includes('badges_seen'), false, 'the import
 eq(src('./queries.ts').includes("'runs_from'"), true, 'runs_from is a synced profile column')
 eq(src('./queries.ts').match(/FROM runs (?!WHERE)/g), null, 'every read of runs is filtered (runs_from, or one id)')
+// RA-23: targets sync, and a logout leaves none behind
+eq(src('./sync.ts').includes("'targets'"), true, 'targets are pulled')
+eq(src('./queries.ts').includes('DELETE FROM targets;'), true, 'logout clears the targets')
+eq(src('./queries.ts').includes("'celebrated_on'"), true, 'celebrated_on is a synced column')
 eq(src('../api/sync.ts').includes('ignoreDuplicates: true'), true, 'cloud insert ignores existing rows')
```

- [ ] **Step 2: Run it, see it fail**

Run: `node src/db/sync.check.ts`
Expected: FAIL, "targets are pulled: expected true, got false"

- [ ] **Step 3: The phone's table, reads, sync**

`deleted` is a flag, not a row delete: a pull can't tell other phones that a row is gone.

Modify `src/db/schema.ts`:

```diff
@@ -4,5 +4,5 @@ import * as SQLite from 'expo-sqlite'
 export const db = SQLite.openDatabaseSync('chronodrom.db')
 
-const VERSION = 13 // bump + add an `if (v < N)` block to change the schema later
+const VERSION = 14 // bump + add an `if (v < N)` block to change the schema later
 
 const v = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0
@@ -84,3 +84,10 @@ if (!hasColumn('profiles', 'badges_seen')) db.execSync('ALTER TABLE profiles ADD
 // First day the app uses runs from (null = all).
 if (!hasColumn('profiles', 'runs_from')) db.execSync('ALTER TABLE profiles ADD COLUMN runs_from TEXT;')
-if (v < 13) db.execSync(`PRAGMA user_version = ${VERSION};`)
+// RA-23: personal targets. Progress and medals are computed, never stored.
+db.execSync(`CREATE TABLE IF NOT EXISTS targets (
+  id TEXT PRIMARY KEY, kind TEXT NOT NULL, period TEXT, repeats INTEGER NOT NULL DEFAULT 0,
+  goal_km REAL, goal_runs INTEGER, goal_sec INTEGER,
+  starts_on TEXT NOT NULL, due_on TEXT, ended_on TEXT, position REAL NOT NULL DEFAULT 0,
+  celebrated_on TEXT, deleted INTEGER NOT NULL DEFAULT 0, updated_at TEXT
+);`)
+if (v < 14) db.execSync(`PRAGMA user_version = ${VERSION};`)
```

Modify `src/db/queries.ts`:

```diff
@@ -5,6 +5,7 @@ import { JSON_COLS, filterPulled, type RunRow } from './merge'
 import type { ProfileRow } from '../utils/profile'
 import type { ShoeRow } from '../shoes/shoes'
+import type { TargetRow } from '../targets/targets'
 
-export type Table = 'runs' | 'run_types' | 'profiles' | 'shoes'
+export type Table = 'runs' | 'run_types' | 'profiles' | 'shoes' | 'targets'
 export interface RunTypeRow { id: string; name: string; hue: number; deleted: number; default_shoe_id: string | null }
 export interface PendingOp { seq: number; tbl: Table; row_id: string; kind: OpKind; patch: string }
@@ -19,4 +20,6 @@ const COLS: Record<Table, readonly string[]> = {
   shoes: ['id', 'brand', 'model', 'name', 'color', 'in_use_from', 'limit_km', 'extra_km', 'retired',
     'alert_level', 'card_dismissed', 'updated_at'],
+  targets: ['id', 'kind', 'period', 'repeats', 'goal_km', 'goal_runs', 'goal_sec', 'starts_on', 'due_on', 'ended_on',
+    'position', 'celebrated_on', 'deleted', 'updated_at'],
 }
 
@@ -68,4 +71,8 @@ export const loadShoes = (): ShoeRow[] =>
     .map(r => ({ ...r, retired: r.retired === 1 }) as unknown as ShoeRow)
 
+export const loadTargets = (): TargetRow[] =>
+  db.getAllSync<Record<string, unknown>>('SELECT * FROM targets WHERE deleted = 0 ORDER BY position')
+    .map(r => ({ ...r, repeats: r.repeats === 1 }) as unknown as TargetRow)
+
 // ─── Writes ──────────────────────────────────────────────────────────────────
 
@@ -152,4 +159,4 @@ export const getEpoch = () => epoch
 export function clearAll() {
   epoch++
-  db.execSync('DELETE FROM runs; DELETE FROM run_types; DELETE FROM profiles; DELETE FROM shoes; DELETE FROM pending_ops; DELETE FROM sync_state;')
+  db.execSync('DELETE FROM runs; DELETE FROM run_types; DELETE FROM profiles; DELETE FROM shoes; DELETE FROM targets; DELETE FROM pending_ops; DELETE FROM sync_state;')
 }
```

Modify `src/db/sync.ts`:

```diff
@@ -3,5 +3,5 @@ import { pullSince, pushOp } from '../api/sync'
 import { applyPulled, deleteOp, getEpoch, getMeta, markOpFailed, pendingOps, setMeta, type Table } from './queries'
 
-const TABLES: Table[] = ['profiles', 'shoes', 'run_types', 'runs']  // shoes before types/runs: they point at shoes
+const TABLES: Table[] = ['profiles', 'shoes', 'run_types', 'runs', 'targets']  // shoes before types/runs: they point at shoes
 
 const listeners = new Set<() => void>()
```

- [ ] **Step 4: The cloud table**

Create `supabase/migrations/2026-12-15-targets.sql`:

```sql
-- RA-23 Personal targets. Run ONCE in the Supabase SQL Editor BEFORE opening the new app code
-- (a push rejected for an unknown table is marked failed for good).

create table public.targets (
  id            uuid primary key,                 -- made on the phone (Crypto.randomUUID)
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  kind          text not null check (kind in ('km', 'runs', 'run')),   -- total km / number of runs per period; one run
  period        text check (period in ('week', 'month', 'year')),      -- null for 'run'
  repeats       boolean not null default false,
  goal_km       double precision,
  goal_runs     int,
  goal_sec      int,
  starts_on     date not null,                    -- day it was made
  due_on        date,                             -- 'run' only: last day that counts
  ended_on      date,                             -- day it was stopped
  position      double precision not null default 0,   -- lowest = main target
  celebrated_on date,                             -- date of the last reaching run already celebrated
  deleted       boolean not null default false,   -- a flag, so other phones learn about it
  updated_at    timestamptz not null default now(),
  check ((kind = 'run') = (period is null))
);
create index targets_user_updated on public.targets (user_id, updated_at);
grant select, insert, update, delete on public.targets to authenticated;
alter table public.targets enable row level security;
create policy "own rows" on public.targets for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger touch before insert or update on public.targets for each row execute function public.touch_updated_at();
```

Modify `supabase/schema.sql`:

```diff
@@ -180,2 +180,30 @@ create policy "read" on public.shoe_models for select to authenticated using (tr
 insert into storage.buckets (id, name, public) values ('brand-logos', 'brand-logos', true)
   on conflict (id) do nothing;
+
+-- ─── Personal targets (RA-23) ───────────────────────────────────────────────
+-- Progress and medals are computed in the app from the runs, never stored.
+
+create table public.targets (
+  id            uuid primary key,                 -- made on the phone (Crypto.randomUUID)
+  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
+  kind          text not null check (kind in ('km', 'runs', 'run')),   -- total km / number of runs per period; one run
+  period        text check (period in ('week', 'month', 'year')),      -- null for 'run'
+  repeats       boolean not null default false,
+  goal_km       double precision,
+  goal_runs     int,
+  goal_sec      int,
+  starts_on     date not null,                    -- day it was made
+  due_on        date,                             -- 'run' only: last day that counts
+  ended_on      date,                             -- day it was stopped
+  position      double precision not null default 0,   -- lowest = main target
+  celebrated_on date,                             -- date of the last reaching run already celebrated
+  deleted       boolean not null default false,   -- a flag, so other phones learn about it
+  updated_at    timestamptz not null default now(),
+  check ((kind = 'run') = (period is null))
+);
+create index targets_user_updated on public.targets (user_id, updated_at);
+grant select, insert, update, delete on public.targets to authenticated;
+alter table public.targets enable row level security;
+create policy "own rows" on public.targets for all to authenticated
+  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
+create trigger touch before insert or update on public.targets for each row execute function public.touch_updated_at();
```

- [ ] **Step 5: Run the checks**

Run: `node src/db/sync.check.ts`, then `npx tsc --noEmit`
Expected: `sync.check: all passed`, no type errors

---

### Task 3: Store

**Files:**
- Create: `src/store/useTargetStore.ts`
- Modify: `src/store/useAuthStore.ts`

- [ ] **Step 1: The store**

Create `src/store/useTargetStore.ts`:

```ts
// RA-23 targets in memory. Every change goes through writeChange (local + outbox) then syncNow, like shoes.
import * as Crypto from 'expo-crypto'
import { useMemo } from 'react'
import { create } from 'zustand'
import { loadTargets, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { problem, standing, standings, startAfterEdit, type Goal, type Standing, type TargetRow } from '../targets/targets'
import { isoDate } from '../utils/profile'
import { unitsNow, useUnits } from './useProfileStore'
import { useRunStore } from './useRunStore'

type State = {
  targets: TargetRow[]
  load: () => void
  reset: () => void
  add: (g: Goal) => void
  /** Never reached: changed in place. Reached before: stopped (keeps its medals) and a new one takes its place. */
  change: (id: string, g: Goal) => void
  /** Keeps its medals; a target never reached just goes. */
  stop: (id: string) => void
  remove: (id: string) => void
  /** A Once target whose period is over: again in the current one. */
  retry: (id: string) => void
  makeMain: (id: string) => void
  celebrated: (items: readonly { id: string; date: string }[]) => void
}

const today = () => isoDate(new Date())
const now = (t: TargetRow) => standing(t, useRunStore.getState().runs, unitsNow().weekStart, today())
/** Reached already when saved: remember it as celebrated, so no full-screen moment follows. */
const silent = (t: TargetRow): TargetRow => ({ ...t, celebrated_on: now(t).medals.at(-1)?.date ?? null })

export const useTargetStore = create<State>((set, get) => {
  const row = (id: string) => get().targets.find(t => t.id === id)
  const done = () => { get().load(); syncNow() }
  const insert = (g: Goal, position: number) =>
    writeChange('targets', 'insert', { ...silent({ ...g, id: Crypto.randomUUID(), starts_on: today(), ended_on: null, position, celebrated_on: null }), deleted: false })
  const close = (t: TargetRow) =>
    writeChange('targets', 'update', { id: t.id, ...(now(t).medals.length ? { ended_on: today() } : { deleted: true }) })

  return {
    targets: [],
    load: () => set({ targets: loadTargets() }),
    reset: () => set({ targets: [] }),
    add: g => { guard(g); insert(g, Math.max(0, ...get().targets.map(t => t.position)) + 1); done() },
    change: (id, g) => {
      guard(g)
      const t = row(id)
      if (!t) return
      if (now(t).medals.length) { close(t); insert(g, t.position) }
      else {
        const starts_on = startAfterEdit(t, g, today())
        writeChange('targets', 'update', { id, ...g, starts_on, celebrated_on: silent({ ...t, ...g, starts_on }).celebrated_on })
      }
      done()
    },
    stop: id => { const t = row(id); if (t) { close(t); done() } },
    remove: id => { writeChange('targets', 'update', { id, deleted: true }); done() },
    retry: id => {
      const t = row(id)
      if (!t) return
      const next = silent({ ...t, starts_on: today() })
      writeChange('targets', 'update', { id, starts_on: next.starts_on, celebrated_on: next.celebrated_on })
      done()
    },
    makeMain: id => { writeChange('targets', 'update', { id, position: Math.min(...get().targets.map(t => t.position)) - 1 }); done() },
    celebrated: items => {
      if (!items.length) return
      for (const x of items) writeChange('targets', 'update', { id: x.id, celebrated_on: x.date })
      done()
    },
  }
})

// The form checks first; this only stops a bad op from entering the outbox (it would fail for good).
function guard(g: Goal) {
  const p = problem(g, today())
  if (p) throw new Error(`[targets] ${p}`)
}

/** Every target with its progress, main one first. */
export function useTargets(): Standing[] {
  const targets = useTargetStore(s => s.targets), runs = useRunStore(s => s.runs), { weekStart } = useUnits(), day = today()
  return useMemo(() => standings(targets, runs, weekStart, day), [targets, runs, weekStart, day])
}
```

- [ ] **Step 2: Load at login, empty at logout**

Modify `src/store/useAuthStore.ts`:

```diff
@@ -10,4 +10,5 @@ import { useRunStore } from './useRunStore'
 import { useRunTypeStore } from './useRunTypeStore'
 import { useShoeStore } from './useShoeStore'
+import { useTargetStore } from './useTargetStore'
 
 type AuthState = { session: Session | null; loading: boolean }
@@ -20,4 +21,5 @@ function loadStores() {
   useRunTypeStore.getState().load()
   useRunStore.getState().load()
+  useTargetStore.getState().load()
 }
 onPulled(loadStores)
@@ -47,4 +49,5 @@ onSessionChange(session => {
       useRunTypeStore.getState().reset()
       useShoeStore.getState().reset()
+      useTargetStore.getState().reset()
       useProfileStore.getState().reset()
       useNews.getState().reset()
```

- [ ] **Step 3: Type check**

Run: `npx tsc --noEmit`
Expected: no errors

---

### Task 4: Full-screen moment

**Files:**
- Modify: `src/achievements/news.ts`, `src/achievements/useAchievements.ts`, `app/achievements/new.tsx`, `app/(tabs)/_layout.tsx`

Reached targets wait in `useNews.targets`, next to the badge moment, and are shown first. Opening the screen saves them as celebrated. "See your targets" puts the rest back, to be shown when the user is on the tabs again.

- [ ] **Step 1: What is new, and the queue**

Modify `src/achievements/news.ts`:

```diff
@@ -1,3 +1,4 @@
 // RA-37: what is new since the last look (profiles.badges_seen) → the full-screen moment. Pure.
+import { newMedal, type Standing } from '../targets/targets.ts'
 import type { Achievements } from './badges.ts'
 
@@ -8,4 +9,11 @@ export interface NewsItem { key: string; kind: 'new' | 'best'; runId: string }
 export type Moment = { kind: 'items'; items: NewsItem[] } | { kind: 'sum'; count: number; keys: string[]; runId: string | null }
 
+/** RA-23: a reached target. Each gets its own screen, before the badges. */
+export interface TargetNews { id: string; runId: string; date: string; from: string }
+export const targetNews = (list: readonly Standing[]): TargetNews[] => list.flatMap(s => {
+  const m = newMedal(s)
+  return m ? [{ id: s.target.id, runId: m.runId, date: m.date, from: m.from }] : []
+})
+
 export function seenNow(a: Achievements): Seen {
   const out: Seen = {}
```

Modify `src/achievements/useAchievements.ts`:

```diff
@@ -4,9 +4,11 @@ import { getMeta } from '../db/queries'
 import { unitsNow, useProfileStore, useUnits } from '../store/useProfileStore'
 import { useRunStore } from '../store/useRunStore'
+import { useTargetStore } from '../store/useTargetStore'
+import { standings } from '../targets/targets'
 import type { Run } from '../types'
 import { isoDate } from '../utils/profile'
 import type { WeekStart } from '../utils/units'
 import { achievements, type Achievements } from './badges'
-import { momentOf, newsOf, sameSeen, seenNow, type Moment, type Seen } from './news'
+import { momentOf, newsOf, sameSeen, seenNow, targetNews, type Moment, type Seen, type TargetNews } from './news'
 
 let cache: { runs: Run[]; ws: WeekStart; today: string; out: Achievements } | null = null
@@ -23,4 +25,5 @@ export function useAchievements(): Achievements {
 
 type News = {
+  targets: TargetNews[]   // RA-23: shown before the badge moment
   moment: Moment | null
   seen: Seen | null     // goes to the profile when the moment opens (null = already saved)
@@ -34,9 +37,14 @@ type News = {
 
 export const useNews = create<News>((set, get) => ({
-  moment: null, seen: null, hold: false,
+  targets: [], moment: null, seen: null, hold: false,
 
   check: () => {
     const profile = useProfileStore.getState().profile
     if (!profile || !getMeta('synced')) return   // before the first full pull the phone doesn't know the history
+    const rows = useTargetStore.getState().targets
+    const fresh = targetNews(standings(rows, useRunStore.getState().runs, unitsNow().weekStart, isoDate(new Date())))
+    // also keep those already saved as celebrated but not looked at yet ("See …" left the moment early)
+    const left = get().targets.filter(x => rows.some(t => t.id === x.id && t.celebrated_on === x.date))
+    set({ targets: [...left, ...fresh] })
     const a = compute(useRunStore.getState().runs, unitsNow().weekStart)
     const seen = seenNow(a), moment = momentOf(newsOf(a, profile.badges_seen))
@@ -47,9 +55,10 @@ export const useNews = create<News>((set, get) => ({
 
   opened: () => {
-    const { seen } = get(), profile = useProfileStore.getState().profile
-    set({ moment: null, seen: null })
+    const { seen, targets } = get(), profile = useProfileStore.getState().profile
+    set({ targets: [], moment: null, seen: null })
+    useTargetStore.getState().celebrated(targets)
     if (seen && profile) useProfileStore.getState().save(profile.id, { badges_seen: seen })
   },
 
-  reset: () => set({ moment: null, seen: null, hold: false }),
+  reset: () => set({ targets: [], moment: null, seen: null, hold: false }),
 }))
```

- [ ] **Step 2: The screen**

Modify `app/achievements/new.tsx`:

```diff
@@ -1,8 +1,10 @@
-// RA-37: the full-screen moment. 1–2 achievements = one screen each; more = one summary. Opened by app/(tabs)/_layout.tsx.
+// RA-37 + RA-23: the full-screen moment. Reached targets first, one screen each; then the badges: 1–2 = one screen each,
+// more = one summary. Opened by app/(tabs)/_layout.tsx.
 import { useEffect, useState } from 'react'
-import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
+import { Image, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
 import { useRouter } from 'expo-router'
 import { useSafeAreaInsets } from 'react-native-safe-area-context'
 import { badgeOf } from '../../src/achievements/badges'
+import type { Moment, NewsItem, TargetNews } from '../../src/achievements/news'
 import { useAchievements, useNews } from '../../src/achievements/useAchievements'
 import { momentText } from '../../src/achievements/words'
@@ -10,7 +12,15 @@ import { Badge } from '../../src/components/Badge'
 import { useUnits } from '../../src/store/useProfileStore'
 import { useRunStore } from '../../src/store/useRunStore'
+import { useTargetStore } from '../../src/store/useTargetStore'
+import { nameOf } from '../../src/targets/words'
 import { fmtDate, fmtDistance } from '../../src/utils/format'
 import { buttons, colors, fonts } from '../../src/utils/tokens'
 
+type Step = { target: TargetNews } | { item: NewsItem } | { sum: Extract<Moment, { kind: 'sum' }> }
+const stepsOf = (targets: TargetNews[], moment: Moment | null): Step[] => [
+  ...targets.map(target => ({ target })),
+  ...(moment?.kind === 'items' ? moment.items.map(item => ({ item })) : moment ? [{ sum: moment }] : []),
+]
+
 export default function NewAchievements() {
   const router = useRouter()
@@ -19,38 +29,47 @@ export default function NewAchievements() {
   const units = useUnits()
   const runs = useRunStore(s => s.runs)
+  const targets = useTargetStore(s => s.targets)
   const { byKey } = useAchievements()
-  const [moment] = useState(() => useNews.getState().moment)
+  const [steps] = useState(() => { const n = useNews.getState(); return stepsOf(n.targets, n.moment) })
   const [i, setI] = useState(0)
   const close = () => (router.canGoBack() ? router.back() : router.replace('/'))
   // saved as seen once it is on screen, so a killed app doesn't show it twice
-  useEffect(() => { if (moment) useNews.getState().opened(); else close() }, [])
-  if (!moment) return null
+  useEffect(() => { if (steps.length) useNews.getState().opened(); else close() }, [])
+  const step = steps[i]
+  if (!step) return null
 
-  const item = moment.kind === 'items' ? moment.items[i] : null
-  const runId = moment.kind === 'items' ? moment.items[i].runId : moment.runId
-  const keys = moment.kind === 'items' ? [moment.items[i].key] : moment.keys.slice(0, 3)
-  const run = runs.find(r => r.id === runId)
-  const badges = keys.flatMap(k => badgeOf(k) ?? [])
+  const target = 'target' in step ? step.target : null, item = 'item' in step ? step.item : null, sum = 'sum' in step ? step.sum : null
+  const goal = target && targets.find(t => t.id === target.id)
+  const run = runs.find(r => r.id === (target ?? item ?? sum)?.runId)
+  const badges = (item ? [item.key] : sum ? sum.keys.slice(0, 3) : []).flatMap(k => badgeOf(k) ?? [])
   const size = Math.min(win.width, win.height) * 0.5
 
   // replace, not push: a page opened above a full-screen modal stays hidden behind it
   const see = () => {
-    if (moment.kind === 'items') {
-      const rest = moment.items.slice(i + 1)
-      if (rest.length) useNews.setState({ moment: { kind: 'items', items: rest } })   // shown when the user is back on the tabs
-      router.replace(`/achievements/${moment.items[i].key}`)
-    } else if (run) router.replace({ pathname: '/run/[id]', params: { id: run.id, to: 'achievements' } })
+    const rest = steps.slice(i + 1)   // shown when the user is back on the tabs
+    const items = rest.flatMap(x => ('item' in x ? [x.item] : [])), sums = rest.flatMap(x => ('sum' in x ? [x.sum] : []))
+    if (rest.length) useNews.setState({
+      targets: rest.flatMap(x => ('target' in x ? [x.target] : [])),
+      moment: items.length ? { kind: 'items', items } : sums[0] ?? null,
+    })
+    if (target) router.replace('/targets')
+    else if (item) router.replace(`/achievements/${item.key}`)
+    else if (run) router.replace({ pathname: '/run/[id]', params: { id: run.id, to: 'achievements' } })
     else router.replace('/achievements')
   }
-  const next = () => (moment.kind === 'items' && i + 1 < moment.items.length ? setI(i + 1) : close())
+  const next = () => (i + 1 < steps.length ? setI(i + 1) : close())
 
-  const title = item ? `New ${item.kind === 'new' ? 'badge' : 'best'}: ${badges[0]?.name}` : `You earned ${moment.kind === 'sum' ? moment.count : 0} achievements`
-  const button = item ? (badges[0]?.family === 'total' ? 'See the badge' : 'See the podium') : run ? 'See them on the run' : 'See all achievements'
+  const title = target ? 'Target reached' : item ? `New ${item.kind === 'new' ? 'badge' : 'best'}: ${badges[0]?.name}` : `You earned ${sum?.count ?? 0} achievements`
+  const button = target ? 'See your targets' : item ? (badges[0]?.family === 'total' ? 'See the badge' : 'See the podium') : run ? 'See them on the run' : 'See all achievements'
 
   return (
     <View style={[s.screen, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 }]}>
       <View style={s.mid}>
-        <View style={s.fan}>{badges.map(b => <Badge key={b.key} badge={b} size={item ? size : size * 0.55} />)}</View>
+        <View style={s.fan}>
+          {target && <Image source={require('../../assets/medal.png')} style={{ width: size, height: size }} />}
+          {badges.map(b => <Badge key={b.key} badge={b} size={item ? size : size * 0.55} />)}
+        </View>
         <Text style={s.title}>{title}</Text>
+        {target && goal && <Text style={s.value}>{nameOf(goal, units.dist, goal.kind === 'run' ? undefined : target.from)}</Text>}
         {item && byKey[item.key] && <Text style={s.value}>{momentText(byKey[item.key], units.dist)}</Text>}
         {run && <Text style={s.run}>{run.name} · {fmtDate(run.date)} · {fmtDistance(run.distanceKm, units.dist)}</Text>}
```

Modify `app/(tabs)/_layout.tsx`:

```diff
@@ -37,5 +37,5 @@ function useMoment() {
   const focused = useIsFocused();
   const router = useRouter();
-  const ready = useNews(s => s.moment !== null && !s.hold);
+  const ready = useNews(s => (s.moment !== null || s.targets.length > 0) && !s.hold);
   useEffect(() => {
     if (!focused || !ready) return;
```

- [ ] **Step 3: Run the checks**

Run: `node src/achievements/achievements.check.ts`
Expected: `achievements.check: all passed`

(`npx tsc --noEmit` reports the unknown `/targets` route only if typed routes are on; they are off here, so expect no errors.)

---

### Task 5: Screens

**Files:**
- Create: `src/components/TargetCard.tsx`, `app/targets/index.tsx`, `app/targets/edit.tsx`
- Modify: `src/components/ProgressBar.tsx`, `app/_layout.tsx`, `app/(tabs)/dashboard.tsx`, `app/(tabs)/more.tsx`

`assets/medal.png` is already in the repo and is never tinted.

- [ ] **Step 1: The card**

Modify `src/components/ProgressBar.tsx`:

```diff
@@ -1,10 +1,10 @@
-// Thin bar: how far `value` is towards `goal`. Used by the achievement badges (RA-37).
+// Thin bar: how far `value` is towards `goal`. Used by the achievement badges (RA-37) and targets (RA-23).
 import { StyleSheet, View } from 'react-native'
 import { colors } from '../utils/tokens'
 
-export function ProgressBar({ value, goal, color, height = 4 }: { value: number; goal: number; color: string; height?: number }) {
+export function ProgressBar({ value, goal, color, height = 4, track }: { value: number; goal: number; color: string; height?: number; track?: string }) {
   const pct = Math.min(100, Math.max(0, (value / goal) * 100))
   return (
-    <View style={[s.track, { height, borderRadius: height / 2 }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.floor(pct) }}>
+    <View style={[s.track, { height, borderRadius: height / 2 }, track != null && { backgroundColor: track }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.floor(pct) }}>
       <View style={{ width: `${pct}%`, height, borderRadius: height / 2, backgroundColor: color }} />
     </View>
```

Create `src/components/TargetCard.tsx`:

```tsx
// RA-23: the main target (lime; lavender once reached) and a small row for the others. Dashboard + Targets screen.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { Standing } from '../targets/targets'
import { eyebrow, leftText, progressOf, titleOf } from '../targets/words'
import { fmtDate } from '../utils/format'
import { colors, fonts } from '../utils/tokens'
import type { DistUnit } from '../utils/units'
import { ProgressBar } from './ProgressBar'

export function TargetHero({ s: x, unit, onPress }: { s: Standing; unit: DistUnit; onPress: () => void }) {
  const p = progressOf(x, unit)
  const total = x.target.kind !== 'run'   // "68 / 100 km" says it all; a one-run target needs its name
  const foot = [p.pct != null ? `${p.pct}%` : '', p.rest].filter(Boolean).join(' · ')
  return (
    <TouchableOpacity style={[s.hero, x.now && { backgroundColor: colors.accent }]} activeOpacity={0.85} onPress={onPress}>
      <View style={s.between}>
        <Text style={s.eyebrow}>{eyebrow(x)}</Text>
        {x.now ? <View style={s.pill}><Text style={s.pillText}>✓ Reached</Text></View> : <Text style={s.small}>{leftText(x)}</Text>}
      </View>
      {!total && <Text style={s.name}>{titleOf(x, unit)}</Text>}
      <Text style={total ? s.big : s.mid}>{p.big}</Text>
      {p.pct != null && <ProgressBar value={p.pct} goal={100} color={colors.ink} height={8} track="rgba(29,23,44,0.14)" />}
      {x.now ? <Text style={s.small}>Reached on {fmtDate(x.now.date)}</Text> : !!foot && <Text style={s.small}>{foot}</Text>}
    </TouchableOpacity>
  )
}

export function TargetRow({ s: x, unit }: { s: Standing; unit: DistUnit }) {
  const p = progressOf(x, unit)
  return (
    <View style={{ gap: 6 }}>
      <View style={s.between}>
        <Text style={s.rowName} numberOfLines={1}>{titleOf(x, unit)}</Text>
        <Text style={[s.rowValue, x.now && { color: colors.lime }]}>{x.now ? '✓ Reached' : p.big}</Text>
      </View>
      {p.pct != null && <ProgressBar value={p.pct} goal={100} color={colors.accent} />}
    </View>
  )
}

const s = StyleSheet.create({
  between:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  hero:     { backgroundColor: colors.lime, borderRadius: 22, padding: 18, gap: 8 },
  eyebrow:  { fontFamily: fonts.body, fontSize: 10, fontWeight: '600', color: colors.ink },
  name:     { fontFamily: fonts.body, fontSize: 19, fontWeight: '700', color: colors.ink },
  big:      { fontFamily: fonts.mono, fontSize: 26, fontWeight: '600', color: colors.ink },
  mid:      { fontFamily: fonts.mono, fontSize: 16, fontWeight: '600', color: colors.ink },
  small:    { fontFamily: fonts.body, fontSize: 11, fontWeight: '500', color: colors.ink },
  pill:     { backgroundColor: colors.ink, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: fonts.body, fontSize: 11, fontWeight: '700', color: colors.accent },
  rowName:  { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  rowValue: { fontFamily: fonts.mono, fontSize: 12, color: colors.textSecondary },
})
```

- [ ] **Step 2: Targets screen**

In the Reached list ✕ only shows on targets that are over. A running one is stopped first, from its card, so removing medals can't silently remove a live target.

Create `app/targets/index.tsx`:

```tsx
// RA-23: every target. Running (main first) · Date passed · Reached with its medals. Spec: 2026-12-15-personal-targets-design.md
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TargetRow } from '../../src/components/TargetCard'
import { useUnits } from '../../src/store/useProfileStore'
import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
import type { Standing } from '../../src/targets/targets'
import { leftText, medalText, progressOf, titleOf } from '../../src/targets/words'
import { fmtDate } from '../../src/utils/format'
import { buttons, colors, fonts } from '../../src/utils/tokens'

export default function Targets() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { dist: u } = useUnits()
  const list = useTargets()
  const { stop, remove, retry, makeMain } = useTargetStore.getState()

  const running = list.filter(x => x.state === 'running'), passed = list.filter(x => x.state === 'passed')
  const last = (x: Standing) => x.medals[x.medals.length - 1]
  const reached = list.filter(x => x.medals.length > 0).sort((a, b) => last(b).date.localeCompare(last(a).date))

  const edit = (id?: string) => router.push({ pathname: '/targets/edit', params: id ? { id } : {} })
  const confirmStop = (x: Standing) => Alert.alert('Stop this target?',
    x.medals.length ? 'Its medals stay in the Reached list.' : 'It was not reached yet, so it will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop', style: 'destructive', onPress: () => stop(x.target.id) },
    ])
  const confirmRemove = (x: Standing) => Alert.alert(`Remove "${titleOf(x, u)}"?`, x.medals.length ? 'Its medals are removed too.' : undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => remove(x.target.id) },
  ])
  const menu = (x: Standing, main: boolean) => Alert.alert(titleOf(x, u), undefined, [
    { text: 'Edit', onPress: () => edit(x.target.id) },
    ...(main ? [] : [{ text: 'Make main', onPress: () => makeMain(x.target.id) }]),
    { text: 'Stop', style: 'destructive' as const, onPress: () => confirmStop(x) },
    { text: 'Cancel', style: 'cancel' as const },
  ])
  const openMedal = (x: Standing) => {
    const m = last(x)
    if (x.target.kind === 'run') router.push(`/run/${m.runId}`)
    else router.push({ pathname: '/achievements/runs', params: { from: m.from, to: m.to } })
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
        <Text style={s.iconText}>‹</Text>
      </TouchableOpacity>
      <View style={s.head}>
        <Text style={s.title}>Targets</Text>
        <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => edit()}>
          <Text style={buttons.primaryText}>New target</Text>
        </TouchableOpacity>
      </View>

      {list.length === 0 && <Text style={s.empty}>Set a target and your runs fill it in by themselves.</Text>}

      {running.map((x, i) => (
        <TouchableOpacity key={x.target.id} style={[s.card, i === 0 && { borderColor: colors.lime }]} activeOpacity={0.8} onPress={() => menu(x, i === 0)}>
          <TargetRow s={x} unit={u} />
          <View style={s.between}>
            <Text style={s.small}>{x.now ? `Reached on ${fmtDate(x.now.date)}` : progressOf(x, u).rest}</Text>
            <Text style={s.small}>{[i === 0 ? 'Main' : '', x.target.repeats ? 'Repeats' : '', leftText(x)].filter(Boolean).join(' · ')}</Text>
          </View>
        </TouchableOpacity>
      ))}

      {passed.length > 0 && <Text style={s.section}>Date passed</Text>}
      {passed.map(x => (
        <View key={x.target.id} style={s.card}>
          <TargetRow s={x} unit={u} />
          <View style={s.actions}>
            <TouchableOpacity style={buttons.outline} onPress={() => (x.target.kind === 'run' ? edit(x.target.id) : retry(x.target.id))}>
              <Text style={buttons.outlineText}>{x.target.kind === 'run' ? 'New date' : 'Try again'}</Text>
            </TouchableOpacity>
            <TouchableOpacity hitSlop={10} onPress={() => confirmRemove(x)}><Text style={s.remove}>Remove</Text></TouchableOpacity>
          </View>
        </View>
      ))}

      {reached.length > 0 && <Text style={s.section}>Reached</Text>}
      {reached.map(x => (
        <TouchableOpacity key={x.target.id} style={[s.card, s.medalRow]} activeOpacity={0.8} onPress={() => openMedal(x)}>
          <Image source={require('../../assets/medal.png')} style={s.medal} />
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{titleOf(x, u)}</Text>
            <Text style={s.small}>{medalText(x)}</Text>
          </View>
          {x.target.repeats && <Text style={s.times}>{x.medals.length}×</Text>}
          {/* a running one is stopped first, from its card above */}
          {x.state === 'done' && (
            <TouchableOpacity hitSlop={10} onPress={() => confirmRemove(x)} accessibilityLabel={`Remove ${titleOf(x, u)}`}>
              <Text style={s.x}>✕</Text>
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      ))}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, gap: 10 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  head:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 4 },
  title:    { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },
  empty:    { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary, textAlign: 'center', paddingVertical: 24 },
  section:  { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginTop: 14 },
  card:     { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderDefault, borderRadius: 18, padding: 14, gap: 8 },
  between:  { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  small:    { fontFamily: fonts.body, fontSize: 11, color: colors.textDim },
  actions:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  remove:   { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
  medalRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  medal:    { width: 34, height: 34 },
  name:     { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  times:    { fontFamily: fonts.mono, fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  x:        { fontSize: 14, color: colors.textGhost },
})
```

- [ ] **Step 3: New / Edit target**

"New date" on a passed one-run target opens this screen.

Create `app/targets/edit.tsx`:

```tsx
// RA-23 New / Edit target: suggestions (new only) fill the form; Save creates or changes the target.
import { useMemo, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import DateTimePicker from '@react-native-community/datetimepicker'
import { BEST_KM } from '../../src/healthkit/bests'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
import { BLANK, distField, toForm, toGoal, type Form } from '../../src/targets/form'
import { suggestions } from '../../src/targets/suggest'
import { problem, standing, startAfterEdit } from '../../src/targets/targets'
import { meaning, nameOf } from '../../src/targets/words'
import { fmtDateFull } from '../../src/utils/format'
import { isoDate } from '../../src/utils/profile'
import { buttons, colors, fonts } from '../../src/utils/tokens'

const RACES = [['5K', BEST_KM['5']], ['10K', BEST_KM['10']], ['Half', BEST_KM['21']], ['Marathon', BEST_KM['42']]] as const

function Pills<T extends string>({ items, value, onPick }: { items: readonly (readonly [label: string, value: T])[]; value: T | null; onPick: (v: T) => void }) {
  return (
    <View style={s.pills}>
      {items.map(([label, v]) => (
        <TouchableOpacity key={v} style={[s.pill, v === value && s.pillOn]} onPress={() => onPick(v)} accessibilityState={{ selected: v === value }}>
          <Text style={[s.pillText, v === value && { color: colors.ink }]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

export default function EditTarget() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { dist: u, weekStart } = useUnits()
  const runs = useRunStore(x => x.runs)
  const list = useTargets()
  const existing = list.find(x => x.target.id === id)
  const { add, change } = useTargetStore.getState()
  const today = isoDate(new Date())

  const [f, setF] = useState<Form>(() => (existing ? toForm(existing.target, u) : BLANK))
  const [showDate, setShowDate] = useState(false)
  const put = (patch: Partial<Form>) => setF(old => ({ ...old, ...patch }))
  const ideas = useMemo(() => (id ? [] : suggestions(runs, list.filter(x => x.state === 'running').map(x => x.target), weekStart, today, u)),
    [id, runs, list, weekStart, today, u])

  const goal = toGoal(f, u)
  const wrong = typeof goal === 'string' ? goal : problem(goal, today)
  // what it would mean today: the same maths as the saved target
  const line = typeof goal === 'string' || wrong ? '' : meaning(standing({
    ...goal, id: '', starts_on: existing && !existing.medals.length ? startAfterEdit(existing.target, goal, today) : today, ended_on: null, position: 0, celebrated_on: null,
  }, runs, weekStart, today), u)

  const save = () => {
    if (typeof goal === 'string' || wrong) return Alert.alert(wrong ?? '')
    if (existing) change(existing.target.id, goal)
    else add(goal)
    router.back()
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={s.head}>
        <Text style={s.title}>{id ? 'Edit target' : 'New target'}</Text>
        <TouchableOpacity style={buttons.outline} onPress={() => router.back()}><Text style={buttons.outlineText}>Cancel</Text></TouchableOpacity>
        <TouchableOpacity style={buttons.primary} onPress={save}><Text style={buttons.primaryText}>Save</Text></TouchableOpacity>
      </View>

      {existing && existing.medals.length > 0 && <Text style={s.hint}>You reached this target before. Saving starts a new one; the old one keeps its medals.</Text>}

      {ideas.length > 0 && <Text style={s.label}>Suggested for you</Text>}
      {ideas.map(x => (
        <TouchableOpacity key={nameOf(x.goal, u)} style={s.idea} activeOpacity={0.8} onPress={() => setF(toForm(x.goal, u))}>
          <View style={{ flex: 1 }}>
            <Text style={s.ideaName}>{nameOf(x.goal, u)}</Text>
            <Text style={s.hint}>{x.why}</Text>
          </View>
          <Text style={s.plus}>+</Text>
        </TouchableOpacity>
      ))}

      <Text style={s.label}>{ideas.length ? 'Or build your own' : 'Kind'}</Text>
      <Pills items={[['Distance', 'km'], ['Runs', 'runs'], ['One run', 'run']] as const} value={f.kind} onPick={kind => put({ kind })} />

      {f.kind === 'runs' ? (
        <>
          <Text style={s.label}>Number of runs</Text>
          <TextInput style={s.input} value={f.runs} onChangeText={runs => put({ runs })} keyboardType="number-pad" placeholder="4" placeholderTextColor={colors.textGhost} />
        </>
      ) : (
        <>
          <Text style={s.label}>{f.kind === 'run' ? 'Distance (optional with a time)' : 'Distance'}</Text>
          {f.kind === 'run' && (
            <Pills items={RACES.map(([label]) => [label, label] as const)} value={RACES.find(([, km]) => f.exact?.km === km && f.exact.text === f.dist)?.[0] ?? null}
              onPick={label => put(distField(RACES.find(r => r[0] === label)![1], u))} />
          )}
          <View style={s.input}>
            <TextInput style={s.field} value={f.dist} onChangeText={dist => put({ dist })} keyboardType="decimal-pad"
              placeholder={f.kind === 'run' ? '18' : '100'} placeholderTextColor={colors.textGhost} />
            <Text style={s.unit}>{u}</Text>
          </View>
        </>
      )}

      {f.kind === 'run' ? (
        <>
          <Text style={s.label}>Time (optional with a distance)</Text>
          <TextInput style={s.input} value={f.time} onChangeText={time => put({ time })} keyboardType="numbers-and-punctuation"
            placeholder="25:00, or 90 for minutes" placeholderTextColor={colors.textGhost} />
          <Text style={s.label}>By (optional)</Text>
          <View style={s.input}>
            <TouchableOpacity style={{ flex: 1 }} onPress={() => { if (!f.due) put({ due: today }); setShowDate(v => !v) }}>
              <Text style={[s.value, !f.due && { color: colors.textGhost }]}>{f.due ? fmtDateFull(f.due) : 'No date'}</Text>
            </TouchableOpacity>
            {f.due && (
              <TouchableOpacity hitSlop={10} onPress={() => { put({ due: null }); setShowDate(false) }} accessibilityLabel="Remove the date">
                <Text style={s.unit}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          {showDate && f.due && (
            <DateTimePicker mode="date" display="spinner" themeVariant="dark" minimumDate={new Date()}
              value={new Date(`${f.due < today ? today : f.due}T12:00:00`)} onChange={(_, d) => { if (d) put({ due: isoDate(d) }) }} />
          )}
        </>
      ) : (
        <>
          <Text style={s.label}>Period</Text>
          <Pills items={[['Week', 'week'], ['Month', 'month'], ['Year', 'year']] as const} value={f.period} onPick={period => put({ period })} />
          <Text style={s.label}>How often</Text>
          <Pills items={[[`Once, this ${f.period}`, 'once'], [`Repeat every ${f.period}`, 'repeat']] as const} value={f.repeats ? 'repeat' : 'once'}
            onPick={v => put({ repeats: v === 'repeat' })} />
        </>
      )}

      {!!line && <Text style={[s.hint, { marginTop: 16 }]}>{line}</Text>}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 60 },
  head:     { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  title:    { flex: 1, fontFamily: fonts.body, fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  label:    { fontFamily: fonts.body, fontSize: 11, color: colors.textMuted, marginTop: 16, marginBottom: 6, marginLeft: 4 },
  hint:     { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },
  idea:     { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderDefault,
              borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 },
  ideaName: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  plus:     { fontSize: 20, color: colors.lime },
  pills:    { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  pill:     { borderWidth: 1, borderColor: colors.borderFocus, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn:   { backgroundColor: colors.accent, borderColor: colors.accent },
  pillText: { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  input:    { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.borderStrong,
              borderRadius: 12, paddingHorizontal: 12, minHeight: 44, fontFamily: fonts.mono, fontSize: 15, color: colors.textPrimary },
  field:    { flex: 1, minHeight: 42, fontFamily: fonts.mono, fontSize: 15, color: colors.textPrimary },
  value:    { fontFamily: fonts.body, fontSize: 15, color: colors.textPrimary },
  unit:     { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary },
})
```

- [ ] **Step 4: Routes, Dashboard, More**

Modify `app/_layout.tsx`:

```diff
@@ -54,4 +54,6 @@ export default function RootLayout() {
           <Stack.Screen name="achievements/runs" />
           <Stack.Screen name="achievements/new" options={{ presentation: 'fullScreenModal' }} />
+          <Stack.Screen name="targets/index" />
+          <Stack.Screen name="targets/edit" options={{ presentation: 'modal' }} />
           <Stack.Screen name="shoes/index" />
           <Stack.Screen name="shoes/edit" options={{ presentation: 'modal' }} />
```

Modify `app/(tabs)/dashboard.tsx`:

```diff
@@ -5,4 +5,5 @@ import { SafeAreaView } from 'react-native-safe-area-context'
 import { RunCard } from '../../src/components/RunCard'
 import { matchesType, pickRunType, pickType, typeLabel } from '../../src/components/RunPickerList'
+import { TargetHero, TargetRow } from '../../src/components/TargetCard'
 import { useUnits, useZoneStarts } from '../../src/store/useProfileStore'
 import { useRunStore } from '../../src/store/useRunStore'
@@ -11,4 +12,5 @@ import { suggestType } from '../../src/autotype/suggest'
 import { cardLevel, displayName, shoeDistance, shoeKmText } from '../../src/shoes/shoes'
 import { useShoeStore } from '../../src/store/useShoeStore'
+import { useTargets } from '../../src/store/useTargetStore'
 import { useEffectiveSubTypes } from '../../src/subtypes/useSubTypes'
 import { blockLabels, defaultFor, detect, isFartlek, label, subProblem } from '../../src/subtypes/subtypes'
@@ -258,4 +260,25 @@ function RecentRuns({ router }: { router: ReturnType<typeof useRouter> }) {
 }
 
+// ─── Targets (RA-23) ──────────────────────────────────────────────────────────
+// The main target big, up to 2 more as rows. Nothing without a running target.
+
+function TargetCards({ router }: { router: ReturnType<typeof useRouter> }) {
+  const [main, ...more] = useTargets().filter(t => t.state === 'running')
+  const { dist } = useUnits()
+  if (!main) return null
+  const open = () => router.push('/targets')
+  return (
+    <View style={{ gap: 10 }}>
+      <TargetHero s={main} unit={dist} onPress={open} />
+      {more.length > 0 && (
+        <TouchableOpacity style={s.targets} activeOpacity={0.8} onPress={open}>
+          {more.slice(0, 2).map(t => <TargetRow key={t.target.id} s={t} unit={dist} />)}
+          <Text style={s.targetsAll}>All {more.length + 1} targets ›</Text>
+        </TouchableOpacity>
+      )}
+    </View>
+  )
+}
+
 // ─── New run card (RA-39) ─────────────────────────────────────────────────────
 // Runs that started after signup wait here until the user answers (a type or Unclassified).
@@ -433,4 +456,5 @@ export default function Dashboard() {
     <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
       <ScrollView contentContainerStyle={s.content}>
+        <TargetCards router={router} />
         <NewRunCard router={router} />
         <ShoeAlertCards router={router} />
@@ -446,4 +470,7 @@ export default function Dashboard() {
 
 const s = StyleSheet.create({
+  // Targets (RA-23)
+  targets:        { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderDefault, borderRadius: 18, padding: 14, gap: 14 },
+  targetsAll:     { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.textPrimary, textAlign: 'right' },
   // Shoe alert (RA-8)
   shoeAlert:      { backgroundColor: '#3a2414', borderWidth: 1, borderColor: colors.iconOrange, borderRadius: 18, padding: 14, gap: 4 },
```

Modify `app/(tabs)/more.tsx`:

```diff
@@ -10,4 +10,5 @@ import { syncNow } from '../../src/db/sync'
 import { needsHealthPrompt } from '../../src/healthkit/permissions'
 import { useProfileStore, useUnits } from '../../src/store/useProfileStore'
+import { useTargets } from '../../src/store/useTargetStore'
 import { colors, fonts } from '../../src/utils/tokens'
 
@@ -17,4 +18,5 @@ export default function More() {
   const units = useUnits()
   const { earnedCount, list } = useAchievements()
+  const running = useTargets().filter(t => t.state === 'running').length
   const name = [profile?.first_name, profile?.last_name].map(n => n?.trim()).filter(Boolean).join(' ')
   const initials = [profile?.first_name, profile?.last_name].map(n => n?.trim()[0] ?? '').join('').toUpperCase()
@@ -85,4 +87,6 @@ export default function More() {
           <Row label="Achievements" icon={require('../../assets/badges/trophy.png')} value={`${earnedCount} of ${list.length}`}
             onPress={() => router.push('/achievements')} />
+          <Row label="Targets" icon={require('../../assets/medal.png')} keepColors value={running ? `${running} running` : 'None'}
+            onPress={() => router.push('/targets')} />
         </Group>
```

- [ ] **Step 5: Full check**

Run: `npx tsc --noEmit`, the three self-checks, then `npx expo export --platform ios --output-dir dist`
Expected: no errors, all passed, `Exported: dist` (`dist` is git-ignored)

---

### Task 6: Docs

**Files:** Modify `architecture.md`, `CLAUDE.md`, `FRONTEND_SPEC.md`, `docs/HANDOFF.md`

- [ ] **Step 1: `architecture.md`**, new section "Personal targets" after Achievements:

```markdown
## Personal targets (RA-23)

- **Stored:** only what the user set, in the synced `targets` table (SQLite v14). Progress, reached periods and medals are computed from the runs by `standing()`, so deleting or editing a run corrects them.
- **Kinds:** `km` and `runs` = a total per calendar week / month / year, Once or Repeat, counting the whole period. `run` = one run with a distance, a time or both, from the day it was made, with an optional last day.
- **Timed distance:** fastest stretch anywhere in a run, `timeForKm()` in `src/achievements/badges.ts`: measured `bests` for badge distances (± 10 m), km splits for others.
- **States:** running (on the Dashboard; a reached one-run target stays 7 days) · passed (time ran out) · done (over, only medals left).
- **Edit:** a target that was ever reached is stopped (`ended_on`) and replaced, so old medals keep their amount. `deleted` is a flag, because a pull can't report a missing row.
- **Moment:** reached targets wait in `useNews.targets` and open before the badge moment. `celebrated_on` is the date of the celebrated run; it follows the account.
- **Order:** `position`, lowest = main target.
```

- [ ] **Step 2: `CLAUDE.md`**, one bullet after Achievements in Stack:

```markdown
- **Targets (RA-23)** — `src/targets/` pure (self-check `node src/targets/targets.check.ts`): distance / runs per period (Once or Repeat) and one-run targets; only the target is stored (`targets` table), progress and medals are computed by `standing()`. Change them only through `useTargetStore`; screens use `useTargets()`. Reached targets join the full-screen moment (`useNews.targets`). `assets/medal.png` is never tinted. The word is "target", never "goal". See `architecture.md` → Personal targets.
```

- [ ] **Step 3: `FRONTEND_SPEC.md`**, new section "Targets (RA-23)":

```markdown
## Targets (RA-23)

- **Dashboard, main target:** top card, radius 22, padding 18, gap 8. Lime with ink text; once reached lavender (`accent`) with an ink "✓ Reached" pill. Eyebrow 10 / 600, days left 11; totals mono 26 / 600; a one-run target shows its name 19 / 700 and mono 16; bar 8 px ink on ink 14%. A timed distance has no bar.
- **Dashboard, others:** one `bgSurface` card, radius 18, up to 2 rows (name 14 / 600, value mono 12, bar 4 px lavender) and "All N targets ›". Nothing without a running target.
- **Targets screen** (`app/targets/index`): cards `bgSurface` radius 18, main one with a lime outline; sections Date passed and Reached; medal 34 px, "3×" mono 15.
- **New / Edit target** (`app/targets/edit`, modal): header as Edit shoe; suggestion rows radius 14 with a lime +; choice pills radius 14, selected = lavender fill with ink text; fields as Edit shoe.
- **Full-screen moment:** `assets/medal.png` at half the short screen side, in its own colours.
- The Dashboard can show two lime cards (target, Last 30 days). Bar checks this on device.
```

- [ ] **Step 4: `docs/HANDOFF.md`**: take RA-23 out of the open-tasks table; add a section "RA-23 Personal targets — `feature/personal-targets`" with the decisions (three kinds, Once / Repeat, optional date, layout A, suggestions from the user's runs, medals on the Targets screen), the migration to run first, what Bar tested and anything left open. Add `assets/medal.png` to the licence note under RA-33.

---

### Task 7: Device test and commits

- [ ] **Step 1: Bar runs `supabase/migrations/2026-12-15-targets.sql`** in the Supabase SQL Editor, **before** opening the new code.

- [ ] **Step 2: Start the app:** `npx expo start --dev-client`

- [ ] **Step 3: Test on the phone**
  - New target: each suggestion fills the form; save one of each kind.
  - Dashboard: main card and rows; Make main; two lime cards, too much or fine?
  - A monthly target below what you already ran: Reached at once, no full-screen moment.
  - A Once target, a one-run target with a date, a timed 5K: texts and days left.
  - A real run that reaches a target: one full-screen moment, not again after a restart.
  - Edit a reached target: the old medal stays, a new target appears. Stop, Remove.
  - Log out and in: the targets come back. Miles in Preferences: names and amounts.

- [ ] **Step 4: Show Bar the commit split, wait for his OK, then commit**

| Message | Files |
|---|---|
| `docs: personal targets plan (RA-23)` | this plan |
| `feat: target progress, medals, suggestions and texts (RA-23)` | `src/targets/`, `src/achievements/badges.ts` |
| `feat: synced targets table and store (RA-23)` | `supabase/`, `src/db/`, `src/store/` |
| `feat: targets on the Dashboard, Targets screens and full-screen moment (RA-23)` | `app/`, `src/components/`, `src/achievements/news.ts`, `src/achievements/useAchievements.ts` |
| `docs: personal targets in architecture, frontend spec and handoff (RA-23)` | the four docs |

No push until Bar says so. The PR description comes last.
