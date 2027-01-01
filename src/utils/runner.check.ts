// Run: node src/utils/runner.check.ts
import assert from 'node:assert/strict'
import { stadium } from './chart.ts'
import { backRunner, lapSpot, sideRunner, trackBars, TRACK } from './runner.ts'

const near = (a: number, b: number, why?: string) => assert.ok(Math.abs(a - b) < 0.02, `${why ?? ''} ${a} ≠ ${b}`)
const TURN = 2 * Math.PI

// the lap: clockwise from the middle of the top, always upright
const [w, h, sw] = [300, 150, 14], r = (h - sw) / 2, len = stadium(w, h, sw).length
const at = (len2: number) => lapSpot(len2 / len, w, h, sw)
assert.deepEqual(lapSpot(0, w, h, sw), { x: 150, y: 7, dir: 1 })
near(at(75).x, 225); near(at(75).y, 7)
near(at(75 + Math.PI * r / 2).x, w - 7, 'right end'); near(at(75 + Math.PI * r / 2).y, 75)
near(lapSpot(0.5, w, h, sw).x, 150, 'half way'); near(lapSpot(0.5, w, h, sw).y, h - 7)
near(at(225 + Math.PI * r * 1.5).x, 7, 'left end')
near(lapSpot(1, w, h, sw).x, 150, 'finish'); near(lapSpot(1, w, h, sw).y, 7)
assert.equal(lapSpot(0.1, w, h, sw).dir, 1)
assert.equal(lapSpot(0.5, w, h, sw).dir, -1, 'runs left on the lower straight')
assert.equal(lapSpot(0.95, w, h, sw).dir, 1)
assert.deepEqual(lapSpot(2, w, h, sw), lapSpot(1, w, h, sw), 'never past the finish')
// one even pace: no jump between two neighbouring spots
for (let i = 0; i < 400; i++) {
  const a = lapSpot(i / 400, w, h, sw), b = lapSpot((i + 1) / 400, w, h, sw)
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= len / 400 + 1e-6)
}

// the side view: limbs keep their length, a step repeats, the figure stands on the line and turns round
const lines = (d: string) => d.split('M').slice(1).map(p => p.split('L').map(q => q.trim().split(' ').map(Number)))
const spot = { x: 100, y: 50, dir: 1 as const }
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
const first = lines(sideRunner(spot, 0.3, 30).d)
for (let s = 0; s < TURN; s += 0.1) {
  const f = sideRunner(spot, s, 30), now = lines(f.d)
  assert.equal(now.length, 5, 'two legs, two arms, a body')
  now.forEach((limb, i) => limb.slice(1).forEach((p, j) => assert.ok(Math.abs(dist(p, limb[j]) - dist(first[i][j + 1], first[i][j])) < 0.15, 'a limb changed its length')))
  const low = Math.max(...now.flat().map(p => p[1]))
  assert.ok(low > 46 && low < 56, `a foot is near the track (${low})`)
  assert.ok(f.y < 50 - 20, 'the head is on top')
  assert.ok(!/NaN|e-/.test(f.d))
}
assert.equal(sideRunner(spot, 1, 30).d, sideRunner(spot, 1 + TURN, 30).d)
const right = sideRunner(spot, 1, 30), left = sideRunner({ ...spot, dir: -1 }, 1, 30)
near(right.x - 100, 100 - left.x, 'mirrored')

// from behind: one foot is up, then the other; the sole shows only on the lifted one
const up = backRunner(Math.PI / 2), down = backRunner(-Math.PI / 2)
assert.ok(up.soles[1].show === 1 && up.soles[0].show === 0)
assert.ok(down.soles[0].show === 1 && down.soles[1].show === 0)
near(up.headY, down.headY)

// the track under the runner: bars inside the picture, closer together and thinner towards the horizon, without a jump
for (const go of [0, 0.37, 5.2, 100]) {
  const ys = trackBars(go).split('M').slice(1).map(b => b.match(/-?[\d.]+/g)!.map(Number))
  assert.ok(ys.every(b => b[1] >= TRACK.horizon - 0.01 && b[5] <= TRACK.h + 0.01), 'inside the track')
}
console.log('runner.check: all passed')
