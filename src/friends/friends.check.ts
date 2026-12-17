// Run: node src/friends/friends.check.ts
import {
  asRun, cleanUsername, DEFAULT_SHARES, initials, mergeFeed, names, sharesText, toggleShare, validUsername, withKudos,
  type FeedItem, type Person,
} from './friends.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

// username: same rule as the DB check
eq(cleanUsername(' @Bar.Anchel_7 '), 'baranchel_7', 'cleaned while typing')
eq(cleanUsername('a'.repeat(30)).length, 20, 'at most 20')
eq(['ab', 'abc', 'a_1', 'a'.repeat(20), 'a'.repeat(21), 'Abc', 'a b', 'דנה', ''].map(validUsername),
  [false, true, true, true, false, false, false, false, false], 'valid usernames')

// sharing
eq(toggleShare(DEFAULT_SHARES, 'map'), [], 'off')
eq(toggleShare(['shoe', 'map'], 'splits'), ['map', 'splits', 'shoe'], 'on, in fixed order')
eq(sharesText([]), 'date, distance, time, pace', 'basics are always shared')
eq(sharesText(['splits', 'map']), 'date, distance, time, pace, map, splits', 'what a request offers')

// names
const p = (id: string, name: string): Person => ({ id, username: id, name })
const [a, b, c, d] = [p('a', 'Dana Katz'), p('b', 'Yoni Levi'), p('c', 'Noa R'), p('d', 'Tal M')]
eq(names([a]), 'Dana Katz', 'one')
eq(names([a, b]), 'Dana Katz and Yoni Levi', 'two')
eq(names([a, b, c]), 'Dana Katz, Yoni Levi and 1 other', 'three')
eq(names([a, b, c, d]), 'Dana Katz, Yoni Levi and 2 others', 'four')
eq(names([a, a, b]), 'Dana Katz and Yoni Levi', 'same person twice')
eq([initials('Dana Katz'), initials('bar'), initials('Mary Ann Smith'), initials(' ')], ['DK', 'B', 'MA', '?'], 'initials')

// feed
const item = (owner: string, id: string): FeedItem => ({
  id, owner, date: '2026-12-16', startedAt: '2026-12-16T06:00:00Z', distanceKm: 8.2, timeSec: 2710, person: p(owner, owner), kudos: 1, mine: false,
})
eq(mergeFeed([item('a', '1')], [item('a', '1'), item('b', '1'), item('a', '2')]).map(x => x.owner + x.id), ['a1', 'b1', 'a2'], 'no doubles; same id of another person stays')
eq([withKudos(item('a', '1'), true).kudos, withKudos(item('a', '1'), false).kudos], [2, 1], 'kudos on; off when never given')
eq(withKudos(withKudos(item('a', '1'), true), false), item('a', '1'), 'given and taken back')

// nothing extra shared → a run without extras
const bare = asRun({ ...item('a', '1') })
eq([bare.avgHr, bare.splits, bare.segments, bare.notes, bare.name], [null, [], null, null, ''], 'only the basics')

console.log('friends checks passed')
