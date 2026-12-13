// Run: node src/utils/step.check.ts
import type { Segment } from '../types/index.ts'
import { shownPace, shownStep, stepName } from './step.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

const step = (km: number, sec: number, goal?: { km?: number; sec?: number }): Segment => ({
  type: 'rep', label: 'Work', distanceKm: km, timeSec: sec, avgHr: null,
  ...(goal ? { goal: { ...goal, effort: 'fast' as const, kind: 'work' as const, block: [0, 0, 1, 1] as [number, number, number, number] } } : {}),
})

eq(shownStep(step(0.209, 39, { km: 0.2 })), { km: 0.2, sec: 39 }, 'reached 200 m → shows 200 m, real time')
eq(shownPace(step(0.209, 39, { km: 0.2 })), 195, 'pace on the planned 200 m (3:15, not 3:07)')
eq(shownStep(step(0.42, 149, { sec: 150 })), { km: 0.42, sec: 150 }, 'reached 2:30 → shows 2:30, real distance')
eq(shownStep(step(0.6, 140, { km: 0.8 })), { km: 0.6, sec: 140 }, 'stopped early → what was run')
eq(shownStep(step(0.4, 120, { sec: 150 })), { km: 0.4, sec: 120 }, 'time goal missed by 30 s → what was run')
eq(shownStep(step(0.83, 180, { km: 0.8 })), { km: 0.8, sec: 180 }, 'within 10 % → planned')
eq(shownStep(step(1.5, 400)), { km: 1.5, sec: 400 }, 'no plan goal → what was run')
eq(shownPace(step(0, 60)), 0, 'no distance → 0')

const seg = { type: 'rep', label: 'Work · 800 m', distanceKm: 0.8, timeSec: 180, avgHr: null,
  goal: { km: 0.8, effort: 'work', kind: 'work', block: [0, 0, 6, 2] } } as Segment
eq(stepName(seg, 'mi'), 'Work · 0.5 mi', 'no plan unit -> mi')
eq(stepName({ ...seg, goal: { ...seg.goal!, planned: { value: 800, unit: 'm' } } }, 'mi'), 'Work · 800 m', 'plan metres kept')
eq(stepName({ ...seg, label: 'Warm-up' }, 'mi'), 'Warm-up', 'non-goal labels unchanged')

console.log('step.check: all passed')
