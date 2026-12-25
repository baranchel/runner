// Run: node src/recap/film.check.ts
import assert from 'node:assert/strict'
import type { Pt } from '../routes/route.ts'
import { recapGrounds } from '../utils/tokens.ts'
import { cardsOf, type Frame, type Look, type Shape } from './cards.ts'
import { filmOf, joined, OPEN, REST, SWEEP } from './film.ts'
import type { YearFacts } from './recap.ts'

const f: YearFacts = {
  year: 2024, running: false, km: 700, runs: 100, sec: 250000, days: Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)),
  each: Array.from({ length: 100 }, (_, i) => 4 + i % 7), when: { hours: Array.from({ length: 24 }, (_, i) => i), weekdays: [1, 2, 3, 4, 5, 6, 7], timed: 100 }, more: { km: 20, than: 2023 },
  month: { best: 4, km: 90, all: [10, 20, 0, 40, 90, 60, 70, 80, 55, 50, 40, 30], running: false }, longest: { id: 'x', km: 21.3, sec: 7966, date: '2024-05-05' },
  types: { typed: 20, list: [{ name: 'Easy', hue: 150, n: 15 }, { name: 'Long', hue: 250, n: 5 }] }, bests: [{ name: '5K', sec: 1400, before: 1450 }, { name: '10K', sec: 3000, before: null }], beaten: 2,
}
const small: YearFacts = { ...f, when: null, month: null, types: null, bests: [], beaten: 0, more: null }
const loop = Array.from({ length: 101 }, (_, i): Pt => [3000 * Math.cos(i / 50 * Math.PI), 4000 * Math.sin(i / 50 * Math.PI)])
/** Without the bars and the sweep. */
const own = ({ over, ...rest }: Frame) => rest
const each = (l: Shape) => { let at = 0; return (l.parts ?? [l.pts.length / 2]).map(n => ({ pts: l.pts.slice(2 * at, 2 * (at += n)), width: l.width, color: l.color, fill: !!l.fill })) }

for (const look of ['bold', 'light'] as Look[]) for (const facts of [f, small]) for (const route of [null, loop]) {
  const cards = cardsOf(facts, look, 'km', route), film = filmOf(cards, 2024, look), n = cards.length
  assert.equal(n, facts === f ? 9 : 5)
  assert.equal(film.ms, OPEN + cards.reduce((a, c) => a + c.ms + REST, 0), 'length')
  assert.ok(film.ms < 60000, 'an Instagram story ends after a minute')
  assert.equal(film.cardAt(0), -1)
  cards.forEach((c, i) => {
    assert.equal(film.cardAt(film.starts[i] - 1), i - 1); assert.equal(film.cardAt(film.starts[i]), i, 'order')
    assert.deepEqual(own(film.at(film.starts[i] + 1)), own(c.at(1)))
    assert.deepEqual(own(film.at(film.starts[i] + c.ms)), own(c.at(Infinity)), 'then it rests')
    for (const x of [0, REST - SWEEP - 1]) assert.deepEqual(film.at(film.calm(film.starts[i] + c.ms + x)), film.at(film.starts[i] + c.ms + x), 'calm')
    // a tap in the story
    const next = film.starts[i + 1] ?? film.ms, before = i ? film.starts[i - 1] : 0
    assert.deepEqual([film.jump(film.starts[i] + 100, 1), film.jump(film.starts[i] + 100, -1), film.jump(film.starts[i] + 1300, -1)], [next, before, film.starts[i]], 'jump')
    const calm = (n: number) => { const k = Math.max(0, Math.min(film.starts.length - 1, n)); return film.starts[k] + cards[k].ms }
    assert.deepEqual([film.jump(calm(i), 1, true), film.jump(calm(i), -1, true), film.jump(0, 1, true)], [calm(i + 1), calm(i - 1), calm(0)], 'jump, still')
    // the bar of this card is full, the next one hasn't begun
    const bars = film.at(film.starts[i] + c.ms).over!.filter(l => l.width === 4)
    assert.equal(bars.length, n + i + 1)
    // at the change the lanes hide every corner and the middle
    const lanes = film.at(film.starts[i]).over!.filter(l => l.width === 128)
    for (let x = 0; x <= 360; x += 20) for (let y = 0; y <= 640; y += 20) {
      assert.ok(lanes.some(({ pts: [x0, y0, x1, y1], width }) => {
        const k = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)))
        return Math.hypot(x - x0 - k * (x1 - x0), y - y0 - k * (y1 - y0)) <= width / 2
      }), `uncovered at ${x}, ${y}, card ${i}`)
    }
    assert.ok(!film.at(film.starts[i] + SWEEP).over!.some(l => l.width === 128), 'and are gone again')
  })
  assert.deepEqual(own(film.at(film.ms)), own(cards[n - 1].at(Infinity)), 'ends on the finished last card')
  assert.deepEqual(film.at(film.ms + 5000), film.at(film.ms))

  // the file: every picture is the preview's
  const shots = film.shots(30)
  assert.equal(shots.reduce((a, s) => a + s.times, 0), Math.ceil(film.ms / 1000 * 30))
  assert.equal(shots.filter(s => s.times > 1).length, n, 'one long picture per card')
  let at = 0, most = 0
  for (const { scene, times } of shots) {
    for (const k of [0, times - 1]) {
      const real = film.at((at + k) * 1000 / 30)
      assert.deepEqual(scene.lines.flatMap(each), real.lines.flatMap(l => each(l)), 'joined lines draw the same'); assert.deepEqual(scene.over!.flatMap(each), real.over!.flatMap(l => each(l)))
      assert.deepEqual(scene.texts, real.texts)
    }
    for (const l of [...scene.lines, ...scene.over!]) {
      assert.equal(l.parts!.reduce((a, b) => a + b), l.pts.length / 2); assert.ok(l.pts.every(Number.isFinite)); assert.match(l.color, /^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/)
    }
    for (const t of scene.texts) assert.ok(!/NaN|undefined|Infinity/.test(t.text) && (t.opacity ?? 1) >= 0 && (t.opacity ?? 1) <= 1 && (t.scale ?? 1) > 0, t.text)
    most = Math.max(most, scene.lines.length + scene.over!.length)
    at += times
  }
  assert.ok(most <= 160, `${most} lines in one picture`)
}
const a: Shape = { pts: [0, 0, 1, 1], width: 2, color: '#000000' }
assert.deepEqual(joined([a, a, { ...a, color: '#00000080' }, { ...a, color: '#00000080' }, { ...a, fill: true }, { ...a, fill: true }]).map(l => l.parts), [[2, 2], [2], [2], [2], [2]])
assert.deepEqual(a.pts, [0, 0, 1, 1], 'the card keeps its own lines')
assert.ok(recapGrounds.bold.length > 1)
console.log('film.check: all passed')
