// Run: node src/achievements/achievements.check.ts
import type { Run } from '../types/index.ts'
import { achievements, BADGES, timeFor } from './badges.ts'
import { momentOf, newsOf, sameSeen, seenNow } from './news.ts'
import { momentText, periodText, progressText, runBadgeText, underText } from './words.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

// ─── badges ──────────────────────────────────────────────────────────────────
let n = 0
const run = (date: string, distanceKm: number, timeSec: number, more: Partial<Run> = {}): Run => ({
  id: `r${++n}`, healthkitUuid: '', typeId: null, name: 'Run', date, startedAt: `${date}T06:00:00.000Z`, distanceKm, timeSec,
  avgHr: null, maxHr: null, minHr: null, elevGain: null, cadence: null, strideM: null, calories: null, source: 'apple_health', notes: null,
  segments: null, splits: [], splitsMi: null, weather: null, hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...more,
})
eq(BADGES.length, 28, '28 badges')
eq(new Set(BADGES.map(b => b.key)).size, 28, 'unique keys')

// timeFor: measured → splits → whole run; edited → average pace
eq(timeFor(run('2026-01-01', 12, 4000, { bests: { '5': 1500, '10': 3200 } }), '5'), 1500, 'measured')
eq(timeFor(run('2026-01-01', 6, 1860, { splits: [360, 300, 300, 300, 300, 300].map((s, i) => ({ km: i + 1, timeSec: s, avgHr: null })) }), '5'), 1500, 'from splits')
eq(timeFor(run('2026-01-01', 5.02, 1500), '5'), 1500, 'no data, 5K run → its time')
eq(timeFor(run('2026-01-01', 8, 2400), '5'), null, 'no data, longer run → unknown')
eq(timeFor(run('2026-01-01', 10, 3000, { bests: { '5': 1200 }, edits: { distanceKm: 10 } }), '5'), 1500, 'edited → average pace')
eq(timeFor(run('2026-01-01', 10, 3000, { bests: { '5': 1200 }, edits: { name: 'x' } }), '5'), 1200, 'renamed only → still measured')

const b5 = (s: number) => ({ bests: { '5': s } })
const a = run('2026-03-02', 6, 2000, b5(1600)), b = run('2026-03-10', 6, 2000, b5(1500)), c = run('2026-04-01', 6, 2000, b5(1500)), d = run('2026-05-01', 7, 2500, b5(1700))
const A = achievements([d, b, a, c], 1, '2026-05-02')
eq(A.byKey.d5.podium.map(p => 'runId' in p && p.runId), [b.id, c.id, a.id], 'podium: fastest first, a tie keeps the earlier run first')
eq(A.byKey.d5.earned, { date: '2026-03-02', runId: a.id }, 'earned by the first 5K')
eq(A.byKey.d10.earned, null, '10K locked')
eq(A.byKey.longKm.podium[0], { value: 7, runId: d.id }, 'longest')
eq(A.byRun[a.id].find(x => x.badge.key === 'd5'), { badge: A.byKey.d5.badge, place: 3, earned: true, value: 1600 }, 'a run knows its place')
eq(achievements([], 1, '2026-05-02').earnedCount, 0, 'no runs')

// streaks: 2 runs a week over New Year; Mon 28 Dec 2026, 4 Jan, 11 Jan 2027
const wk = ['2026-12-28', '2027-01-03', '2027-01-04', '2027-01-06', '2027-01-12', '2027-01-13'].map(x => run(x, 3, 1000))
const S = (runs: Run[], ws: 0 | 1, today: string, key: string) => achievements(runs, ws, today).byKey[key]
eq(S(wk, 1, '2027-01-13', 'w2').value, 3, 'streak across New Year')
eq(S(wk, 0, '2027-01-13', 'w2').value, 2, 'Sunday weeks split them differently')
eq(S(wk, 1, '2027-01-18', 'w2').current, 3, 'the unfinished week breaks nothing')
eq(S(wk, 1, '2027-01-25', 'w2').current, 0, 'a full week without 2 runs ends it')
eq(S(wk, 1, '2027-01-25', 'w2').value, 3, 'the longest stays')
eq(S(wk, 1, '2027-01-13', 'w2').earned?.runId, wk[1].id, 'earned by the second run of that week')
eq(S(wk, 1, '2027-01-13', 'w3').earned, null, 'level 3 locked')
const gap = ['2026-03-02', '2026-03-09', '2026-03-23', '2026-03-30', '2026-04-06'].map(x => run(x, 3, 1000))
eq(S(gap, 1, '2026-06-01', 'w1').podium, [{ value: 3, from: '2026-03-23', to: '2026-04-12' }, { value: 2, from: '2026-03-02', to: '2026-03-15' }], 'separate streaks on the podium')
const months = ['11', '12', '01'].flatMap((m, i) => Array.from({ length: 8 }, (_, k) => run(`${i < 2 ? 2026 : 2027}-${m}-${String(k + 1).padStart(2, '0')}`, 3, 1000)))
eq(S(months, 1, '2027-01-31', 'm8').podium, [{ value: 3, from: '2026-11-01', to: '2027-01-31' }], 'month streak')

// totals
const big = [run('2026-01-05', 60, 20000), run('2026-01-20', 45, 15000), run('2026-02-03', 30, 9000), run('2026-03-03', 101, 40000)]
const T = achievements(big, 1, '2026-03-04')
eq(T.byKey.t100.earned?.runId, big[1].id, 'the run that crossed 100 km')
eq([T.byKey.k100.value, T.byKey.k100.podium.map(p => Math.round(p.value))], [2, [105, 101]], '100 km months, biggest first')
eq(T.byKey.t250.earned, null, '236 km < 250')

// progress: this week / month, or the total so far
eq([S(wk, 1, '2027-01-13', 'w3').progress, S(wk, 1, '2027-01-18', 'w3').progress], [2, 0], 'runs this week, 0 in a new week')
eq(progressText(S(wk, 1, '2027-01-13', 'w3')), '2 of 3 runs this week', 'week progress')
eq(progressText(S(wk, 1, '2027-01-13', 'w2')), 'Reached this week: 2 runs', 'level reached this week')
eq(progressText(S(wk, 1, '2027-01-13', 'm8')), '5 of 8 runs this month', 'month progress')
eq([progressText(T.byKey.t250), underText(T.byKey.t250, 'mi')], ['236 of 250 km', '236 / 250'], 'total so far, in km')
eq(progressText(T.byKey.t100), null, 'an earned total has no progress')
eq(progressText(T.byKey.k200), '101 of 200 km this month', 'km this month')
eq(progressText(T.byKey.d10), null, 'distances have none')

// ─── news ────────────────────────────────────────────────────────────────────
const seen = seenNow(A)
eq(newsOf(A, seen), [], 'nothing new')
eq(sameSeen({ b: 1, a: 2 }, { a: 2, b: 1 }), true, 'key order does not matter')
const faster = run('2026-05-20', 5, 1400, b5(1400))
eq(newsOf(achievements([a, b, c, d, faster], 1, '2026-05-20'), seen), [{ key: 'd5', kind: 'best', runId: faster.id }], 'new 1st place')
const second = run('2026-05-20', 5, 1550, b5(1550))
eq(newsOf(achievements([a, b, c, d, second], 1, '2026-05-20'), seen), [], 'a lower place is no news')
eq(newsOf(achievements([a, c, d], 1, '2026-05-20'), { ...seen, d5: 1400 }), [], 'a value that got worse is no news')
eq(newsOf(achievements([a, b, c], 1, '2026-05-20'), seen), [], 'a deleted record is no news')
const ten = run('2026-05-20', 10, 3600, { bests: { '5': 1480, '10': 3100 } })
const items = newsOf(achievements([a, b, c, d, ten], 1, '2026-05-20'), seen)
eq(items.map(i => `${i.key} ${i.kind}`), ['d5 best', 'd10 new', 'longKm best', 'longSec best'], 'several at once; new + 1st counts once')
eq(momentOf(items), { kind: 'sum', count: 4, keys: ['d5', 'd10', 'longKm', 'longSec'], runId: ten.id }, 'more than 2 → one screen, one run')
eq(momentOf(items.slice(0, 2))?.kind, 'items', '2 → one by one')
eq(momentOf([]), null, 'no moment')
const first = momentOf(newsOf(A, null))
eq(first?.kind === 'sum' && first.runId, null, 'first time with past runs → several runs')

// ─── words ───────────────────────────────────────────────────────────────────
eq(underText(A.byKey.d5, 'km'), '25:00', 'best time')
eq(underText(A.byKey.d10, 'km'), 'locked', 'locked')
eq(underText(A.byKey.longKm, 'mi'), '4.35 mi', 'records follow the unit')
eq(underText(S(wk, 1, '2027-01-13', 'w2'), 'km'), '3 weeks', 'streak')
eq(underText(T.byKey.k100, 'km'), '2 times', 'months')
eq(periodText({ from: '2026-12-14', to: '2026-12-14' }), 'Dec 14, 2026', 'one day')
eq(periodText({ from: '2026-10-01', to: '2026-10-31' }), 'Oct 2026', 'one month')
eq(periodText({ from: '2026-09-28', to: '2026-10-11' }), 'Sep 28, 2026 – Oct 11, 2026', 'weeks')
eq(runBadgeText(A.byRun[a.id].find(x => x.badge.key === 'd5')!, 'km'), '3rd fastest · 26:40', '3rd place')
eq(momentText(A.byKey.w1, 'km'), '1 run in one week', 'moment line')

console.log('achievements.check: all passed')
