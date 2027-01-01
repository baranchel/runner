// Run: node src/notify/notify.check.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BUTTONS, dailyAt, idIn, isOn, nextRecap, personChoice, personOn, quietAt, recapAt, reminderOf, routeOf, traineeMode, withSwitch, type Notify } from './notify.ts'

// ─── settings: everything on, except friends' runs ───
for (const n of [null, undefined, {}]) {
  for (const k of ['run', 'request', 'accepted', 'kudos', 'comments', 'raceInvite', 'coachRequest', 'coachTarget', 'coachAccepted', 'recap'] as const) assert.equal(isOn(n, k), true, k)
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

// ─── reminder: only what is open, one message for runs that loaded together ───
const run = { id: 'a1b2c3d4-0000-4000-8000-000000000001', distanceKm: 10.2, timeSec: 3182, needsType: true, rpe: null as number | null }
const id = run.id, long = { id: 'long', name: 'Long' }
const says = (r: Parameters<typeof reminderOf>[0], g: typeof long | null = null, n: Notify | null = null) => { const m = reminderOf(r, g, n, 'km'); return m && [m.title, m.body, m.buttons.map(b => b[1]).join(' | ') || null] }
assert.deepEqual(says([run]), ['How was your run?', '10.20 km at 5:12/km. Add its type and rate it from 1 to 10.', null])
assert.deepEqual(says([run], long), ['How was your run?', '10.20 km at 5:12/km. Suggested type: Long. Hold to confirm the type, or open the app to rate the run from 1 to 10.', 'Confirm type: Long | Open app to rate'])
assert.deepEqual(says([{ ...run, rpe: 4 }]), ['What kind of run was it?', '10.20 km at 5:12/km. Choose its type.', null])
assert.deepEqual(says([{ ...run, rpe: 4 }], long), ['What kind of run was it?', '10.20 km at 5:12/km. Suggested type: Long. Hold to confirm the type.', 'Confirm type: Long'])
assert.deepEqual(says([{ ...run, needsType: false }], long), ['How did it feel?', '10.20 km at 5:12/km. Rate it from 1 to 10.', null], 'a run with a type offers none')
assert.equal(says([{ ...run, needsType: false, rpe: 4 }]), null, 'nothing open')
assert.equal(says([]), null, 'the run was deleted')
assert.equal(says([run], long, { run: false }), null, 'switched off')
assert.equal(reminderOf([run], null, null, 'mi')!.body, '6.34 mi at 8:22/mi. Add its type and rate it from 1 to 10.')
assert.equal(says([{ ...run, distanceKm: 0 }])![1], '53 min. Add its type and rate it from 1 to 10.', 'no distance: no pace')
assert.deepEqual(says([run, { ...run, id: 'b' }]), ['2 runs are waiting for you', 'Add their types and rate them from 1 to 10.', null])
assert.deepEqual(says([run, { ...run, id: 'b', needsType: false, rpe: 4 }]), says([run]), 'one of two is done')
assert.deepEqual(says([{ ...run, needsType: false }, { ...run, id: 'b', needsType: false }])![1], 'Rate them from 1 to 10.')
assert.equal(routeOf(reminderOf([run, { ...run, id: 'b' }], null, null, 'km')!.data), '/dashboard')
assert.equal(routeOf(reminderOf([{ ...run, needsType: false }, { ...run, id: 'b', needsType: false }], null, null, 'km')!.data), `/run/${id}/feel`)
assert.deepEqual(reminderOf([run], long, null, 'km')!.data, { kind: 'remind', run: id, type: 'long' })
assert.equal(routeOf(reminderOf([run], long, null, 'km')!.data), '/dashboard', 'the New run card')
assert.equal(routeOf(reminderOf([{ ...run, needsType: false }], null, null, 'km')!.data), `/run/${id}/feel`)
assert.deepEqual([21, 22, 3, 7].map(h => quietAt(new Date(2026, 0, 1, h))), [false, true, true, false])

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
assert.equal(routeOf({ kind: 'comment', run: id }), `/comments/me/${id}`)
assert.equal(routeOf({ kind: 'friendRun', person: p, run: id }), `/friend-run/${p}/${id}`)
assert.equal(routeOf({ kind: 'traineeRun', person: p, run: id }), `/trainee/${p}/run/${id}`)
assert.equal(routeOf({ kind: 'recap', year: 2026 }), '/recap/2026')
assert.equal(routeOf({ kind: 'race', day: '2027-03-19' }), '/calendar?day=2027-03-19')
assert.deepEqual(routeOf({ kind: 'person', person: p, name: 'Dana Levi', username: null }), { pathname: '/person/[id]', params: { id: p, name: 'Dana Levi', username: '' } })
assert.deepEqual(routeOf({ kind: 'trainee', person: p, name: 'Dana Levi', username: 'dana' }), { pathname: '/trainee/[tid]', params: { tid: p, name: 'Dana Levi', username: 'dana' } })
for (const bad of [null, undefined, 'x', {}, { kind: 'evil', url: 'https://x' }, { kind: 'kudos' }, { kind: 'comment' }, { kind: 'kudos', run: '../../x' }, { kind: 'person', person: p }, { kind: 'recap', year: 'x' }, { kind: 'race' }, { kind: 'race', day: '2027-03-19&x=1' }, { kind: 'remind', run: '../x', rate: true }])
  assert.equal(routeOf(bad), '/dashboard')

// ─── buttons ───
for (const [kind, list] of Object.entries(BUTTONS)) {
  assert.ok(!/[:-]/.test(kind), 'expo: not in a category name')
  assert.ok(readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8').includes(`'${kind}'`), `the server sends ${kind}`)
  assert.equal(new Set(list.map(b => b[0])).size, list.length)
}
assert.equal(idIn({ run: id }, 'run'), id)
for (const bad of [null, 'x', {}, { run: 5 }, { run: '../x' }]) assert.equal(idIn(bad, 'run'), null)
console.log('notify.check: ok')
