// Run: node src/friends/friends.check.ts
import {
  asRun, byDay, cleanUsername, dayTitle, DEFAULT_SHARES, inFeed, initials, justFriends, kudosByRun, linkMode, mapLinks, mergeFeed, names, removeFriendText, sharedSummary, sharesText, toChoose, toggleShare,
  validUsername, waiting, willSee, withKudos, type FeedItem, type Link, type Person, linkText, matchParts } from './friends.ts'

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
eq(DEFAULT_SHARES, [], 'nothing extra until it is switched on')
eq(toggleShare(['route'], 'route'), [], 'off')
eq(toggleShare(['shoe', 'route'], 'splits'), ['route', 'splits', 'shoe'], 'on, in fixed order')
eq(toggleShare(['shoe', 'notes'], 'effort'), ['notes', 'effort', 'shoe'], 'effort is its own switch')
eq(sharesText(['effort']), 'date, distance, time, pace, effort', 'effort by name')
eq(sharesText([]), 'date, distance, time, pace', 'basics are always shared')
eq(sharesText(['photo']), 'date, distance, time, pace, photos', 'the photo switch')
eq(sharesText(['splits', 'route']), 'date, distance, time, pace, map, splits', 'what a request offers')

// names
const p = (id: string, name: string): Person => ({ id, username: id, name })
const [a, b, c, d] = [p('a', 'Dana Katz'), p('b', 'Yoni Levi'), p('c', 'Noa R'), p('d', 'Tal M')]
eq(names([a]), 'Dana Katz', 'one')
eq(names([a, b]), 'Dana Katz and Yoni Levi', 'two')
eq(names([a, b, c]), 'Dana Katz, Yoni Levi and 1 other', 'three')
eq(names([a, b, c, d]), 'Dana Katz, Yoni Levi and 2 others', 'four')
eq(names([a, a, b]), 'Dana Katz and Yoni Levi', 'same person twice')
eq([initials('Dana Katz'), initials('bar'), initials('Mary Ann Smith'), initials(' ')], ['DK', 'B', 'MA', '?'], 'initials')

// one place per person
const l = (person: Person, shares: Link['shares'], coachesMe = false, coachedByMe = false): Link => ({ person, shares, coachesMe, coachedByMe })
const links = [l(a, ['route']), l(b, null, true), l(c, [], false, true), l(d, null)]  // friend, my coach, my trainee, stopped coaching me
const ids = (x: Link[]) => x.map(y => y.person.id)
eq(ids(inFeed(links)), ['a', 'b', 'd'], 'feed: everyone but my trainee')
eq(ids(justFriends(links, [b])), ['a', 'd'], 'friends list: no coach, no trainee')
eq(ids(justFriends(links, [])), ['a', 'b', 'd'], 'the coach list did not load: the coach is still somewhere')
eq([l(a, ['route']), l(a, null, false, true), l(a, null)].map(willSee),
  ['You will see: date, distance, time, pace, map.', 'You already see all their runs as their coach.', 'Dana chooses what you see after you accept.'], 'request text')
eq(ids(toChoose(links)), ['d'], 'only the former coach waits for my choice')
eq(ids(toChoose([l(a, null, false, true), l(b, null, true, true)])), ['a'], 'I still coach them, they stopped coaching me')
eq(links.map(linkMode), ['edit', 'coach', 'edit', 'choose'], 'sharing page; an empty choice is a choice')
eq(links.map(x => removeFriendText(x).includes('kudos')), [true, false, false, true], 'kudos go only with the last link')

// feed
const item = (owner: string, id: string): FeedItem => ({
  id, owner, date: '2026-12-16', startedAt: '2026-12-16T06:00:00Z', distanceKm: 8.2, timeSec: 2710, person: p(owner, owner), kudos: 1, mine: false,
})
eq(mergeFeed([item('a', '1')], [item('a', '1'), item('b', '1'), item('a', '2')]).map(x => x.owner + x.id), ['a1', 'b1', 'a2'], 'no doubles; same id of another person stays')
eq([withKudos(item('a', '1'), true).kudos, withKudos(item('a', '1'), false).kudos], [2, 1], 'kudos on; off when never given')
eq(withKudos(withKudos(item('a', '1'), true), false), item('a', '1'), 'given and taken back')

// days
const now = new Date(2026, 11, 19, 0, 5)
eq(['2026-12-19', '2026-12-18', '2026-12-17', '2025-12-31', '2026-12-20'].map(x => dayTitle(x, now)),
  ['Today', 'Yesterday', 'Thu, Dec 17', 'Wed, Dec 31, 2025', 'Sun, Dec 20'], 'day titles; a friend can already be in tomorrow')
eq(dayTitle('2026-03-28', new Date(2026, 2, 29, 12)), 'Yesterday', 'across a clock change')
const on = (id: string, date: string) => ({ ...item('a', id), date })
const days = byDay([on('1', '2026-12-19'), on('2', '2026-12-19'), on('3', '2026-12-18'), on('4', '2026-12-19')], now)
eq(days.map(x => [x.title, x.data.map(y => y.id).join()]), [['Today', '1,2'], ['Yesterday', '3'], ['Today', '4']], 'feed order kept')
eq(new Set(days.map(x => x.key)).size, 3, 'a day that comes twice has its own key')

// bell
const kudo = (person: Person, runId: string) => ({ person, runId, createdAt: '2026-12-19T06:00:00Z' })
eq(kudosByRun([kudo(a, 'r2'), kudo(b, 'r1'), kudo(c, 'r2')]).map(x => [x.runId, names(x.people)]), [['r2', 'Dana Katz and Noa R'], ['r1', 'Yoni Levi']], 'one row per run')
const home = { friends: [l(a, ['route'])], received: [], sent: [l(d, [])], kudos: [] }
eq([waiting(null, 0), waiting(null, 1), waiting(home, 0), waiting({ ...home, received: [l(b, [])] }, 0), waiting({ ...home, kudos: [kudo(a, 'r')] }, 0), waiting({ ...home, friends: links }, 0)],
  [false, true, false, true, true, true], 'what lights the bell; a sent request does not')
eq(waiting({ ...home, comments: [kudo(a, 'r')] }, 0), true, 'a new comment lights the dot')
// maps
const askHome = { friends: [l(a, ['hr']), l(b, null, true), l(c, ['route'], false, true), l(d, null)], received: [], sent: [l(p('e', 'Eli'), []), l(p('f', 'Fay'), null)], kudos: [] }
eq(mapLinks(askHome).map(x => [x.link.person.id, x.waiting]), [['a', false], ['c', false], ['e', true]], 'no coach, nobody without a choice; my own requests too')
eq([waiting({ ...home, askMaps: true }, 0), waiting({ ...home, askMaps: false }, 0)], [true, false], 'the maps question lights the bell')
eq([waiting(null, 0, 1), waiting(home, 0, 0)], [true, false], 'a new target lights the bell')
eq([sharedSummary([]), sharedSummary(['route', 'hr'])], ['Basics only', 'Basics + 2 more'], 'sharing in short')

// nothing extra shared → a run without extras
const bare = asRun({ ...item('a', '1') })
eq([bare.avgHr, bare.splits, bare.segments, bare.notes, bare.name], [null, [], null, null, ''], 'only the basics')

eq(matchParts('dana_runs', 'run'), ['dana_', 'run', 's'], 'search: the match in the middle')
eq([matchParts('runner', 'run'), matchParts('noa', 'x'), matchParts('noa', '')], [['', 'run', 'ner'], ['noa', '', ''], ['noa', '', '']], 'search: start, none, nothing typed')
const how = (relation: 'none' | 'sent' | 'received' | 'friend', coaching: 'none' | 'sent' | 'coach' = 'none', coachesMe = false) => linkText({ relation, coaching, coachesMe })
eq([how('none'), how('friend'), how('sent'), how('received'), how('friend', 'coach'), how('none', 'sent'), how('friend', 'none', true)],
  [null, 'Friends', 'Requested', 'Wants to be your friend', 'Your trainee', 'Coach request sent', 'Your coach'], 'search: how we are connected')
console.log('friends checks passed')
