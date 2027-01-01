// Run: node src/coach/coach.check.ts
import type { RunRow } from '../db/merge.ts'
import { timeForKm } from '../achievements/badges.ts'
import type { Run } from '../types/index.ts'
import { fromServer, hasNew, lastRunText, monthYear, weekFrom, isNewRun, matches, newestAt, summary, traineeList, withTraineeKudos, type Trainee } from './coach.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

// list: search and order
const tr = (id: string, name: string, lastAt: string | null): Trainee =>
  ({ id, username: id, name, since: '2026-01-01', weekKm: 0, weekRuns: 0, lastAt, lastDay: lastAt?.slice(0, 10) ?? null, lastLabel: null })
const all = [tr('dana_k', 'Dana Katz', '2026-06-01T06:00:00+00:00'), tr('yoni', 'Yoni Levi', '2026-06-03T07:00:00.5+00:00'),
  tr('maya', 'Maya Shani', null), tr('avi', 'Avi Cohen', '2026-06-01T06:00:00+00:00')]
eq(traineeList(all, '').map(t => t.id), ['yoni', 'avi', 'dana_k', 'maya'], 'latest run first, ties by name, no runs last')
eq(traineeList(all, 'KATZ').map(t => t.id), ['dana_k'], 'last name, any case')
eq(traineeList(all, '@dana').map(t => t.id), ['dana_k'], 'username with @')
eq(matches(all[0], '  '), true, 'empty search keeps everyone')
eq(traineeList(all, 'x').length, 0, 'no match')

// new-run dots
eq([hasNew(null, undefined), hasNew('2026-06-01', undefined), hasNew('2026-06-01', '2026-06-01'), hasNew('2026-06-02', '2026-06-01')],
  [false, true, false, true], 'trainee row')
const at = (startedAt: string | null, date: string) => ({ startedAt, date })
eq([isNewRun(at('2026-06-03T07:00:00+00:00', '2026-06-03'), undefined), isNewRun(at('2026-06-03T07:00:00+00:00', '2026-06-03'), '2026-06-01T06:00:00+00:00'),
  isNewRun(at(null, '2026-05-01'), '2026-06-01T06:00:00+00:00')], [false, true, false], 'run rows')
eq(newestAt([at('2026-06-01T06:00:00+00:00', '2026-06-01'), at('2026-06-03T07:00:00+00:00', '2026-06-03'), at(null, '2026-05-01')]),
  '2026-06-03T07:00:00+00:00', 'remember the newest')
eq(newestAt([]), null, 'no runs')

// server answer → runs the screens take
const row = (id: string, date: string, distance_km: number, time_sec: number, hr_hist: Record<string, number> | null = null): RunRow => ({
  id, healthkit_uuid: null, type_id: 't1', name: 'Run', date, started_at: `${date}T06:00:00+00:00`, distance_km, time_sec,
  avg_hr: null, max_hr: 180, min_hr: null, elev_gain: null, cadence: null, stride_m: null, calories: null, source: 'apple_health',
  notes: null, splits: [], segments: null, hr_hist, hr_curve: null, needs_type: false, weather: null, edits: {},
})
const set = fromServer({ runs: [row('a', '2026-06-10', 10, 3000, { '130': 600, '150': 1200 }), row('b', '2026-06-02', 5, 1500)],
  types: [{ id: 't1', name: 'Easy', hue: 170 }], shoes: [], zoneStarts: null, kudos: { a: { kudos: 2, mine: false } } }, new Date(2026, 5, 10))
eq(set.runs.map(r => [r.id, r.distanceKm, r.edits]), [['a', 10, {}], ['b', 5, {}]], 'rows → runs')
eq(set.typeMap.t1, { id: 't1', name: 'Easy', hue: 170, defaultShoeId: null }, 'run types')
eq(fromServer({ runs: [], types: [{ id: 'a', name: 'Parkrun', hue: 1 }, { id: 'b', name: 'Easy', hue: 2 }, { id: 'c', name: 'Race', hue: 3 }], shoes: [], zoneStarts: null, kudos: {} }, new Date()).types.map(t => t.name), ['Race', 'Easy', 'Parkrun'], 'run types in the usual order')
eq(set.starts.length, 4, 'no saved zone starts → default ones')
eq(Object.keys(set.eff).sort(), ['a', 'b'], 'sub-types worked out for every run')
eq(fromServer({ runs: [], types: [], shoes: [], zoneStarts: [120, 140, 160, 180], kudos: {} }, new Date()).starts, [120, 140, 160, 180], 'saved zone starts win')

// kudos from the coach
eq(withTraineeKudos(set, 'a', true).kudos.a, { kudos: 3, mine: true }, 'given')
eq(withTraineeKudos(set, 'b', true).kudos.b, { kudos: 1, mine: true }, 'the first one')
eq(withTraineeKudos(withTraineeKudos(set, 'a', true), 'a', false).kudos.a, { kudos: 2, mine: false }, 'taken back')
eq(withTraineeKudos(set, 'b', false) === set, true, 'nothing to take back')
eq([set.comments, fromServer({ runs: [], types: [], shoes: [], zoneStarts: null, comments: { a: 2 } }, new Date()).comments], [{}, { a: 2 }], 'comments per run, none from an older server')

// page numbers: Wed 10 Jun 2026; Sunday weeks start 7 Jun, Monday weeks 8 Jun
const runs: Run[] = set.runs.concat(fromServer({ runs: [row('c', '2026-06-07', 8, 2400), row('d', '2026-05-12', 6, 1800), row('e', '2026-05-11', 20, 6000), row('f', '2026-06-11', 3, 900)],
  types: [], shoes: [], zoneStarts: null, kudos: {} }, new Date()).runs)
const today = new Date(2026, 5, 10, 9)
const sun = summary(runs, today, 0, [120, 140, 160, 180])
eq(sun.d30, { km: 29, runs: 4, pace: 300, zone: { n: 3, pct: 67 } }, 'last 30 days: 12 May – 10 Jun, a later run left out')
eq(sun.week, { km: 18, runs: 2 }, 'Sunday week')
eq(summary(runs, today, 1, [120, 140, 160, 180]).week, { km: 10, runs: 1 }, 'Monday week')
eq(sun.weeks.length, 8, '8 weeks')
eq(sun.weeks[7], { from: '2026-06-07', km: 18 }, 'this week last')
eq(sun.weeks[6], { from: '2026-05-31', km: 5 }, 'week before')
eq(sun.weeks[0].from, '2026-04-19', 'oldest week')
eq(sun.weeks.reduce((s, w) => s + w.km, 0), 49, 'every run in the 8 weeks counted once')
eq(summary([], today, 0, [120, 140, 160, 180]).d30, { km: 0, runs: 0, pace: 0, zone: null }, 'no runs')

eq([weekFrom(today, 0), weekFrom(today, 1)], ['2026-06-07', '2026-06-08'], 'the week coach_home() counts from')

// words
eq(monthYear('2026-12-18T10:00:00.123456+00:00'), 'Dec 2026', 'since')
eq([lastRunText({ lastDay: '2026-06-10', lastLabel: 'Intervals' }, today), lastRunText({ lastDay: '2026-06-09', lastLabel: null }, today),
  lastRunText({ lastDay: '2026-06-07', lastLabel: 'Easy' }, today), lastRunText({ lastDay: null, lastLabel: null }, today)],
  ['Last run today · Intervals', 'Last run yesterday', 'Last run 3 days ago · Easy', 'No runs yet'], 'latest run')

// maps
const none = { runs: [], types: [], shoes: [], zoneStarts: null }
eq([fromServer(none, new Date()).maps, fromServer({ ...none, maps: true }, new Date()).maps], [false, true], 'maps only once they were told')

// targets (RA-54): a 5K gives the trainee's own result, measured or corrected
const five = (more: Partial<RunRow>) => timeForKm(fromServer({ ...none, runs: [{ ...row('x', '2026-06-10', 10, 3000), bests: { '5': 1480 }, ...more }] }, new Date()).runs[0], 5)
eq([five({}), five({ edits: { timeSec: 3000 } })], [1480, 1500], 'the measured stretch; a corrected run counts its average')
eq([fromServer(none, new Date()).targets, fromServer(none, new Date()).weekStart, fromServer({ ...none, weekStart: 0 }, new Date()).weekStart], [[], null, 0], 'an older server; Sunday is not "never chosen"')

console.log('coach checks passed')
