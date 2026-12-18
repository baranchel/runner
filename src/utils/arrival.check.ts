// Run: node src/utils/arrival.check.ts
import assert from 'node:assert/strict'
import { newRunArrived } from './arrival.ts'

const r = (id: string, date: string) => ({ id, date })
const old = [r('b', '2026-12-10'), r('a', '2026-12-01')]
assert.equal(newRunArrived(old, [r('c', '2026-12-18'), ...old]), true, 'one new run')
assert.equal(newRunArrived(old, [r('c', '2026-12-10'), ...old]), true, 'a second run on the same day')
assert.equal(newRunArrived([], old), false, 'first load')
assert.equal(newRunArrived(old, [...old]), false, 'an edit')
assert.equal(newRunArrived(old, old.slice(1)), false, 'deleted')
assert.equal(newRunArrived(old, [...old, r('z', '2025-01-01')]), false, 'an older run from a changed start date')
assert.equal(newRunArrived(old, [...['c', 'd', 'e', 'f'].map(i => r(i, '2026-12-18')), ...old]), false, 'bulk sync')
console.log('arrival.check: all passed')
