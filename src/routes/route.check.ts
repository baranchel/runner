// Run: node src/routes/route.check.ts
import assert from 'node:assert/strict'
import { FINE, frame, project, simplify, toRoute, WORLD, type Pt } from './route.ts'

assert.deepEqual(project(0, 0), [WORLD / 2, WORLD / 2])
const [x, y] = project(32.08, 34.78)
assert.ok(x > WORLD / 2 && y < WORLD / 2, 'north-east is right and up')

// Simplify keeps corners, drops points on a straight line
assert.deepEqual(simplify([[0, 0], [50, 1], [100, 0], [100, 50], [100, 100]], 5), [[0, 0], [100, 0], [100, 100]])
assert.deepEqual(simplify([[0, 0], [100, 0], [0, 0]], 5), [[0, 0], [100, 0], [0, 0]], 'out and back keeps the turn')

const t = (i: number) => new Date(1_700_000_000_000 + i * 1000)
const loc = (latitude: number, longitude: number, i: number, horizontalAccuracy = 5) => ({ latitude, longitude, date: t(i), horizontalAccuracy })
assert.equal(toRoute([]), null, 'no route')
assert.equal(toRoute([{ locations: [loc(32, 34, 0)] }]), null, 'one point')
assert.equal(toRoute([{ locations: [loc(32, 34, 0), loc(32, 34, 1)] }]), null, 'never moved')
assert.equal(toRoute([{ locations: [loc(32, 34, 0), loc(50, 10, 1, 900), loc(32, 34.01, 2), loc(10, 10, 3, -1)] }])!.length, 2, 'bad fixes are dropped')
assert.deepEqual(toRoute([{ locations: [loc(32, 34.02, 5)] }, { locations: [loc(32, 34, 1), loc(32, 34.01, 2)] }]),
  [project(32, 34), project(32, 34.02)], 'parts are joined by time')

// Frame: inside the padding, centred, same shape as the picture
const long: Pt[] = [[1e7, 2e7], [1e7 + 8000, 2e7 + 1000]]
const f = frame(long, 84, 84, 10)
assert.equal(f.d, 'M10.0 38.0L74.0 46.0')
assert.deepEqual(f.ends.map(p => p.map(Math.round)), [[10, 38], [74, 46]], 'start and finish')
const tall = frame([[1e7, 2e7], [1e7 + 100_000, 2e7 + 100_000]], 400, 540, 20, 110, 230)
assert.ok(tall.ends[0][1] >= 130 - 1e-6 && tall.ends[1][1] <= 290 + 1e-6, 'the route stays between the bar and the numbers')
assert.ok(Math.abs(tall.rect.w / tall.rect.h - 400 / 540) < 1e-9, 'the picture keeps its shape')
assert.ok(Math.abs(f.rect.w - f.rect.h) < 1e-15)
const wide = frame(long, 343, 200, 24)
assert.ok(Math.abs(wide.rect.w / wide.rect.h - 343 / 200) < 1e-9)
const tiny = frame([[1e7, 1e7], [1e7 + 20, 1e7]], 84, 84, 10)
assert.ok(Math.abs(tiny.length - (tiny.ends[1][0] - tiny.ends[0][0])) < 0.11, 'length of a straight line')
{ const c = frame([[1e7, 2e7], [1e7 + 3e4, 2e7], [1e7 + 3e4, 2e7 + 4e4]], 400, 400, 20); assert.ok(Math.abs(c.length - 7e4 / c.perPt) < 0.3, 'length round a corner') }
assert.ok(Math.abs(tiny.rect.w * 40_075_017 - 400) < 1, 'never closer than 400 m')

// A two-hour run stays small
const many = Array.from({ length: 7200 }, (_, i) => loc(32 + Math.sin(i / 500) / 50, 34 + i / 100_000 + Math.sin(i) / 1e5, i))
const n = toRoute([{ locations: many }])!.length
assert.ok(n > 20 && n < 400, `${n} points`)
const fine = toRoute([{ locations: many }], FINE)!
assert.ok(fine.length > n, 'the live map gets a sharper line')
assert.deepEqual([fine[0], fine[fine.length - 1]], [project(many[0].latitude, many[0].longitude), project(many[7199].latitude, many[7199].longitude)])
console.log('route.check: all passed')
