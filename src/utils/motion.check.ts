// Run: node src/utils/motion.check.ts
import assert from 'node:assert/strict'
import { confetti, sparks, stacked, SWING, nextToMake, STEP_AT, STEP_H, stepHeight, tilt, rollAt } from './motion.ts'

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

// the medal: each swing is to the other side and smaller, and it ends hanging straight
assert.equal(SWING.at(-1)![0], 100)
assert.equal(SWING.at(-1)![1], 0)
SWING.slice(2, -1).forEach(([at, turn], i) => {
  const [was, before] = SWING[i + 1]
  assert.ok(at > was && Math.sign(turn) === -Math.sign(before) && Math.abs(turn) < Math.abs(before))
})
assert.ok(SWING.every(([, turn]) => Math.abs(turn) <= 12), 'the cut ribbon stays near the top')

// kudos: sparks fly up and to both sides
const fan = sparks(7)
assert.ok(fan.length === 7 && fan.every(p => p.y < 0) && fan.some(p => p.x < -20) && fan.some(p => p.x > 20))

// share cards
assert.deepEqual(tilt(0), { turn: 0, down: 0, scale: 1 }, 'the middle card is straight')
assert.equal(tilt(1).turn, 8)
assert.equal(tilt(-1).turn, -8)
assert.equal(tilt(3).turn, 8, 'far cards turn no further')
assert.equal(tilt(1).scale, tilt(-1).scale)
assert.ok(tilt(1).scale < 1 && tilt(1).down > 0)

// race cards on Home: edges of a page in a frame 361 wide
const edges = (a: number) => { const p = stacked(a, 361), mid = a * 361 + p.shift + 361 / 2, half = 361 * p.scale / 2; return [mid - half, mid + half] }
assert.ok(stacked(0, 361).scale === 1 && Math.abs(stacked(0, 361).shift) < 1e-9, 'the card in the middle fills the frame')
for (let n = 1; n < 20; n++) {
  const a = n / 20, next = edges(a), last = edges(a - 1)
  assert.ok(next[0] - last[1] > 0 && next[0] - last[1] <= 12 + 1e-9, 'the next card follows close behind and never lies on the last one')
  assert.ok(stacked(a, 361).scale < stacked(a - 0.05, 361).scale, 'and grows on its way in')
}
assert.deepEqual(stacked(3, 361), stacked(1, 361))

// which picture next: the chosen card, then right, then left; Video uses the Map picture
const map = {}, sticker = {}, numbers = {}, cards = [map, sticker, numbers, map]
assert.equal(nextToMake(0, cards, new Set()), map)
assert.equal(nextToMake(0, cards, new Set([map])), sticker)
assert.equal(nextToMake(0, cards, new Set([map, sticker])), null, 'not further than the neighbours')
assert.equal(nextToMake(1, cards, new Set([sticker])), numbers)
assert.equal(nextToMake(1, cards, new Set([sticker, numbers])), map)
assert.equal(nextToMake(3, cards, new Set([map])), numbers)
assert.equal(nextToMake(2, [null, null, numbers, null], new Set([numbers])), null, 'a run without a route')
// the wall calendar's page
const w = 370, h = 356, steps = Array.from({ length: 101 }, (_, i) => rollAt(i / 100, w, h))
assert.deepEqual([steps[0].y, steps[0].show, steps[100].y, steps[100].show], [h, 0, 0, 0], 'flat at first, gone at the end, and no paper left either time')
assert.ok(Math.abs(steps[0].turn) < 1e-9 && Math.abs(steps[100].turn) < 1e-9, 'straight at both ends')
assert.ok(steps.every((r, i) => i === 0 || (r.y < steps[i - 1].y && r.band > steps[i - 1].band)), 'only ever up, and the roll gets thicker')
assert.ok(steps[50].turn < 0 && steps[50].show === 1, 'the right side goes first')
assert.ok(Number.isFinite(rollAt(0.5, 0, h).turn), 'before the width is known')
console.log('motion.check: all passed')
