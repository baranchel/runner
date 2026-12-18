// Run: node src/healthkit/plan.check.ts
import type { Segment } from '../types/index.ts'
import { applyPlan, historyFor, unroll, type Plan } from './plan.ts'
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
eq(labels(done), ['Warm-up', 'Work · 800 m', 'Recovery · 1:30 min', 'Work · 800 m', 'Recovery · 1:30 min', 'Work · 800 m', 'Recovery · 1:30 min', 'Cool-down', 'Open'], 'clean fit labels')
eq(types(done), ['warmup', 'rep', 'rest', 'rep', 'rest', 'rep', 'rest', 'cooldown', 'rep'], 'clean fit types (Open untouched)')
eq(done![1].goal, { km: 0.8, paceSec: 225, effort: 'fast', kind: 'work', block: [0, 0, 3, 2] }, 'work goal')
eq(done![2].goal, { sec: 90, effort: 'rest', kind: 'recovery', block: [0, 0, 3, 2] }, 'recovery goal (jog: 450 s/km)')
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
eq(labels(applyPlan(early, p800)), ['Warm-up', 'Work · 800 m', 'Recovery · 1:30 min', 'Work · 800 m'], 'stopped early fits')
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
eq(labels(applyPlan(t41, p41)).slice(0, 2), ['Work · 4 min', 'Recovery · 1 min'], 'time goals')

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

// two work paces 65 s/km apart (no history): fast / steady (≤ 65 s/km)
const pFE: Plan = { blocks: [{ iterations: 2, steps: [
  { purpose: 'work', goal: { km: 1 } }, { purpose: 'work', goal: { km: 1 } }] }] }
const fe = applyPlan([seg(1, 225), seg(1, 290), seg(1, 225), seg(1, 290)], pFE)
eq(fe!.map(s => s.goal!.effort), ['fast', 'steady', 'fast', 'steady'], 'fast / steady work')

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
eq(label(fromGoals(ready)!), '2 × 800 m @ 3:45 / 1:30 min', 'get-ready block: sub-type from the plan')

// miles → km rounded to 2 decimals
const pMi: Plan = { blocks: [{ iterations: 2, steps: [{ purpose: 'work', goal: { km: 1.609344 } }, { purpose: 'recovery', goal: { sec: 90 } }] }] }
const mi = applyPlan([seg(1.61, 360), seg(0.2, 90), seg(1.6, 360), seg(0.2, 90)], pMi)
eq([mi![0].label, mi![0].goal!.km], ['Work · 1.61 km', 1.61], 'mile goal rounded')
eq(mi![0].goal!.planned, undefined, 'no unit from an old module: no planned')

// RA-6: the planned unit rides along on the goal; the label keeps it
const pmi = applyPlan([seg(1.61, 360)], { blocks: [{ iterations: 1, steps: [{ purpose: 'work', goal: { km: 1.609344, value: 1, unit: 'mi' } }] }] })
eq(pmi![0].goal!.planned, { value: 1, unit: 'mi' }, 'planned unit stored')
eq(pmi![0].label, 'Work · 1 mi', 'label in the plan unit')
const pm8 = applyPlan([seg(0.8, 180)], { blocks: [{ iterations: 1, steps: [{ purpose: 'work', goal: { km: 0.8, value: 800, unit: 'm' } }] }] })
eq(pm8![0].label, 'Work · 800 m', 'metres plan unchanged')
eq(pm8![0].goal!.planned, { value: 800, unit: 'm' }, 'metres planned')
const pbad = applyPlan([seg(0.8, 180)], { blocks: [{ iterations: 1, steps: [{ purpose: 'work', goal: { km: 0.8, value: 800, unit: 'furlong' } }] }] })
eq(pbad![0].goal!.planned, undefined, 'unknown unit: no planned')

// two blocks: warm-up + 2 × (400 m / 60 s) + 2 × (200 m / 60 s) + cool-down
const p2: Plan = { warmup: { goal: { open: true } }, blocks: [
  { iterations: 2, steps: [{ purpose: 'work', goal: { km: 0.4 } }, { purpose: 'recovery', goal: { sec: 60 } }] },
  { iterations: 2, steps: [{ purpose: 'work', goal: { km: 0.2 } }, { purpose: 'recovery', goal: { sec: 60 } }] },
], cooldown: { goal: { open: true } } }
const u2 = unroll(p2)
eq(u2.map(s => s.kind), ['warmup', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'cooldown'], 'two blocks: kinds')
eq(u2.map(s => s.block), [undefined, [0, 0, 2, 2], [0, 0, 2, 2], [0, 1, 2, 2], [0, 1, 2, 2], [1, 0, 2, 2], [1, 0, 2, 2], [1, 1, 2, 2], [1, 1, 2, 2], undefined], 'two blocks: block tuples')
const r2 = applyPlan([seg(2, 600), seg(0.4, 90), seg(0.1, 60), seg(0.4, 90), seg(0.1, 60), seg(0.2, 40), seg(0.1, 60), seg(0.2, 40), seg(0.1, 60), seg(1, 400)], p2)
eq(labels(r2), ['Warm-up', 'Work · 400 m', 'Recovery · 1 min', 'Work · 400 m', 'Recovery · 1 min', 'Work · 200 m', 'Recovery · 1 min', 'Work · 200 m', 'Recovery · 1 min', 'Cool-down'], 'two blocks: labels')

// effort levels: Fast / Steady / Easy against the 8 weeks before the run (history), else the run's own paces
const H = [...Array(4).fill(300), ...Array(4).fill(345), ...Array(4).fill(390)]  // 5:00 / 5:45 / 6:30, 12 steps
const eff = (paces: number[], history: number[] = [], paceSec: (number | undefined)[] = []) => {
  const p: Plan = { blocks: [{ iterations: 1, steps: paces.map((_, i) => ({ purpose: 'work' as const, goal: { km: 1 }, ...(paceSec[i] ? { paceSec: paceSec[i] } : {}) })) }] }
  return applyPlan(paces.map(x => seg(1, x)), p, history)!.map(s => s.goal!.effort)
}
eq(eff([305, 350, 395], H), ['fast', 'steady', 'easy'], 'history: nearest of 3 reference paces')
eq(eff([305, 350], H), ['fast', 'steady'], "Bar's 8 / 2.5: fast then steady")
eq(eff([345, 390], H), ['steady', 'easy'], 'history decides: no fast step in this run')
eq(eff([345, 390]), ['fast', 'steady'], 'no history: own paces')
eq(eff([345, 390], [300, 300, 300, 345, 345, 345, 390, 390, 390]), ['fast', 'steady'], 'history < 10 steps → own paces')
eq(eff([345, 390], [...Array(6).fill(300), ...Array(6).fill(390)]), ['fast', 'steady'], 'history with 2 levels → own paces')
eq(eff([322.5, 345], H), ['fast', 'steady'], 'tie (22.5 s/km from 5:00 and 5:45) → the faster reference')
eq(eff([300, 345, 390]), ['fast', 'steady', 'easy'], 'own paces: 3 groups')
eq(eff([300, 360]), ['fast', 'steady'], 'own paces: 2 groups, 60 s/km apart → steady')
eq(eff([300, 370]), ['fast', 'easy'], 'own paces: 2 groups, 70 s/km apart → easy')
eq(eff([300, 315]), ['fast', 'fast'], 'own paces: < 20 s/km apart → one group, all fast')
eq(eff([300, 330, 360, 400]), ['fast', 'steady', 'steady', 'easy'], 'own paces: 4 groups → the middle ones steady')
eq(eff([345, 345], [], [300, 390]), ['fast', 'easy'], 'plan target pace wins over the pace run')
eq(applyPlan([seg(2, 660), seg(6.02, 1500), seg(1.5, 540)], pTempo, H)![1].goal!.effort, 'steady', 'single work step stays steady with history')

// history = work steps of runs in the 56 days before the run; recoveries and runs without goals don't count
const day = (d: number) => new Date(Date.UTC(2026, 10, 1) + d * 86400e3).toISOString()
const gstep = (sec: number, kind: 'work' | 'recovery'): Segment =>
  ({ ...seg(1, sec), goal: { km: 1, effort: kind === 'work' ? 'fast' : 'rest', kind, block: [0, 0, 1, 2] } })
const past = [
  { startedAt: day(0), segments: [gstep(300, 'work'), gstep(300, 'work')] },       // 60 days before day 60: out
  { startedAt: day(4), segments: [gstep(305, 'work'), gstep(305, 'work')] },       // exactly 56 days before: in
  { startedAt: day(5), segments: [gstep(480, 'work')] },                           // one work step (tempo / Z2): out
  { startedAt: day(10), segments: [gstep(310, 'work'), gstep(420, 'recovery'), gstep(310, 'work')] },  // in; the recovery doesn't count
  { startedAt: day(11), segments: [gstep(315, 'work'), { ...gstep(315, 'work'), goal: { sec: 300, effort: 'fast', kind: 'work', block: [0, 0, 1, 2] } } as Segment] },  // 315 s vs a 300 s goal: missed
  { startedAt: day(59), segments: [gstep(320, 'work'), seg(1, 330), { ...gstep(420, 'work'), distanceKm: 0.3, timeSec: 126 }] },  // in; no goal / goal missed (300 m of 1 km) don't count
  { startedAt: day(60), segments: [gstep(330, 'work'), gstep(330, 'work')] },     // the run itself: out
  { startedAt: day(61), segments: [gstep(340, 'work'), gstep(340, 'work')] },     // after: out
  { startedAt: null, segments: [gstep(350, 'work'), gstep(350, 'work')] },         // no start time: out
]
eq(historyFor(past, day(60)), [305, 305, 310, 310, 315, 320], 'history window')
eq(historyFor(past, null), [], 'no start time → no history')
// a planned float judged with history: 380 is < 120 s/km slower than the Fast 300 reps → easy
const pFloatH: Plan = { blocks: [{ iterations: 2, steps: [{ purpose: 'work', goal: { km: 1 } }, { purpose: 'recovery', goal: { km: 1 }, paceSec: 380 }] }] }
eq(applyPlan([seg(1, 300), seg(1, 450), seg(1, 300), seg(1, 450)], pFloatH, H)!.map(s => s.goal!.effort), ['fast', 'easy', 'fast', 'easy'], 'float with history')
// a planned float beside steady-only work (history: no fast step in this run) stays rest
const pSteadyFloat: Plan = { blocks: [{ iterations: 2, steps: [{ purpose: 'work', goal: { km: 1 } }, { purpose: 'recovery', goal: { km: 1 }, paceSec: 440 }] }] }
eq(applyPlan([seg(1, 345), seg(1, 440), seg(1, 345), seg(1, 440)], pSteadyFloat, H)!.map(s => s.goal!.effort), ['steady', 'rest', 'steady', 'rest'], 'float needs a fast step')

console.log('plan.check: all passed')
