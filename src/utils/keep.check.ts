// Run: node src/utils/keep.check.ts
import assert from 'node:assert/strict'
import { keep, keepList } from './keep.ts'

type Item = { id: string; n: unknown }
const a: Item = { id: 'a', n: 1 }, b: Item = { id: 'b', n: [1, 2] }, list = [a, b]
assert.equal(keep(a, { id: 'a', n: 1 }), a)
assert.deepEqual(keep(a, { id: 'a', n: 2 }), { id: 'a', n: 2 })
assert.equal(keepList(list, [{ ...a }, { id: 'b', n: [1, 2] }]), list, 'nothing changed → the same list')
const one = keepList(list, [{ ...a }, { id: 'b', n: [1, 3] }])
assert.ok(one !== list && one[0] === a && one[1] !== b, 'only the changed item is new')
assert.notEqual(keepList(list, [b, a]), list, 'a new order is a change')
assert.deepEqual(keepList(list, [a]), [a], 'removed')
console.log('keep.check: all passed')
