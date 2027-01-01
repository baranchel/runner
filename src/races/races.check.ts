// Run: node src/races/races.check.ts
import assert from 'node:assert/strict'
import { addMonths, codeOf, coming, creditOf, distName, groupOf, GROUPS, guessRun, inGroup, invited, inWords, mine, month, monthList, skyOf, parseSite, parseTarget, runnersOf, runnerText, top, type Cell, type Invite, type MyRaceRow, type Race, type Runner, type Shown } from './races.ts'

const today = '2026-12-25', now = new Date(2026, 11, 25, 12).getTime(), onDay = (d: string) => new Date(`${d}T12:00`).getTime()
const race = (id: string, date: string, code: string, more: Partial<Race> = {}): Race => ({
  id, name: id, date, confirmed: true, city: id, code, country: 'IL', country_name: 'Israel', tz: 'Asia/Jerusalem', surface: 'road',
  distances: [{ km: 42.195, start: '06:00' }, { km: 10, start: null }], website: null, photo: null, photo_credit: null, cancelled: false, ...more })
const row = (id: string, more: Partial<MyRaceRow> = {}): MyRaceRow => ({
  id, race_id: null, status: 'signed', distance_km: null, target_sec: null, run_id: null, no_run: false, added_at: `2026-12-01T00:00:0${'abcde'.indexOf(id) + 1}Z`,
  name: null, date: null, city: null, start_time: null, website: null, ...more })
const at = (cells: (Cell | null)[], date: string) => cells.find(c => c?.date === date)!

assert.deepEqual([codeOf('Night run', 'Tel Aviv'), codeOf('5K fun', null), codeOf('מרוץ', ''), codeOf('!!', null)], ['TEL', '5KF', 'מרו', 'RUN'])
assert.deepEqual([addMonths('2026-12', 1), addMonths('2027-01', -1), addMonths('2026-12', 14), addMonths('2026-12', 0)], ['2027-01', '2026-12', '2028-02', '2026-12'])

// My races
const races = [race('jlm', '2027-03-19', 'JLM'), race('tlv', '2027-02-26', 'TLV'), race('old', '2026-12-04', 'OLD'), race('off', '2027-03-19', 'OFF', { cancelled: true })]
const rows = [row('a', { race_id: 'jlm', distance_km: 42.195 }), row('b', { race_id: 'tlv', distance_km: 10, status: 'interested' }), row('c', { race_id: 'jlm', distance_km: 10 }),
  row('d', { name: 'Park run', date: '2027-01-02', start_time: '08:00' }), row('e', { race_id: 'gone' })]
const m = mine([...rows].reverse(), races)
assert.deepEqual(m.map(x => x.row.id), ['d', 'b', 'a'], 'by date, a double once as first added, a race missing from the table left out')
assert.deepEqual(m.map(x => x.start), ['08:00', null, '06:00'], 'the start of my distance')
assert.equal(mine(rows, [race('jlm', '2027-03-26', 'JLM')]).at(-1)!.date, '2027-03-26', 'a date that moves in the table moves my race')
const two = [race('gva', '2027-05-09', 'GVA', { distances: [{ km: 42.195, start: '07:45' }, { km: 10, start: '18:00', date: '2027-05-08' }] })]
assert.deepEqual([42.195, 10, null].map(km => { const x = mine([row('a', { race_id: 'gva', distance_km: km })], two)[0]; return [x.date, x.start] }),
  [['2027-05-09', '07:45'], ['2027-05-08', '18:00'], ['2027-05-09', null]], 'a distance run the day before')
assert.deepEqual(coming(m, now).map(x => x.row.id), ['d', 'a'], 'only signed up')
assert.deepEqual(coming(m, onDay('2027-01-02')).length, 2, 'race day still counts')
assert.deepEqual(coming(mine([row('x', { race_id: 'off' })], races), now), [], 'never a cancelled one')

// The page
const base: Shown = { races, mine: [], invited: [], runs: [], today, now }
for (const ws of [0, 1] as const) for (const ym of ['2026-02', '2026-12', '2027-01', '2027-05', '2028-02']) {
  const p = month(ym, base, ws), days = p.filter(Boolean) as Cell[]
  assert.equal(p.length, 42, `${ym}: six weeks`)
  assert.equal(days.length, new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate(), `${ym}: every day once`)
  assert.equal((new Date(`${days[0].date}T12:00`).getDay() - ws + 7) % 7, p.indexOf(days[0]), `${ym}: the 1st under its weekday`)
}
const runs = [{ date: '2027-03-19', distanceKm: 5, typeId: 'easy' }, { date: '2026-12-08', distanceKm: 4, typeId: 'easy' }, { date: '2026-12-08', distanceKm: 6, typeId: 'long' }, { date: '2026-12-09', distanceKm: 0 }]
const dana = { id: 'dana', username: 'dana', name: 'Dana Levi' }, tom = { id: 'tom', username: 'tom', name: 'Tom' }
const ask = (entry: string, raceId: string | null, more: Partial<Invite> = {}): Invite => ({ entry, person: dana, raceId, km: null, name: null, date: null, city: null, start: null, ...more })
const byHand = ask('h', null, { name: 'Park run', date: '2027-01-02', city: 'Haifa', start: '08:00', km: 5 })
const mar = (d: Partial<Shown>) => at(month('2027-03', { ...base, ...d }, 0), '2027-03-19')
assert.deepEqual(mar({}).tile, { kind: 'race', code: 'JLM' })
assert.equal(mar({}).more, 0, 'a cancelled race is not counted')
assert.deepEqual(mar({ runs }).tile, { kind: 'run', km: 5, typeId: 'easy' }, 'my run before a race of others')
assert.equal(mar({ runs }).more, 1)
assert.deepEqual(mar({ runs, invited: invited([ask('1', 'jlm')], races, [], now) }).tile, { kind: 'invited', code: 'JLM' })
assert.deepEqual(mar({ runs, mine: m, invited: invited([ask('1', 'jlm')], races, m, now) }).tile, { kind: 'mine', code: 'JLM', signed: true }, 'mine first, and not counted twice')
assert.equal(mar({ mine: m, races: [...races, race('x', '2027-03-19', 'X'), race('y', '2027-03-19', 'Y')] }).more, 2)
assert.deepEqual(at(month('2027-02', { ...base, mine: m }, 0), '2027-02-26').tile, { kind: 'mine', code: 'TLV', signed: false })
assert.deepEqual(mar({ mine: mine([row('x', { race_id: 'off' })], races), races: [] }).tile, { kind: 'mine', code: 'OFF', signed: true }, 'who has a cancelled race still sees it')
assert.equal(mar({ invited: invited([ask('1', 'jlm')], races, [], now) }).more, 0, 'the race I was added to is not counted again among the others')
assert.deepEqual(at(month('2027-01', { ...base, mine: m, invited: invited([{ ...byHand, name: 'Fun run' }], [], m, now) }, 0), '2027-01-02'), { date: '2027-01-02', day: 2, tile: { kind: 'mine', code: 'PAR', signed: true }, more: 1 }, 'mine first, a race by hand is counted')

// Friends
const asked = invited([ask('1', 'jlm', { km: 10 }), byHand, ask('2', 'jlm', { person: tom }), ask('3', 'off'), ask('4', 'gone'), ask('5', 'old')], races, [], now)
assert.deepEqual(asked.map(i => [i.entry, i.name, i.code, i.start, i.people.map(p => p.id).join()]), [['h', 'Park run', 'HAI', '08:00', 'dana'], ['1', 'jlm', 'JLM', null, 'dana,tom']],
  'by date, one per race, without cancelled, unknown and past ones')
assert.deepEqual(invited([ask('1', 'jlm'), byHand, { ...byHand, entry: 'i', name: 'Fun run' }], races, m, now).map(i => i.entry), ['i'], 'a race that is mine needs no answer, by hand too')
assert.deepEqual(invited([byHand, { ...byHand, entry: 'i', person: tom }], races, [], now).map(i => [i.entry, i.people.length]), [['h', 2]], 'the same race by hand from two friends')
const runner = (id: string, state: Runner['state'], more: Partial<Runner> = {}): Runner => ({ mine: 'a', raceId: 'jlm', person: { id, username: null, name: id }, state, status: state === 'in' ? 'signed' : null, km: null, ...more })
const people = [runner('x', 'out'), runner('y', 'open'), runner('x', 'in', { mine: 'c' }), runner('z', 'in', { mine: 'd', raceId: null })]
assert.deepEqual(runnersOf(m[2], people).map(r => [r.person.id, r.state]), [['x', 'in'], ['y', 'open']], 'each once, also through the double of my race')
assert.deepEqual(runnersOf(m[0], people).map(r => r.person.id), ['z'], 'by hand: only its own row')
assert.deepEqual([runner('x', 'in', { km: 42.195 }), runner('x', 'in'), runner('x', 'in', { status: 'interested', km: 10 }), runner('x', 'open'), runner('x', 'out')].map(r => runnerText(r, 'km')),
  ['Signed up · Marathon', 'Signed up', 'Interested', 'Not answered yet', 'Not running'])

const dec = month('2026-12', { ...base, runs }, 0)
assert.deepEqual(at(dec, '2026-12-08').tile, { kind: 'run', km: 10, typeId: 'long' }, "the day's distance, the longest run's type")
assert.equal(at(dec, '2026-12-04').tile, null, 'past races of others are not shown')
assert.equal(at(dec, '2026-12-09').tile, null, 'a run without distance has no tile')

// Go to month
assert.deepEqual(monthList('2025-11', '2027-03', '2027-02'), { ahead: ['2027-02', '2027-03'], past: [{ year: '2027', months: ['2027-01'] }, { year: '2026', months: Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`) }, { year: '2025', months: ['2025-11', '2025-12'] }] })
assert.deepEqual(monthList('2027-02', '2027-02', '2027-02'), { ahead: ['2027-02'], past: [] })

// The distance filter
assert.deepEqual([4.92, 10, 21.0975, 42, 42.195, 50, 15, 1.7].map(groupOf), ['5', '10', 'half', 'marathon', 'marathon', 'ultra', 'other', 'other'])
const both = race('both', '2027-03-19', 'B')
assert.deepEqual(GROUPS.filter(g => inGroup(g, both, null)), ['10', 'marathon'], 'in each of its groups')
assert.ok(inGroup(null, { ...both, distances: [] }, null) && !inGroup('10', { ...both, distances: [] }, null), 'a race without distances only without a filter')
assert.ok(inGroup('5', null, 5) && !inGroup('5', null, null), 'by hand: its own distance')

// The number on top
const signed = m.filter(x => x.row.status === 'signed'), names2 = (ym: string, d: Partial<Shown> = {}) => { const t = top(ym, { ...base, mine: m, ...d }); return t.kind === 'left' ? t.name : t.kind }
assert.deepEqual(signed.map(x => x.date), ['2027-01-02', '2027-03-19'])
assert.deepEqual(top('2026-11', { ...base, runs: [{ date: '2026-11-08', distanceKm: 4 }], mine: m }), { kind: 'km', km: 4, runs: 1 }, 'a past month: what I ran')
assert.deepEqual(top('2026-12', { ...base, runs, mine: m }), { kind: 'left', left: { days: 7, h: 20, m: 0, s: 0 }, name: 'Park run', ran: { km: 10, runs: 3 } }, 'this month: the next race, and what I ran so far')
assert.equal(names2('2027-01'), 'Park run')
assert.equal(names2('2027-02'), signed[1].name, 'February: the race of January is behind it')
assert.equal(names2('2027-01', { today: '2027-01-05', now: onDay('2027-01-05') }), signed[1].name, 'over, and still the same month: on to the next')
assert.equal(names2('2027-01', { today: '2027-01-02', now: onDay('2027-01-02') }), signed[1].name, 'it has started')
assert.equal(names2('2027-04'), 'races', 'no race of mine from there on')
assert.deepEqual(top('2027-03', base), { kind: 'races', n: 1 })
assert.deepEqual(top('2027-03', { ...base, today: '2027-03-20', now: onDay('2027-03-20') }), { kind: 'races', n: 0 }, 'only races still to come')
// Which run was the race
const ran = (km: number, id = 'r', date = '2027-01-02') => ({ id, date, distanceKm: km })
const ten = (more: Partial<MyRaceRow> = {}) => mine([row('a', { name: 'Ten', date: '2027-01-02', distance_km: 10, ...more })], [])[0]
const on = (runs: ReturnType<typeof ran>[], day: string, m = ten()) => guessRun(m, runs, onDay(day))?.id
assert.equal(on([ran(9), ran(11, 'b'), ran(5, 'c')], '2027-01-03'), 'b', '10 % off still counts; the longest wins')
assert.equal(on([ran(8.9), ran(11.1)], '2027-01-03'), undefined)
assert.equal(on([ran(10)], '2027-01-02'), undefined, 'not before the day is over')
assert.deepEqual([on([ran(10)], '2027-01-16'), on([ran(10)], '2027-01-17')], ['r', undefined], 'for two weeks')
assert.equal(on([ran(10, 'r', '2027-01-03')], '2027-01-04'), undefined, 'only on its day')
assert.deepEqual([{ run_id: 'x' }, { no_run: true }, { status: 'interested' as const }].map(x => on([ran(10)], '2027-01-03', ten(x))), [undefined, undefined, undefined])
assert.equal(on([ran(3)], '2027-01-03', ten({ distance_km: null })), 'r', 'no distance: any run that day')

// The race page
assert.deepEqual(['05:00', '05:45', '07:14', '07:15', '12:00', '17:30', '20:30', null].map(skyOf), ['night', 'dawn', 'dawn', 'day', 'day', 'dusk', 'night', 'day'])
// Words and the form
assert.deepEqual([creditOf('Ann B, CC BY 2.0 https://commons.wikimedia.org/x'), creditOf('Ann B')], [{ text: 'Ann B, CC BY 2.0', url: 'https://commons.wikimedia.org/x' }, { text: 'Ann B', url: null }])
assert.deepEqual([distName(42.195, 'km'), distName(21.0975, 'mi'), distName(10, 'km'), distName(10, 'mi')], ['Marathon', 'Half marathon', '10 km', '6.21 mi'])
assert.deepEqual([{ days: 83, h: 5, m: 0, s: 0 }, { days: 1, h: 0, m: 0, s: 0 }, { days: 0, h: 5, m: 1, s: 0 }, { days: 0, h: 0, m: 0, s: 9 }].map(inWords), ['83 days', '1 day', '5 hours', '1 minute'])
assert.deepEqual([parseTarget('3:45:00', 42.195), parseTarget('3:45', 42.195), parseTarget('45:00', 10), parseTarget('1:40', null), parseTarget(' ', 10), parseTarget('fast', 10), parseTarget('0:00', 10)], [13500, 13500, 2700, 100, '', null, null])
assert.deepEqual([parseSite('race.co.il/10k'), parseSite('http://a.com'), parseSite(''), parseSite('javascript:alert(1)'), parseSite('two words.com'), parseSite('race')], ['https://race.co.il/10k', 'http://a.com', '', null, null, null])
console.log('races.check: all passed')
