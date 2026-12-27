// Run: node src/notify/notify.check.ts
import assert from 'node:assert/strict'
import { bestTitle, dailyAt, isOn, LINES, nextRecap, personChoice, personOn, recapAt, routeOf, runMessage, traineeMode, withSwitch, type Notify } from './notify.ts'

// ─── settings: everything on, except friends' runs ───
for (const n of [null, undefined, {}]) {
  for (const k of ['run', 'best', 'request', 'accepted', 'kudos', 'raceInvite', 'coachRequest', 'coachTarget', 'coachAccepted', 'recap'] as const) assert.equal(isOn(n, k), true, k)
  assert.equal(isOn(n, 'friendRuns'), false)
  assert.equal(traineeMode(n), 'each')
  assert.equal(dailyAt(n), '20:00')
}
assert.deepEqual(withSwitch(null, 'kudos', false), { kudos: false })
assert.deepEqual(withSwitch({ kudos: false, trainees: 'daily' }, 'kudos', true), { trainees: 'daily' }, 'the default is not stored')
assert.deepEqual(withSwitch({}, 'friendRuns', true), { friendRuns: true })
assert.deepEqual(withSwitch({ friendRuns: true }, 'friendRuns', false), {})

// ─── one person against the general setting (spec §2) ───
const rows: [Notify, boolean, boolean][] = [   // settings, trainee?, where the switch starts
  [{}, false, false], [{ friendRuns: true }, false, true],
  [{}, true, true], [{ trainees: 'daily' }, true, false], [{ trainees: 'off' }, true, false],
]
for (const [n, trainee, start] of rows) {
  assert.equal(personOn(null, n, trainee), start)
  assert.equal(personOn(undefined, n, trainee), start, 'an older server sends nothing')
  assert.equal(personOn(true, n, trainee), true, 'own choice wins')
  assert.equal(personOn(false, n, trainee), false, 'own choice wins')
  assert.equal(personChoice(!start, n, trainee), !start)
  assert.equal(personChoice(start, n, trainee), null, 'back at the general setting = follows it')
}

// ─── own runs ───
const run = { id: 'a1b2c3d4-0000-4000-8000-000000000001', distanceKm: 10.2, timeSec: 3182 }
const plain = runMessage(run, null, null, 'km')!
assert.ok(LINES.includes(plain.title))
assert.equal(plain.body, '10.20 km at 5:12/km. What type was it?')
assert.deepEqual(runMessage(run, null, {}, 'km'), plain, 'the same run, the same line')
assert.equal(runMessage(run, null, null, 'mi')!.body, '6.34 mi at 8:22/mi. What type was it?')
assert.equal(runMessage({ ...run, distanceKm: 0 }, null, null, 'km')!.body, '53 min. What type was it?', 'no distance: no pace')
const best = 'Your fastest 10K ever! 🏆'
assert.equal(runMessage(run, best, null, 'km')!.title, best)
assert.equal(runMessage(run, best, { best: false }, 'km')!.title, plain.title)
assert.equal(runMessage(run, best, { run: false }, 'km')!.title, best)
assert.equal(runMessage(run, null, { run: false }, 'km'), null)
assert.equal(runMessage(run, best, { run: false, best: false }, 'km'), null)
for (const l of LINES) assert.ok(!/today|tonight|morning/i.test(l), 'a run may load later')

const id = run.id
assert.equal(bestTitle(id, [], []), null)
assert.equal(bestTitle(id, [{ key: 'w3', kind: 'new', runId: id }, { key: 'd10', kind: 'best', runId: id }], []), best, '1st place before a badge')
assert.equal(bestTitle(id, [{ key: 'd10', kind: 'best', runId: 'other' }], []), null, "another run's news")
assert.equal(bestTitle(id, [{ key: 'd10', kind: 'new', runId: id }], []), 'Your first 10K! 🏆')
assert.equal(bestTitle(id, [{ key: 'd21', kind: 'best', runId: id }], []), 'Your fastest half marathon ever! 🏆')
assert.equal(bestTitle(id, [{ key: 'longKm', kind: 'best', runId: id }], []), 'Your longest run ever! 🏆')
assert.equal(bestTitle(id, [{ key: 't500', kind: 'new', runId: id }], [{ runId: id }]), 'New badge: Total 500 km! 🏆')
assert.equal(bestTitle(id, [], [{ runId: id }]), 'Target reached! 🎯')

// ─── year recap: Dec 26 at 10:00; installed later = the next day, until Jan 14 ───
const d = (y: number, m: number, day: number, h = 12) => new Date(y, m - 1, day, h)
assert.deepEqual(recapAt(d(2026, 6, 1)), { year: 2026, at: d(2026, 12, 26, 10) })
assert.deepEqual(recapAt(d(2026, 12, 26, 9)), { year: 2026, at: d(2026, 12, 26, 10) })
assert.deepEqual(recapAt(d(2026, 12, 27)), { year: 2026, at: d(2026, 12, 28, 10) })
assert.deepEqual(recapAt(d(2026, 12, 31)), { year: 2026, at: d(2027, 1, 1, 10) })
assert.deepEqual(recapAt(d(2027, 1, 13)), { year: 2026, at: d(2027, 1, 14, 10) })
assert.equal(recapAt(d(2027, 1, 14)), null)
assert.deepEqual(recapAt(d(2027, 1, 15)), { year: 2027, at: d(2027, 12, 26, 10) })

const plan = (now: Date, was: Date | null) => nextRecap(now, was && { year: 2026, at: was.getTime() })
assert.deepEqual(plan(d(2026, 12, 27), null), { year: 2026, at: d(2026, 12, 28, 10).getTime() })
assert.deepEqual(plan(d(2026, 12, 28, 9), d(2026, 12, 28, 10)), { year: 2026, at: d(2026, 12, 28, 10).getTime() }, 'opening the app does not move it')
assert.equal(plan(d(2026, 12, 27), d(2026, 12, 26, 10)), null, 'it came already')
assert.equal(plan(d(2026, 12, 27), new Date(0)), null, 'opened or closed')
assert.deepEqual(plan(d(2027, 2, 1), d(2026, 12, 26, 10)), { year: 2027, at: d(2027, 12, 26, 10).getTime() })

// ─── taps: a kind and ids, never an address ───
const p = '0b9f3c52-1111-4222-8333-444455556666'
assert.equal(routeOf({ kind: 'request' }), '/friends/waiting')
assert.equal(routeOf({ kind: 'target' }), '/targets')
assert.equal(routeOf({ kind: 'kudos', run: id }), `/run/${id}`)
assert.equal(routeOf({ kind: 'friendRun', person: p, run: id }), `/friend-run/${p}/${id}`)
assert.equal(routeOf({ kind: 'traineeRun', person: p, run: id }), `/trainee/${p}/run/${id}`)
assert.equal(routeOf({ kind: 'recap', year: 2026 }), '/recap/2026')
assert.equal(routeOf({ kind: 'race', day: '2027-03-19' }), '/calendar?day=2027-03-19')
assert.deepEqual(routeOf({ kind: 'person', person: p, name: 'Dana Levi', username: null }), { pathname: '/person/[id]', params: { id: p, name: 'Dana Levi', username: '' } })
assert.deepEqual(routeOf({ kind: 'trainee', person: p, name: 'Dana Levi', username: 'dana' }), { pathname: '/trainee/[tid]', params: { tid: p, name: 'Dana Levi', username: 'dana' } })
for (const bad of [null, undefined, 'x', {}, { kind: 'evil', url: 'https://x' }, { kind: 'kudos' }, { kind: 'kudos', run: '../../x' }, { kind: 'person', person: p }, { kind: 'recap', year: 'x' }, { kind: 'race' }, { kind: 'race', day: '2027-03-19&x=1' }])
  assert.equal(routeOf(bad), '/dashboard')
console.log('notify.check: ok')
