// Run: node src/run/feel.check.ts
import assert from 'node:assert/strict'
import { cleanNote, EFFORT, effortText, feelPatch, NOTE_MAX, stepAt, validRpe } from './feel.ts'

assert.equal(EFFORT.length, 10)
assert.equal(effortText(6), '6 of 10, Fairly hard')

// position in the control: step 10 is at the top, a finger outside it stays on the end step
assert.equal(stepAt(0, 240), 10)
assert.equal(stepAt(239, 240), 1)
assert.equal(stepAt(100, 240), 6)
assert.equal(stepAt(-50, 240), 10)
assert.equal(stepAt(900, 240), 1)

assert.deepEqual([null, 1, 10].map(validRpe), [true, true, true])
assert.deepEqual([0, 11, 5.5, NaN].map(validRpe), [false, false, false, false])

assert.equal(cleanNote('  legs heavy \n'), 'legs heavy')
assert.equal(cleanNote(' \n '), null)
assert.equal(cleanNote('x'.repeat(NOTE_MAX + 5))?.length, NOTE_MAX)

// only what changed is written; null clears
assert.deepEqual(feelPatch({ rpe: 6, notes: 'a' }, 6, 'a '), {})
assert.deepEqual(feelPatch({ rpe: 6, notes: 'a' }, null, 'a'), { rpe: null })
assert.deepEqual(feelPatch({ notes: null }, null, ''), {}, 'a run saved before has no rpe at all')
assert.deepEqual(feelPatch({ notes: null }, 3, 'b'), { rpe: 3, notes: 'b' })
assert.deepEqual(feelPatch({ rpe: 3, notes: 'b' }, 3, ' '), { notes: null })
console.log('feel.check: ok')
