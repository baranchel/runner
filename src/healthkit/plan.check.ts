// Run: node src/healthkit/plan.check.ts
import type { Segment } from '../types/index.ts'
import { applyPlan, unroll, type Plan } from './plan.ts'
import { fromGoals, label } from '../subtypes/subtypes.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const seg = (km: number, sec: number, label = 'Step'): Segment =>
  ({ type: 'rep', label, distanceKm: km, timeSec: sec, avgHr: null })
const OPEN = seg(0.1, 30, 'Open')
const labels = (s: Segment[] | null) => s!.map(x => x.label)
const types = (s: Segment[] | null) => s!.map(x => x.type)

// 6 × 800 m @ 3:45 / 90 s, warm-up 10′, open cool-down
const p800: Plan = {
  warmup: { goal: { sec: 600 } },
  blocks: [{ iterations: 3, steps: [
    { purpose: 'work', goal: { km: 0.8 }, paceSec: 225 },
    { purpose: 'recovery', goal: { sec: 90 } },
  ] }],
  cooldown: { goal: { open: true } },
}
eq(unroll(p800).map(s => s.kind), ['warmup', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'cooldown'], 'unroll order')
eq(unroll(p800)[3].block, [0, 1, 3, 2], 'unroll block tuple')

const reps = (kms: number[]) => kms.flatMap(km => [seg(km, 180), seg(0.2, 90)])
const clean = [seg(2, 600), ...reps([0.81, 0.8, 0.79]), seg(1.5, 540), OPEN]
const done = applyPlan(clean, p800)
eq(labels(done), ['Warm-up', 'Work · 800 m', 'Recovery · 90 s', 'Work · 800 m', 'Recovery · 90 s', 'Work · 800 m', 'Recovery · 90 s', 'Cool-down', 'Open'], 'clean fit labels')
eq(types(done), ['warmup', 'rep', 'rest', 'rep', 'rest', 'rep', 'rest', 'cooldown', 'rep'], 'clean fit types (Open untouched)')
eq(done![1].goal, { km: 0.8, paceSec: 225, effort: 'fast', block: [0, 0, 3, 2] }, 'work goal')
eq(done![2].goal, { sec: 90, effort: 'rest', block: [0, 0, 3, 2] }, 'recovery goal (jog: 450 s/km)')
eq(done![0].goal, undefined, 'warm-up has no goal')
eq(done![1].distanceKm, 0.81, 'measured values kept')

// one accidental skip still fits; two misses don't (same array back)
const oneMiss = [seg(2, 600), ...reps([0.81, 0.2, 0.79]), seg(1.5, 540), OPEN]
eq(labels(applyPlan(oneMiss, p800))[3], 'Work · 800 m', 'one miss fits')
const twoMiss = [seg(2, 600), ...reps([0.2, 0.2, 0.79]), seg(1.5, 540), OPEN]
eq(applyPlan(twoMiss, p800) === twoMiss, true, 'two misses: unchanged')
// 80 m sprints read 90–100 m on the Watch (2026-07-15): ±25 m floor → fits
const p80: Plan = { blocks: [{ iterations: 3, steps: [{ purpose: 'work', goal: { km: 0.08 } }, { purpose: 'recovery', goal: { sec: 60 } }] }] }
eq(labels(applyPlan([seg(0.09, 18), seg(0.12, 60), seg(0.1, 21), seg(0.12, 60), seg(0.09, 19), seg(0.12, 60), OPEN], p80))[0], 'Work · 80 m', 'short sprint overshoot fits')
// smeared sample distances (2026-07-22: 0.8 km steps read 0.45–0.68 km) don't fit: the Watch's figures do
eq(applyPlan([seg(2, 600), ...reps([0.68, 0.58, 0.45]), seg(1.5, 540), OPEN], p800)![1].label, 'Step', 'smeared distances: no fit')
// more recorded steps than planned: unchanged
const extra = [...clean.slice(0, -1), seg(1, 300), OPEN]
eq(applyPlan(extra, p800) === extra, true, 'too many steps: unchanged')
// stopped early: last recorded step isn't checked
const early = [seg(2, 600), seg(0.8, 180), seg(0.2, 90), seg(0.3, 70)]
eq(labels(applyPlan(early, p800)), ['Warm-up', 'Work · 800 m', 'Recovery · 90 s', 'Work · 800 m'], 'stopped early fits')
// an Open tail = every plan step was finished: a shifted plan (no warm-up recorded) must not fit
const shifted = [...reps([0.81, 0.8, 0.79]), seg(1.5, 540), OPEN]
eq(applyPlan(shifted, p800) === shifted, true, 'Open tail with fewer steps: unchanged')
// no plan / no segments
eq(applyPlan(clean, null) === clean, true, 'no plan: unchanged')
eq(applyPlan(null, p800), null, 'no segments')

// 5 × 4′ / 1′ by time
const p41: Plan = { blocks: [{ iterations: 5, steps: [
  { purpose: 'work', goal: { sec: 240 } }, { purpose: 'recovery', goal: { sec: 60 } }] }] }
const t41 = Array.from({ length: 5 }, () => [seg(1.05, 240), seg(0.15, 60)]).flat()
eq(labels(applyPlan(t41, p41)).slice(0, 2), ['Work · 4′', 'Recovery · 1′'], 'time goals')

// recovery = rest, whatever pace it was run at (a jog near the line mustn't flip the sub-type from run to run);
// a float = a recovery with a planned pace < 120 s/km slower than the fast steps
const pFloat: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 1 } }, { purpose: 'recovery', goal: { km: 1 } }] }] }
const run1 = applyPlan([seg(1, 225), seg(1, 300), seg(1, 225), seg(1, 300)], pFloat)
eq([run1![1].type, run1![1].goal!.effort], ['rest', 'rest'], 'recovery run at float pace, none planned = rest')
const pFloatPace: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 1 }, paceSec: 225 }, { purpose: 'recovery', goal: { km: 1 }, paceSec: 300 }] }] }
const float = applyPlan([seg(1, 225), seg(1, 380), seg(1, 225), seg(1, 380)], pFloatPace)
eq([float![1].type, float![1].goal!.effort], ['rep', 'easy'], 'planned float pace = easy rep')
const pJogPace: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 1 }, paceSec: 225 }, { purpose: 'recovery', goal: { km: 1 }, paceSec: 380 }] }] }
const jog = applyPlan([seg(1, 225), seg(1, 300), seg(1, 225), seg(1, 300)], pJogPace)
eq([jog![1].type, jog![1].goal!.effort], ['rest', 'rest'], 'planned jog pace = rest')

// work steps split into fast / easy by pace (gap > 30 s/km)
const pFE: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 1 } }, { purpose: 'work', goal: { km: 1 } }] }] }
const fe = applyPlan([seg(1, 225), seg(1, 290), seg(1, 225), seg(1, 290)], pFE)
eq(fe!.map(s => s.goal!.effort), ['fast', 'easy', 'fast', 'easy'], 'fast / easy work')

// one work step in the whole plan = steady main
const pTempo: Plan = { warmup: { goal: { open: true } }, blocks: [{ iterations: 1, steps: [{ purpose: 'work', goal: { km: 6 } }] }],
  cooldown: { goal: { open: true } } }
const tempo = applyPlan([seg(2, 660), seg(6.02, 1500), seg(1.5, 540)], pTempo)
eq([tempo![1].type, tempo![1].label, tempo![1].goal!.effort], ['main', 'Work · 6 km', 'steady'], 'single work step = steady')

// an open step inside a block: names from the plan; goals only on the steps that have one
// (fromGoals then guesses that run's sub-type, since a block step has no amount)
const pOpen: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 0.4 } }, { purpose: 'recovery', goal: { open: true } }] }] }
const op = applyPlan([seg(0.4, 90), seg(0.2, 80), seg(0.4, 90), seg(0.2, 80)], pOpen)
eq(labels(op), ['Work · 400 m', 'Recovery', 'Work · 400 m', 'Recovery'], 'open step label')
eq(op!.map(s => s.goal?.km ?? null), [0.4, null, 0.4, null], 'open step: no goal, the others keep theirs')
// a lone open "get ready" block after the warm-up (Bar's plans: w2km, ropen, …) doesn't take the other goals away
const pReady: Plan = { warmup: { goal: { km: 2 } }, blocks: [
  { iterations: 1, steps: [{ purpose: 'recovery', goal: { open: true } }] },
  { iterations: 2, steps: [{ purpose: 'work', goal: { km: 0.8 }, paceSec: 225 }, { purpose: 'recovery', goal: { sec: 90 } }] }] }
const ready = applyPlan([seg(2, 600), seg(0.3, 200), seg(0.8, 180), seg(0.2, 90), seg(0.8, 180), seg(0.2, 90), OPEN], pReady)
eq(ready!.map(s => s.goal?.paceSec ?? null), [null, null, 225, null, 225, null, null], 'get-ready block: work keeps its pace')
eq(label(fromGoals(ready)!), '2 × 800 m @ 3:45 / 90 s', 'get-ready block: sub-type from the plan')

// miles → km rounded to 2 decimals
const pMi: Plan = { blocks: [{ iterations: 2, steps: [{ purpose: 'work', goal: { km: 1.609344 } }, { purpose: 'recovery', goal: { sec: 90 } }] }] }
const mi = applyPlan([seg(1.61, 360), seg(0.2, 90), seg(1.6, 360), seg(0.2, 90)], pMi)
eq([mi![0].label, mi![0].goal!.km], ['Work · 1.61 km', 1.61], 'mile goal rounded')

// two blocks: warm-up + 2 × (400 m / 60 s) + 2 × (200 m / 60 s) + cool-down
const p2: Plan = { warmup: { goal: { open: true } }, blocks: [
  { iterations: 2, steps: [{ purpose: 'work', goal: { km: 0.4 } }, { purpose: 'recovery', goal: { sec: 60 } }] },
  { iterations: 2, steps: [{ purpose: 'work', goal: { km: 0.2 } }, { purpose: 'recovery', goal: { sec: 60 } }] },
], cooldown: { goal: { open: true } } }
const u2 = unroll(p2)
eq(u2.map(s => s.kind), ['warmup', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'cooldown'], 'two blocks: kinds')
eq(u2.map(s => s.block), [undefined, [0, 0, 2, 2], [0, 0, 2, 2], [0, 1, 2, 2], [0, 1, 2, 2], [1, 0, 2, 2], [1, 0, 2, 2], [1, 1, 2, 2], [1, 1, 2, 2], undefined], 'two blocks: block tuples')
const r2 = applyPlan([seg(2, 600), seg(0.4, 90), seg(0.1, 60), seg(0.4, 90), seg(0.1, 60), seg(0.2, 40), seg(0.1, 60), seg(0.2, 40), seg(0.1, 60), seg(1, 400)], p2)
eq(labels(r2), ['Warm-up', 'Work · 400 m', 'Recovery · 1′', 'Work · 400 m', 'Recovery · 1′', 'Work · 200 m', 'Recovery · 1′', 'Work · 200 m', 'Recovery · 1′', 'Cool-down'], 'two blocks: labels')

console.log('plan.check: all passed')
