// Run: node src/utils/chart.check.ts
import assert from 'node:assert/strict'
import { paceShare, stadium, topRound } from './chart.ts'

const o = stadium(300, 120, 20)   // straights 180, radius 50
assert.equal(o.d, 'M 150 10 H 240 A 50 50 0 0 1 240 110 H 60 A 50 50 0 0 1 60 10 Z')
assert.ok(Math.abs(o.length - (360 + 100 * Math.PI)) < 1e-9, 'two straights + one circle')
assert.equal(topRound(0, 10, 10, 20), 'M 0 30 V 14 Q 0 10 4 10 H 6 Q 10 10 10 14 V 30 Z')
assert.equal(topRound(0, 10, 4, 1), 'M 0 11 V 11 Q 0 10 1 10 H 3 Q 4 10 4 11 V 11 Z', 'a tiny bar keeps its height')
assert.equal(paceShare(300, 300, 360), 1, 'the fastest is full')
assert.equal(paceShare(360, 300, 360), 0.35)
assert.ok(paceShare(305, 300, 306) > 0.9, 'even splits look even')
assert.ok(paceShare(330, 300, 900) < 0.95 && paceShare(900, 300, 900) === 0.35, 'one walked km leaves the others readable')
assert.equal(paceShare(280, 300, 360), 1, 'a quick last bit is not longer than full')
console.log('chart.check: all passed')
