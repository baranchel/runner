// Run: node src/runtypes/runTypes.check.ts
import assert from 'node:assert/strict'
import { inOrder, recolor, usedBy } from './runTypes.ts'

const types = [{ id: 'e', name: 'Easy', hue: 170 }, { id: 'h', name: 'Hills', hue: 120 }, { id: 'l', name: 'Long', hue: 220 }]

assert.deepEqual(recolor(types, 'e', 455), [{ id: 'e', hue: 455 }], 'a free colour changes one type')
assert.deepEqual(recolor(types, 'e', 120), [{ id: 'e', hue: 120 }, { id: 'h', hue: 170 }], 'a used colour swaps')
assert.deepEqual(recolor(types, 'e', 170), [], 'its own colour changes nothing')
assert.deepEqual(recolor(types, 'gone', 120), [], 'an unknown type takes no colour from anyone')
assert.equal(usedBy(types, 'e', 120)?.name, 'Hills')
assert.equal(usedBy(types, 'e', 170), undefined, 'not used by another type')
// two phones changed offline: both types have one colour, and a free colour still parts them
assert.deepEqual(recolor([{ id: 'a', hue: 20 }, { id: 'b', hue: 20 }], 'a', 45), [{ id: 'a', hue: 45 }])

const names = ['Tempo', 'Parkrun', 'Interval', 'Easy', 'Race', 'Commute', 'Long', 'Hills', 'Fartlek']
const mixed = names.map((name, i) => ({ name, hue: i }))
assert.deepEqual(inOrder(mixed).map(t => t.name), ['Race', 'Tempo', 'Hills', 'Easy', 'Long', 'Fartlek', 'Interval', 'Commute', 'Parkrun'])
assert.equal(mixed[0].name, 'Tempo', 'the list given is not changed')
console.log('runTypes.check: all passed')
