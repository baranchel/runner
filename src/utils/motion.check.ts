// Run: node src/utils/motion.check.ts
import assert from 'node:assert/strict'
import { confetti, nextToMake, STEP_AT, STEP_H, stepHeight, tilt } from './motion.ts'

// podium: gold is the tallest and the last to rise
assert.ok(STEP_H[1] > STEP_H[2] && STEP_H[2] > STEP_H[3], 'heights follow the places')
assert.ok(STEP_AT[3] < STEP_AT[2] && STEP_AT[2] < STEP_AT[1], 'bronze, silver, gold')
assert.equal(stepHeight(1, 1), 172)
assert.equal(stepHeight(3, 0.8), 116, 'small text keeps the height')
assert.equal(stepHeight(3, 1.2), 139)
assert.equal(stepHeight(3, 3), stepHeight(3, 1.3), 'stops growing at 1.3')

// confetti: the same every time, all round, never too far
const bits = confetti(22)
assert.equal(bits.length, 22)
assert.deepEqual(bits, confetti(22))
assert.ok(bits.some(b => b.x < -50) && bits.some(b => b.x > 50) && bits.some(b => b.y < -30) && bits.some(b => b.y > 60), 'flies to all sides')
assert.ok(bits.every(b => Math.hypot(b.x, b.y) < 200))

// share cards
assert.deepEqual(tilt(0), { turn: 0, down: 0, scale: 1 }, 'the middle card is straight')
assert.equal(tilt(1).turn, 8)
assert.equal(tilt(-1).turn, -8)
assert.equal(tilt(3).turn, 8, 'far cards turn no further')
assert.equal(tilt(1).scale, tilt(-1).scale)
assert.ok(tilt(1).scale < 1 && tilt(1).down > 0)

// which picture next: the chosen card, then right, then left; Video uses the Map picture
const map = {}, sticker = {}, numbers = {}, cards = [map, sticker, numbers, map]
assert.equal(nextToMake(0, cards, new Set()), map)
assert.equal(nextToMake(0, cards, new Set([map])), sticker)
assert.equal(nextToMake(0, cards, new Set([map, sticker])), null, 'not further than the neighbours')
assert.equal(nextToMake(1, cards, new Set([sticker])), numbers)
assert.equal(nextToMake(1, cards, new Set([sticker, numbers])), map)
assert.equal(nextToMake(3, cards, new Set([map])), numbers)
assert.equal(nextToMake(2, [null, null, numbers, null], new Set([numbers])), null, 'a run without a route')
console.log('motion.check: all passed')
