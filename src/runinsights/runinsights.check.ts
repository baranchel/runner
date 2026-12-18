// Run: node src/runinsights/runinsights.check.ts
import type { Run, Segment, Split } from '../types/index.ts'
import { drift, earlier, fastestKm, findings, kmAt, longest, quickest, reps, split, timeBetween, weather } from './rules.ts'
import { BANNED } from '../insights/phrases.ts'
import { pickShown, runInsights } from './index.ts'
import { PHRASES, word } from './phrases.ts'
import type { RunFinding } from './rules.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const run = (o: Partial<Run> = {}): Run => ({
  id: 'r1', healthkitUuid: 'r1', typeId: null, name: 'Run', date: '2026-12-01', startedAt: null,
  distanceKm: 8, timeSec: 2400, avgHr: 140, maxHr: 170, minHr: 100, elevGain: null, cadence: null, strideM: null, calories: null,
  source: 'apple_health', notes: null, segments: null, splits: [], splitsMi: null, weather: null,
  hrHist: null, hrCurve: null, needsType: false, shoeId: null, subType: null, ...o,
})
/** Whole-km splits from a list of s/km paces (+ optional partial last km). */
const kms = (paces: number[], last?: { km: number; sec: number }): Split[] => [
  ...paces.map((p, i) => ({ km: i + 1, timeSec: p, avgHr: null })),
  ...(last ? [{ km: paces.length + last.km, timeSec: last.sec, avgHr: null }] : []),
]
const seg = (o: Partial<Segment>): Segment => ({ type: 'rep', label: 'Step', distanceKm: 1, timeSec: 240, avgHr: null, ...o })

// ─── helpers ─────────────────────────────────────────────────────────────────
eq(timeBetween(kms([300, 320]), 0, 1), 300, 'time in km 0–1')
eq(timeBetween(kms([300, 320]), 0.5, 1.5), 310, 'half of each split')
eq(kmAt(kms([300, 320]), 460), 1.5, '300 s + half of 320 s → 1.5 km')

// ─── split ───────────────────────────────────────────────────────────────────
eq(split(run({ splits: kms([300, 300, 300, 290, 290, 290]) }))?.direction, 'down', 'second half 10 s/km quicker → negative split')
eq(split(run({ splits: kms([300, 300, 300, 290, 290, 290]) }))?.score, 1, 'score = 10 ÷ 10')
eq(split(run({ splits: kms([300, 300, 300, 291, 291, 291]) }))?.direction, 'steady', '9 s/km → even pacing')
eq(split(run({ splits: kms([300, 300, 300, 315, 315, 315]) }))?.values, { delta: '15 sec/km' }, 'fade: 15 s/km slower')
eq(split(run({ splits: kms([300, 300]) })), null, 'under 3 km → none')
eq(split(run({ splits: kms([300, 300, 300, 300, 300]), segments: [seg({}), seg({ type: 'rest' }), seg({}), seg({})] })), null, 'interval run → none')
eq(split(run({ splits: kms([300, 300, 300, 300, 300]), segments: [seg({}), seg({}), seg({})] }))?.key, 'split',
  'same-pace steps with no recovery are not intervals')
eq(split(run({ splits: kms([300, 300, 300, 300, 300]) }))?.values, { delta: '1 sec/km' }, 'dead even reads "within 1", not 0')
// partial last km: 5.5 km, halves split at 2.75 km
eq(Math.round(split(run({ splits: kms([300, 300, 300, 300, 300], { km: 0.5, sec: 150 }) }))!.score * 10), 0, '5.5 km all 300 s/km → even')

// ─── fastestKm ───────────────────────────────────────────────────────────────
eq(fastestKm(run({ splits: kms([300, 280, 310], { km: 0.4, sec: 100 }) }))?.values, { km: '2', pace: '4:40/km', unit: 'km' }, 'km 2 is fastest; partial ignored')
eq(fastestKm(run({ splits: [] })), null, 'no splits → none')
eq(fastestKm(run({ splits: kms([300]) }))?.score, 0.5, 'fixed low score')

// ─── drift ───────────────────────────────────────────────────────────────────
/** 80 slices: HR a for the first 40, b for the last 40 (min = max). */
const curve = (a: number, b: number): [number, number][] => Array.from({ length: 80 }, (_, i) => (i < 40 ? [a, a] : [b, b]))
const steady8 = kms([300, 300, 300, 300, 300, 300, 300, 300])   // 8 km, 40 min
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(140, 147) }))?.direction, 'up', '140 → 147 = 5 % → up')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(140, 147) }))?.values, { pct: '5 %' }, 'pct slot')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(140, 144) }))?.direction, 'steady', '≈ 2.9 % → held steady')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(150, 140) }))?.direction, 'down', 'HR fell 6.7 %')
eq(drift(run({ splits: steady8, timeSec: 1100, hrCurve: curve(140, 150) })), null, 'under 20 min → none')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: curve(140, 150), segments: [seg({}), seg({ type: 'rest' }), seg({}), seg({})] })),
  null, 'interval run → none')
eq(drift(run({ splits: steady8, timeSec: 2400, hrCurve: null })), null, 'no HR → none')
eq(drift(run({ splits: kms([300, 300, 300, 300, 300, 270, 270, 270]), timeSec: 2310, hrCurve: curve(140, 150) })), null,
  'last third 10 % quicker → paces differ → none')

// ─── history ─────────────────────────────────────────────────────────────────
const T = { e: { name: 'Easy' }, l: { name: 'Long' }, i: { name: 'Interval run' } }
const old = (id: string, date: string, o: Partial<Run> = {}) => run({ id, date, ...o })
const me = run({ id: 'me', date: '2026-12-01', distanceKm: 12, timeSec: 3600, typeId: 'e' })

// earlier = started before this run; later runs never count
eq(earlier(me, [me, old('a', '2026-11-01'), old('b', '2026-12-05')]).map(r => r.id), ['a'], 'only earlier runs')
eq(earlier(run({ id: 'x', date: '2026-12-01', startedAt: '2026-12-01T18:00:00Z' }),
  [run({ id: 'y', date: '2026-12-01', startedAt: '2026-12-01T07:00:00Z' })]).map(r => r.id), ['y'], 'same day, earlier start counts')

const three = [old('a', '2026-11-20', { distanceKm: 5 }), old('b', '2026-11-25', { distanceKm: 6 }), old('c', '2026-11-28', { distanceKm: 7 })]
eq(longest(me, three, T)?.values, { since: 'yet' }, 'nothing longer → yet')
eq(longest(me, three, T)?.score, 2, 'record = 2')
eq(longest(me, three.slice(0, 2), T), null, 'under 3 earlier runs → none')
eq(longest(me, [...three, old('z', '2026-11-10', { distanceKm: 15 })], T), null, 'longer run 21 days ago → none')
const lng = longest(me, [...three, old('z', '2026-08-03', { distanceKm: 15, typeId: 'l' })], T)!
eq(lng.values, { since: 'since Aug 3 (a Long run)' }, 'other type named')
eq(lng.link, { to: 'run', id: 'z' }, 'links the longer run')
eq(Math.round(lng.score * 100), 133, '120 days ÷ 90')
eq(longest(me, [...three, old('z', '2025-08-03', { distanceKm: 15, typeId: 'e' })], T)?.values,
  { since: 'since Aug 3, 2025' }, 'same type not named; other year shown; score capped')
eq(longest(me, [...three, old('z', '2026-08-03', { distanceKm: 15, typeId: 'i' })], T)?.values.since,
  'since Aug 3 (an Interval run)', 'an + trailing "run" not doubled')
eq(longest(me, [...three, old('z', '2026-08-03', { distanceKm: 15, typeId: 'r' })], { r: { name: 'Run' } })?.values.since,
  'since Aug 3', 'a type named "Run" → no note')
eq(longest(me, [...three, old('z', '2026-08-03', { distanceKm: 12 })], T)?.link, { to: 'run', id: 'z' }, 'an equal distance is no record')
eq(longest(me, [...three, old('z', '2026-11-02', { distanceKm: 15 })], T), null, '29 days → none')
eq(longest(me, [...three, old('z', '2026-11-01', { distanceKm: 15 })], T)?.link, { to: 'run', id: 'z' }, '30 days → since')
eq(longest(run({ id: 'me', distanceKm: 0 }), three, T), null, '0 km → none')

// quickest: only runs within ±15 % of 12 km (10.2–13.8), needs 3
const sim = (id: string, date: string, km: number, sec: number) => old(id, date, { distanceKm: km, timeSec: sec })
const similar = [sim('a', '2026-11-01', 11, 3500), sim('b', '2026-11-08', 12, 3800), sim('c', '2026-11-15', 13, 4100)]
eq(quickest(me, similar, T)?.values, { since: 'yet' }, '300 s/km beats all similar runs')
eq(quickest(me, [...similar, sim('q', '2026-11-20', 5, 1000)], T)?.values, { since: 'yet' }, 'a quicker 5K is not similar')
eq(quickest(me, similar.slice(0, 2), T), null, 'under 3 similar → none')
eq(quickest(me, [...similar, sim('q', '2026-06-01', 12.5, 3600)], T)?.link, { to: 'run', id: 'q' }, 'quicker in June → since June')

// weather: needs ≥ 10 earlier runs with weather
const w = (t: number) => ({ tempC: t, humidity: 60 })
const ten = Array.from({ length: 10 }, (_, i) => old(`w${i}`, `2026-11-${String(10 + i).padStart(2, '0')}`, { weather: w(15) }))
eq(weather(run({ id: 'me', date: '2026-12-01', weather: { tempC: 29, humidity: 70 } }), ten, T)?.values,
  { since: 'yet', temp: '29°C', hum: '70 %' }, 'warmest yet')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: w(2) }), ten, T)?.direction, 'down', 'coldest')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: w(15) }), ten.slice(0, 9), T), null, 'under 10 → none')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: w(20) }), [...ten, old('h', '2026-11-25', { weather: w(25) })], T),
  null, 'neither warmest nor coldest → none')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: null }), ten, T), null, 'no weather → none')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: w(15) }), ten, T), null, 'same temperature as recent runs → no record')

// ─── reps ────────────────────────────────────────────────────────────────────
const rest = seg({ type: 'rest', distanceKm: 0.2, timeSec: 90 })
const rep = (sec: number) => seg({ distanceKm: 1, timeSec: sec })
eq(reps(run({ segments: [rep(250), rest, rep(255), rest, rep(252)] }))?.values,
  { n: '3', fast: '4:10/km', slow: '4:15/km', delta: '2 sec/km' }, '3 reps, range + first→last')
eq(reps(run({ segments: [rep(250), rest, rep(255), rest, rep(252)] }))?.direction, 'steady', 'last within 5 s/km of first')
eq(reps(run({ segments: [rep(250), rest, rep(248), rest, rep(244)] }))?.direction, 'down', 'last 6 s/km quicker')
eq(reps(run({ segments: [rep(250), rest, rep(250)] })), null, '2 reps → none')
eq(reps(run({ segments: [rep(250), rest, rep(250), rest, seg({ label: 'Open', distanceKm: 1, timeSec: 400 })] })), null, '"Open" is not a rep')
eq(reps(run({ segments: [rep(250), rest, rep(250), rest, rep(250)] }))?.score, 1.5, 'fixed score')
eq(reps(run({ segments: [rep(250), rep(250), rep(250)] })), null, 'no recovery → not intervals → no reps fact')

// ─── findings ────────────────────────────────────────────────────────────────
eq(findings(run({ splits: kms([300, 300, 300, 290, 290, 290]) }), [], {}).map(f => f.key), ['split', 'fastestKm'],
  'plain 6 km run with no history: split + fastest km')

// RA-6 units
const withMileSplits = run({ splits: kms([300, 280, 310]), splitsMi: [{ km: 1.609344, timeSec: 400, avgHr: null }, { km: 3.218688, timeSec: 390, avgHr: null }] })
const mi = findings(withMileSplits, [], {}, 'mi').find(f => f.key === 'fastestKm')!
eq(mi.values.unit, 'mile', 'fastest mile in mi mode')
eq(mi.values.km, '2', 'mile 2 is fastest')
eq(findings(withMileSplits, [], {}).find(f => f.key === 'fastestKm')!.values.unit, 'km', 'km mode unchanged')
eq(findings(run({ splits: kms([300, 280, 310]) }), [], {}, 'mi').find(f => f.key === 'fastestKm')!.values.unit, 'km', 'no mile splits yet → km')
eq(findings(run({ splits: kms([300, 280, 310]) }), [], {}, 'mi').find(f => f.key === 'fastestKm')!.values.pace, '7:31/mi', 'km rows, pace per mile')
eq(word(mi, 'r1'), 'Fastest mile: mile 2 · 6:30/mi', 'mile text')
eq(split(run({ splits: kms([300, 300, 300, 315, 315, 315]) }), 'mi')?.values, { delta: '24 sec/mi' }, 'pace gap per mile')
eq(weather(run({ id: 'me', date: '2026-12-01', weather: { tempC: 29, humidity: 70 } }), ten, T, 'f')?.values.temp, '84°F', '°F weather')

// ─── ranking ─────────────────────────────────────────────────────────────────
const f = (key: RunFinding['key'], score: number): RunFinding => ({ key, direction: 'steady', score, values: {}, link: { to: 'splits' } })
eq(pickShown([f('fastestKm', 0.5), f('split', 1.2), f('reps', 1.5), f('drift', 1), f('weather', 1.9)]).map(x => x.key),
  ['weather', 'reps', 'split'], 'score ≥ 1, best first, max 3')
eq(pickShown([f('quickest', 1), f('longest', 1)]).map(x => x.key), ['longest', 'quickest'], 'tie → table order')
eq(pickShown([f('fastestKm', 0.5), f('split', 0.3)]).map(x => x.key), ['split'], 'none notable → best non-fastestKm')
eq(pickShown([f('fastestKm', 0.5)]).map(x => x.key), ['fastestKm'], 'fastest km as last resort')
eq(pickShown([]), [], 'nothing → no card')

// ─── phrases ─────────────────────────────────────────────────────────────────
const SLOTS: Record<string, string> = { delta: '6 sec/km', pct: '4 %', since: 'since Aug 3 (a Long run)', n: '6', fast: '4:10/km',
  slow: '4:18/km', temp: '29°C', hum: '70 %', km: '4', pace: '4:32/km', unit: 'km' }
const banned = new RegExp(`\\b(${BANNED.join('|')})\\b`, 'i')
for (const [key, byDir] of Object.entries(PHRASES))
  for (const [dir, ts] of Object.entries(byDir))
    for (const t of ts!) {
      const text = t.replace(/\{(\w+)\}/g, (m, k: string) => SLOTS[k] ?? m)
      if (text.includes('{')) throw new Error(`${key}.${dir}: unfilled slot in "${t}"`)
      if (banned.test(text)) throw new Error(`${key}.${dir}: banned word in "${t}"`)
    }
eq(word(fastestKm(run({ splits: kms([300, 280]) }))!, 'r1'), 'Fastest km: km 2 · 4:40/km', 'fastest km text')
eq(word(f('split', 2), 'r1') === word(f('split', 2), 'r1'), true, 'same run → same text')

// ─── runInsights ─────────────────────────────────────────────────────────────
const out = runInsights(run({ splits: kms([300, 300, 300, 285, 285, 285]) }), [], {})
eq(out.map(x => x.key), ['split'], 'negative split shows alone (fastest km stays hidden)')
eq(out[0].text.includes('15 sec/km'), true, 'text carries the number')

console.log('runinsights.check: ok')
