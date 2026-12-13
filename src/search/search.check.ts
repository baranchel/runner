// Run: node src/search/search.check.ts
import type { Run } from '../types/index.ts'
import { candidates, matchedValue, matches, search, splitDraft, suggest, textToken, type Ctx } from './search.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

let n = 0
const base: Run = {
  id: 'x', healthkitUuid: 'x', typeId: null, name: 'Run', date: '2026-11-14', startedAt: null,
  distanceKm: 10, timeSec: 3000, avgHr: 150, maxHr: null, minHr: null, elevGain: 200, cadence: 178, strideM: null,
  calories: 600, source: 'apple_health', notes: null, segments: null, splits: [], splitsMi: null, weather: { tempC: 20, humidity: 0.5 },
  hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null,
}
const run = (o: Partial<Run>): Run => ({ ...base, id: `r${++n}`, ...o })
const ctx: Ctx = {
  typeName: id => (id === 't' ? 'Tempo' : null),
  subLabel: id => (id === 'sub' ? '8 × 400 m' : null),
}
const labels = (term: string) => candidates(term).map(t => t.label)
const one = (term: string, metric: string) => candidates(term).find(t => t.metric === metric)!

const MI = { dist: 'mi', temp: 'c' } as const, F = { dist: 'km', temp: 'f' } as const

// candidates
eq(labels('150'), ['150 km', '150 min', '150 bpm', '150 spm', '150 m climb', '150 kcal', '150°'], 'bare number')
eq(labels('10,5')[0], '10.5 km', 'comma decimal')
eq(labels('5:30'), ['5:30 /km', '5:30 time'], 'm:ss')
eq(one('5:30', 'pace').value, 330, 'm:ss value')
eq(labels('1:05:00'), ['1:05:00 time'], 'h:mm:ss')
eq(one('1:05:00', 'time').value, 3900, 'h:mm:ss value')
eq(labels('2026')[0], '2026', 'year first')
eq(labels('150bpm'), ['150 bpm'], 'unit suffix')
eq(labels('150 bpm'), ['150 bpm'], 'unit after space')
eq(labels('10km'), ['10 km'], 'km suffix')
eq(labels('10xyz'), ['"10xyz"'], 'unknown suffix → text')
eq(labels('nov'), ['November', '"nov"'], 'month prefix')
eq(labels('No'), ['"no"'], 'two letters → text only')
eq(labels('14 nov'), ['14 Nov'], 'day + month')
eq(labels('park'), ['"park"'], 'word')
eq(labels('  '), [], 'blank')

// matches: each metric, tolerance edges
const m = (o: Partial<Run>, term: string, metric: string) => matches(run(o), one(term, metric), ctx)
eq([m({ distanceKm: 9.5 }, '10', 'km'), m({ distanceKm: 10.5 }, '10', 'km'), m({ distanceKm: 9.4 }, '10', 'km')], [true, true, false], 'km ±5%')
eq([m({ timeSec: 600 }, '10', 'min'), m({ timeSec: 640 }, '10', 'min')], [true, false], 'min ±5%')
eq([m({ timeSec: 3400, distanceKm: 10 }, '5:30', 'pace'), m({ timeSec: 3420, distanceKm: 10 }, '5:30', 'pace')], [true, false], 'pace ±10 s')
eq([m({ distanceKm: 0 }, '5:30', 'pace')], [false], 'pace with 0 km')
eq([m({ timeSec: 3900 }, '1:05:00', 'time'), m({ timeSec: 4200 }, '1:05:00', 'time')], [true, false], 'time ±5%')
eq([m({ avgHr: 155 }, '150', 'bpm'), m({ avgHr: 156 }, '150', 'bpm'), m({ avgHr: null }, '150', 'bpm')], [true, false, false], 'bpm ±5, null')
eq([m({ cadence: 175 }, '180', 'spm'), m({ cadence: null }, '180', 'spm')], [true, false], 'spm')
eq([m({ elevGain: 240 }, '200', 'climb'), m({ elevGain: 241 }, '200', 'climb')], [true, false], 'climb ±20%')
eq([m({ calories: 660 }, '600', 'kcal'), m({ calories: 661 }, '600', 'kcal')], [true, false], 'kcal ±10%')
eq([m({ weather: { tempC: 22, humidity: 0 } }, '20', 'temp'), m({ weather: null }, '20', 'temp')], [true, false], 'temp ±2, null')
eq([m({ date: '2025-11-03' }, 'nov', 'month'), m({ date: '2026-10-03' }, 'nov', 'month')], [true, false], 'month any year')
eq([m({ date: '2026-01-01' }, '2026', 'year'), m({ date: '2025-12-31' }, '2026', 'year')], [true, false], 'year')
eq([m({ date: '2024-11-14' }, '14 nov', 'day'), m({ date: '2026-11-15' }, '14 nov', 'day')], [true, false], 'day + month any year')
eq([m({ name: 'Park loop' }, 'PARK', 'text'), m({ notes: 'windy at the park' }, 'park', 'text')], [true, true], 'text: name, notes, case')
eq([matches(run({ typeId: 't' }), textToken('tempo'), ctx), matches(run({ id: 'sub' }), textToken('400'), ctx)], [true, true], 'text: type + sub-type')

// RA-6 units: tokens stay metric, labels follow the user's unit
eq(candidates('10 mi', MI).map(t => t.label), ['10 mi'], '"10 mi" is one distance reading in mi mode')
eq(candidates('10', MI)[0].label, '10 mi', 'bare number → mi chip first in mi mode')
eq(matches(run({ distanceKm: 16.1 }), candidates('10 mi', MI)[0], ctx), true, '10 mi matches 16.1 km')
eq(candidates('5:30', MI)[0].label, '5:30 /mi', 'pace chip in /mi')
eq(matches(run({ distanceKm: 1, timeSec: 205 }), candidates('5:30', MI)[0], ctx), true, '5:30 /mi = 205 s/km')
eq(matches(run({ weather: { tempC: 21, humidity: 50 } }), candidates('70°', F)[0], ctx), true, '70° in °F mode matches 21 °C')
eq(candidates('10 mi').some(t => t.metric === 'km'), true, 'km mode: "10 mi" still converts')
eq(candidates('70 f', F).map(t => t.label), ['70°'], 'f suffix = temperature in °F')
eq(candidates('70 f').map(t => t.label), ['70°F'], 'f suffix in °C mode keeps the letter')
eq(candidates('10 km', MI).map(t => t.label), ['10 km'], 'km suffix in mi mode')
eq(candidates('10 mil', MI).length, 7, 'half-typed "mile" keeps every reading')

// suggest: only chips with matches, in table order (common metrics first), not by count
const runs = [run({ avgHr: 150, distanceKm: 5 }), run({ avgHr: 152, distanceKm: 5 }), run({ distanceKm: 150, avgHr: 100, cadence: 150 })]
eq(suggest('150', runs, ctx).map(c => [c.token.label, c.count]), [['150 km', 1], ['150 bpm', 2], ['150 spm', 1]], 'suggest')
eq(suggest('zzz', runs, ctx), [], 'no matches → no chips')

// search: all tokens must match
eq(search(runs, [one('150', 'bpm'), one('5', 'km')], ctx).length, 2, 'AND')
eq(search(runs, [one('150', 'bpm'), one('150', 'km')], ctx).length, 0, 'AND none')
eq(search(runs, [], ctx).length, 3, 'no tokens → all')

// splitDraft: when a typed space turns a term into a pill
eq(splitDraft('tempo '), { commits: ['tempo'], rest: '' }, 'word + space')
eq(splitDraft('tempo'), { commits: [], rest: 'tempo' }, 'still typing')
eq(splitDraft('10 '), { commits: [], rest: '10 ' }, 'number waits for a unit / month')
eq(splitDraft('14 n'), { commits: [], rest: '14 n' }, 'month prefix waits')
eq(splitDraft('150 b'), { commits: [], rest: '150 b' }, 'unit prefix waits')
eq(splitDraft('10 km '), { commits: ['10 km'], rest: '' }, 'number + unit')
eq(splitDraft('14 nov '), { commits: ['14 nov'], rest: '' }, 'day + month')
eq(splitDraft('10 p'), { commits: ['10'], rest: 'p' }, 'number then a word')
eq(splitDraft('tempo 10 km nov'), { commits: ['tempo', '10 km'], rest: 'nov' }, 'paste')
eq(splitDraft(' park'), { commits: [], rest: 'park' }, 'leading space dropped')

// review fixes: half-typed terms keep number readings; year + month split; trailing "."
eq(labels('10.')[0], '10 km', 'trailing dot')
eq(labels('150 b').length, 7, 'unit being typed keeps all readings')
eq(labels('10 ma').length, 7, 'month being typed keeps all readings')
eq(labels('5:3'), ['5:30 /km', '5:30 time'], 'm:s being typed')
eq(labels('5:'), ['5:00 /km', '5:00 time'], 'm: being typed')
eq(splitDraft('10. '), { commits: [], rest: '10. ' }, 'iOS double-space dot waits')
eq(splitDraft('2026 nov '), { commits: ['2026', 'nov'], rest: '' }, 'year + month split')
eq(splitDraft('2026 n'), { commits: ['2026'], rest: 'n' }, 'year then month prefix')
eq(splitDraft('10 constructor '), { commits: ['10', 'constructor'], rest: '' }, 'no prototype aliases')

// matchedValue: only metrics the card doesn't show
eq(matchedValue(run({ avgHr: 151.6 }), [one('5', 'km'), one('150', 'bpm')]), 'avg HR 152', 'HR line')
eq(matchedValue(run({}), [one('5', 'km')]), null, 'card shows km')
eq(matchedValue(run({}), [one('20', 'temp')]), '20°C', 'temp line')
eq(matchedValue(run({ weather: { tempC: 21, humidity: 0 } }), [one('20', 'temp')], 'f'), '70°F', 'temp line in °F rounds')

console.log('search.check: all pass')
