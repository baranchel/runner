// Run: node src/share/scene.check.ts
import assert from 'node:assert/strict'
import type { Pt } from '../routes/route.ts'
import { toTrack, type Fix } from '../routes/track.ts'
import { runTypeColor, typePalette } from '../utils/tokens.ts'
import { mapScene, NO_TYPE, numbersOf, stickerScene, videoFrame, videoLength, videoOf, type Scene } from './scene.ts'

const run = { distanceKm: 10.02, timeSec: 3126 }
const loop = Array.from({ length: 301 }, (_, i): Pt => [3e7 + 4000 * Math.cos(i / 150 * Math.PI), 2e7 + 2500 * Math.sin(i / 150 * Math.PI)])
const wide: Pt[] = [[3e7, 2e7], [3e7 + 20000, 2e7]], tall: Pt[] = [[3e7, 2e7], [3e7, 2e7 + 20000]], tiny: Pt[] = [[3e7, 2e7], [3e7 + 5, 2e7 + 5]]

assert.deepEqual(numbersOf(run, 'km'), ['10.02 km', '52:06', '5:12/km'])
assert.deepEqual(numbersOf(run, 'mi'), ['6.23 mi', '52:06', '8:22/mi'])
assert.deepEqual(numbersOf({ distanceKm: 0, timeSec: 60 }, 'km')[2], '0:00/km', 'no NaN or Infinity')

/** Lines, dots and (by a generous guess of their width) texts lie inside the picture; no NaN. */
function inside(s: Scene, what: string) {
  const ok = (x: number, y: number, rx: number, ry: number) =>
    assert.ok(x - rx >= -0.01 && x + rx <= s.width + 0.01 && y - ry >= -0.01 && y + ry <= s.height + 0.01, `${what}: ${x}, ${y} of ${s.width} × ${s.height}`)
  for (const l of s.lines) for (let i = 0; i < l.pts.length; i += 2) ok(l.pts[i], l.pts[i + 1], l.width / 2, l.width / 2)
  for (const d of s.dots) ok(d.x, d.y, d.r, d.r)
  for (const t of s.texts) ok(t.x, t.y, t.text.length * t.size * 0.31, t.size * 0.6)
}
const long = { distanceKm: 100.55, timeSec: 45_296 }
for (const [name, line] of Object.entries({ loop, wide, tall, tiny })) for (const r of [run, long]) {
  const m = mapScene(r, line, '#ff0000', 'km')
  inside(m, `map ${name}`); inside(stickerScene(r, line, 'km'), `sticker ${name}`)
  for (const l of m.lines) for (let i = 1; i < l.pts.length; i += 2) assert.ok(l.pts[i] < m.map!.height, 'the route stays on the map, not on the strip')
  const [a, b, c] = m.texts, room = (t: typeof a) => t.text.length * t.size * 0.29
  assert.ok(a.x + room(a) < b.x - room(b) && b.x + room(b) < c.x - room(c), 'the three numbers do not touch')
  assert.deepEqual([m.width * m.scale, m.height * m.scale], [1080, 1920])
  assert.ok(Math.abs(m.map!.rect[2] / m.map!.rect[3] - m.width / m.map!.height) < 1e-6, 'the map is not stretched')
}
const plain = stickerScene(long, null, 'km')
inside(plain, 'numbers')
assert.deepEqual([plain.lines, plain.dots, plain.map, plain.fill], [[], [], null, null])
assert.ok(stickerScene(run, loop, 'km').height > plain.height)

// Video: one fix a second round a circle, so at an even pace, 10 splits of 300 s
const circle = (n: number) => Array.from({ length: n + 1 }, (_, i): Pt => [3e7 + 3000 * Math.cos(2 * i / n * Math.PI), 2e7 + 3000 * Math.sin(2 * i / n * Math.PI)])
const ring = circle(300), fixes = circle(3000).map(([x, y], sec): Fix => ({ x, y, sec }))
const track = toTrack(fixes, Array.from({ length: 10 }, (_, i) => ({ km: i + 1, timeSec: 300 })), 3000)!
const real = { distanceKm: 10, timeSec: 3000 }, v = videoOf(real, ring, track, '#ff0000', 'km')
assert.equal(v.frames.length, 900 * 3); assert.equal(v.numbers.length, 900 * 3); assert.equal(v.lastFrames, 45); assert.equal(v.fps, 30)
assert.deepEqual(v.numbers.slice(0, 3), ['0 km', '0:00', '5:00/km'])
assert.deepEqual(v.numbers.slice(-3), ['10 km', '50:00', '5:00/km'])
assert.deepEqual(v.last, mapScene(real, ring, '#ff0000', 'km'), 'ends on the Map picture')
assert.equal(v.frames.at(-3), v.path.length / 2, 'the whole route has its colour at the end')
assert.ok(v.path.length / 2 < 400, 'not one point per second')
const meters = (s: string) => parseFloat(s) * (s.endsWith(' m') ? 1 : 1000)
for (let i = 3; i < v.frames.length; i += 3) {
  assert.ok(v.frames[i] >= v.frames[i - 3], 'the colour never goes back')
  assert.ok(meters(v.numbers[i]) >= meters(v.numbers[i - 3]), 'nor the distance')
}
inside(v.base, 'video')
assert.deepEqual(v.base.texts.map(t => t.text), ['Soleprint'], 'the numbers are drawn per frame')
for (const c of [NO_TYPE, ...typePalette.map(t => runTypeColor(t.hue))]) assert.notEqual(v.base.lines[1].color.toLowerCase(), c.toLowerCase(), 'the progress can be seen')
assert.ok(v.last.lines[0].pts.length / 2 < 300, 'no more points than can be seen')
const edited = videoOf({ distanceKm: 8, timeSec: 2880 }, ring, track, '#ff0000', 'km')
assert.deepEqual(edited.numbers.slice(-3), ['8 km', '48:00', '6:00/km'], 'an edited run ends at its edited numbers')
assert.ok([...v.frames, ...v.path].every(Number.isFinite))

// the preview in the app shows what the file has
const f0 = videoFrame(v, 0), mid = videoFrame(v, 450), end = videoFrame(v, 900)
assert.deepEqual(mid.texts.map(t => t.text), v.numbers.slice(1350, 1353))
assert.equal(mid.lines[0].pts.length, 2 * v.frames[1350] + 2, 'the passed part, up to the runner')
assert.deepEqual(mid.lines.at(-1)!.pts.slice(0, 2), [v.frames[1351], v.frames[1352]], 'the runner is on top')
assert.deepEqual([end.lines[0].pts, end.lines.length], [v.path, 5], 'finished: the whole route, start and end, no runner')
assert.deepEqual(end.texts.map(t => t.text), ['10 km', '50:00', '5:00/km'])
assert.deepEqual([videoFrame(v, -5), videoFrame(v, 5000)], [f0, end], 'never outside')
assert.deepEqual(videoLength(v), { pictures: 945, sec: 31.5 })
console.log('scene.check: all passed')
