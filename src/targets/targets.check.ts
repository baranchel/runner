// Run: node src/targets/targets.check.ts
import type { Run } from '../types/index.ts'
import { BLANK, distField, parseTime, toForm, toGoal } from './form.ts'
import { suggestions } from './suggest.ts'
import { coachCanEdit, coachChange, coachState, isActive, newMedal, problem, reachedList, standing, standings, startAfterEdit, wasReached, type Goal, type TargetRow } from './targets.ts'
import { coachText, eyebrow, leftText, meaning, medalName, medalText, nameOf, progressOf, setByText, titleOf } from './words.ts'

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
eq([eyebrow(s), leftText(s), titleOf(s, 'km'), meaning(s, 'km')], ['December target', '16 days left', '100 km a month', 'So far this month: 68 km'], 'card texts')
const hit = run('2026-12-24', 32)
s = at(month, [...dec, hit, run('2026-12-26', 10)], '2026-12-27')
eq(s.now, { date: '2026-12-24', runId: hit.id, from: '2026-12-01', to: '2026-12-31' }, 'reached by the run that gets there, exactly on the target')
eq([s.state, isActive(s)], ['running', false], 'reached: no longer active, waits until the month ends')
eq([isActive(at(month, dec, '2026-12-15')), isActive(at(month, [...dec, hit], '2027-01-01'))], [true, true], 'active before it is reached, and again in the next month')
eq(at(month, [...dec, run('2026-12-24', 31.96)], '2026-12-27').now, null, '40 m short is not reached')
eq(progressOf(at(month, [...dec, run('2026-12-24', 31.96)], '2026-12-27'), 'km').big, '99.9 / 100 km', 'never rounded up to the target')

// repeats: a gap, a new year
const rep = [...dec, hit, run('2027-01-05', 60), run('2027-02-03', 100)]
s = at(month, rep, '2027-02-10')
eq(s.medals.map(m => m.from), ['2026-12-01', '2027-02-01'], 'December and February, not January')
const lines = (list: typeof s[]) => reachedList(list).map(x => [medalName(x.s.target, x.medal, 'km'), medalText(x), x.last, x.back])
eq(lines([s]), [['100 km in February', 'on Feb 3, 2027 · Back on Mar 1', true, '2027-03-01'], ['100 km in December', 'on Dec 24, 2026', false, null]], 'one entry per month, newest first; the newest one waits')
eq(lines([at(month, rep, '2027-03-01')]).map(x => x[3]), [null, null], 'active again: nothing waits')
eq(lines([at({ ...month, ended_on: '2027-02-05' }, rep, '2027-02-10')]).map(x => x[3]), [null, null], 'stopped: nothing waits')
s = at(month, rep, '2027-03-01')
eq([s.state, s.value, s.now], ['running', 0, null], 'starts again at 0')

// once
const once = T({ goal_km: 100, repeats: false })
eq(titleOf(at(once, dec, '2026-12-15'), 'km'), '100 km in December', 'Once names its month')
eq(at(once, dec, '2026-12-31').state, 'running', 'last day')
eq(at(once, dec, '2027-01-01').state, 'passed', 'month over, not reached')
eq([at(once, [...dec, hit], '2026-12-24').state, at(once, [...dec, hit], '2027-01-01').state], ['done', 'done'], 'reached: finished the same day')
eq(at(once, rep, '2027-02-10').medals.length, 1, 'later months do not count')

// weeks: first weekday, New Year; year
const wk = T({ kind: 'runs', period: 'week', goal_runs: 3, starts_on: '2026-12-28' })
const ny = [run('2026-12-27', 5), run('2026-12-30', 5), run('2027-01-02', 5), run('2027-01-03', 5)]
eq([at(wk, ny, '2027-01-03').value, at(wk, ny, '2027-01-03').now?.date], [3, '2027-01-03'], 'Monday week over New Year')
eq([at(wk, ny, '2027-01-02', 0).value, at(wk, ny, '2027-01-02', 0).now?.date], [3, '2027-01-02'], 'Sunday week')
eq(progressOf(at(wk, ny.slice(0, 2), '2027-01-01'), 'km'), { big: '1 / 3 runs', rest: '2 to go', pct: 33 }, 'runs')
eq([nameOf(wk, 'km'), nameOf(wk, 'km', '2026-12-28'), leftText(at(wk, ny, '2027-01-03'))], ['3 runs a week', '3 runs in the week of Dec 28', 'Last day'], 'week names')
const yr = T({ period: 'year', goal_km: 1000 })
eq([at(yr, dec, '2026-12-15').value, at(yr, dec, '2026-12-15').to, eyebrow(at(yr, dec, '2026-12-15'))], [568, '2026-12-31', '2026 target'], 'year')

// ─── one run ─────────────────────────────────────────────────────────────────
const far = one({ goal_km: 18 })
eq(at(far, [run('2026-12-14', 20)], '2026-12-16').now, null, 'only runs from the day it was made')
eq(at(far, [run('2026-12-15', 18)], '2026-12-16').now?.date, '2026-12-15', 'that day counts')
s = at(far, [run('2026-12-16', 12)], '2026-12-17')
eq(progressOf(s, 'km'), { big: '12 / 18 km', rest: '6 km to go', pct: 66 }, 'longest so far')
const reached = [run('2026-12-20', 19)]
eq([at(far, reached, '2026-12-20').state, isActive(at(far, reached, '2026-12-20'))], ['done', false], 'one run: finished the day it is reached')
eq(isActive(at(far, [], '2026-12-20')), true, 'the run that reached it is deleted: active again')
eq(lines([at(far, reached, '2027-02-10'), at(month, rep, '2027-02-10')]).map(x => x[0]), ['100 km in February', '100 km in December', 'Run 18 km'], 'several targets: by date')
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

// ─── coach targets (RA-54) ───────────────────────────────────────────────────
const coached = T({ goal_km: 60, set_by: 'c' }), today = '2026-12-15'
const view = (t: TargetRow, runs: Run[], on = today) => { const x = at(t, runs, on); return [coachState(x), coachCanEdit(x), coachText(x, 'Noa')] }
eq(view(T({ goal_km: 100 }), dec), ['running', true, '16 days left'], 'coach: running')
eq(view(coached, dec), ['waiting', true, 'Reached on Dec 10 · Back on Jan 1'], 'coach: reached, waits for January')
eq(view(coached, dec, '2027-01-02'), ['running', true, 'Reached once · 29 days left'], 'coach: again, with its count')
eq(view(T({ goal_km: 60, repeats: false }), dec), ['done', false, 'Reached on Dec 10'], 'coach: reached for good, only Remove')
eq(view(T({ goal_km: 100, repeats: false }), dec, '2027-01-02'), ['passed', true, 'Date passed'], 'coach: too late')
eq([view(T({ goal_km: 60, deleted: true }), dec), view(T({ goal_km: 60, ended_on: today }), dec)], Array(2).fill(['removed', false, 'Removed by Noa']), 'coach: removed by the trainee')
const who = [{ id: 'c', name: 'Dana Katz' }]
eq([setByText(coached, who), setByText(coached, []), setByText(coached, who, 'Set by'), setByText(month, who)], ['From Dana', 'From your coach', 'Set by Dana', null], 'who set it')
const goal90 = G({ kind: 'km', period: 'month', repeats: true, goal_km: 90 }), goal50 = { ...goal90, goal_km: 50 }
const save = (list: TargetRow[], g: Goal, editing?: string) => { const c = coachChange(list, dec, g, { id: 'new', editing }, 1, today); return c && [c.target.id, c.target.goal_km, c.target.starts_on, c.target.celebrated_on, c.replaces] }
eq(save([], goal90), ['new', 90, today, null, null], 'a new one')
eq(save([], goal50), ['new', 50, today, '2026-12-10', null], 'reached already: no moment')
const before = T({ id: 'a', goal_km: 100, starts_on: '2026-12-01' })
eq(save([before], goal90, 'a'), ['a', 90, today, null, null], 'never reached: changed in place')
eq(save([{ ...before, goal_km: 60 }], goal90, 'a'), ['new', 90, today, null, 'a'], 'reached before: replaced')
eq(save([{ ...before, celebrated_on: '2026-12-10' }], goal90, 'a'), ['new', 90, today, null, 'a'], 'celebrated on the trainee\'s phone only: replaced too')
const edge = [run('2026-12-13', 25), run('2026-12-15', 16)], week40 = T({ period: 'week', goal_km: 40, starts_on: '2026-12-13' })   // a Sunday and a Tuesday
eq([at(week40, edge, today, 0).medals.length, at(week40, edge, today, 1).medals.length], [1, 0], 'other week starts, other result')
eq([wasReached(at(week40, edge, today, 1)), wasReached(at({ ...week40, celebrated_on: '2026-12-15' }, edge, today, 1))], [false, true], 'the celebration says it was reached')
eq(save([T({ id: 'new', goal_km: 50 })], goal90), ['new', 90, today, null, null], 'a retry changes the one that arrived, reached or not')
eq(save([T({ id: 'new', goal_km: 50 })], goal90, 'a'), ['new', 90, today, null, null], 'also when it replaced another')
eq([save([], goal90, 'a'), save([{ ...before, deleted: true }], goal90, 'a')], [null, null], "not the coach's any more")
eq(suggestions(usual, [], 1, today, 'km', 'Noa').map(x => x.why).filter((_, i) => i === 0 || i === 3), ['Noa usually runs 20 km a week', "Noa's best in a year is 25:40"], 'suggestions for a trainee')

console.log('targets.check: all passed')
