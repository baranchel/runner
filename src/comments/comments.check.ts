// node src/comments/comments.check.ts
import assert from 'node:assert/strict'
import { agoText, facesOf, MAX, READY, readyLeft, shownCount, whereTo, type Comment } from './comments.ts'

const c = (text: string, mine: boolean): Comment => ({ id: text, text, mine, createdAt: '2027-01-01T10:00:00Z', person: { id: 'x', username: 'x', name: 'X' } })
assert.deepEqual(readyLeft([]), [...READY])
assert.deepEqual(readyLeft([c('Great run!', true), c('Strong pace!', false), c('hi', true)]), READY.slice(1), 'only what I sent leaves the buttons')
assert.ok(READY.every(t => t.length <= MAX && t === t.trim()))

const now = new Date(2027, 0, 1, 12, 0, 0), before = (sec: number) => new Date(now.getTime() - sec * 1000).toISOString()
assert.deepEqual([-5, 20, 60, 59 * 60, 3600, 23 * 3600, 24 * 3600, 6 * 86400].map(s => agoText(before(s), now)), ['now', 'now', '1 min', '59 min', '1 h', '23 h', '1 d', '6 d'])
assert.equal(agoText(new Date(2026, 11, 20, 9).toISOString(), now), 'Dec 20, 2026', 'another year')
assert.equal(agoText(new Date(2027, 0, 1, 9).toISOString(), new Date(2027, 1, 1)), 'Jan 1')

// the number under a run: what the page learned, until the server says something new
assert.equal(shownCount(2, undefined), 2)
assert.equal(shownCount(undefined, undefined), 0, 'a server without the migration')
assert.equal(shownCount(2, { was: 2, n: 3 }), 3, 'I wrote one')
assert.equal(shownCount(5, { was: 2, n: 3 }), 5, 'loaded again meanwhile')

const known = { friends: ['f', 'both'], coaches: ['c'], trainees: ['t', 'both'] }
assert.deepEqual(['f', 'c', 't', 'both', 'z'].map(id => whereTo(id, known)), ['person', 'person', 'trainee', 'trainee', 'profile'])
const p = (id: string) => ({ id, username: id, name: id })
assert.deepEqual(facesOf(['a', 'b', 'c', 'd', 'e'].map(p)), { n: 5, shown: [p('e'), p('d')], more: 3 }, 'the last two')
assert.deepEqual(facesOf(['a', 'a', 'a'].map(p)), { n: 3, shown: [p('a')], more: 2 }, 'one person, three comments')
assert.deepEqual([facesOf([]), facesOf([p('a')]).more], [{ n: 0, shown: [], more: 0 }, 0])
console.log('comments.check: ok')
