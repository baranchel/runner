// Run: node src/healthkit/joinParts.check.ts
import { joinParts, restSec, type Part } from './joinParts.ts'
import { mapWorkout, type Sample, type WorkoutInput } from './mapWorkout.ts'

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}
const T0 = Date.parse('2026-12-28T06:00:00Z')
const at = (sec: number) => new Date(T0 + sec * 1000)

/** An even run of `km` at `pace` s/km from second `from`, heart rate `bpm`; one distance sample per 100 m. */
function part(from: number, km: number, pace: number, bpm: number, more: Partial<WorkoutInput> = {}): Part {
  const sec = km * pace, n = Math.round(km * 10)
  const dist: Sample[] = Array.from({ length: n }, (_, i) => ({ start: at(from + i * pace / 10), end: at(from + (i + 1) * pace / 10), value: 100 }))
  const hr: Sample[] = Array.from({ length: Math.floor(sec / 5) }, (_, i) => ({ start: at(from + i * 5), end: at(from + i * 5), value: bpm }))
  const steps: Sample[] = [{ start: at(from), end: at(from + sec), value: sec / 60 * 170 }]
  const w: WorkoutInput = {
    uuid: `P${from}`, start: at(from), end: at(from + sec), duration: { unit: 's', quantity: sec },
    totalDistance: { unit: 'km', quantity: km }, totalEnergyBurned: { unit: 'kcal', quantity: km * 60 },
    metadata: { HKElevationAscended: { unit: 'm', quantity: 10 }, HKIndoorWorkout: false }, ...more,
  }
  return { w, hr, dist, steps, stride: [], run: mapWorkout(w, hr, dist, steps) }
}

// 2.4 km at 6:30, 5 minutes' break, 1.6 km at 5:00
const a = part(0, 2.4, 390, 130), b = part(936 + 300, 1.6, 300, 160)
const two = joinParts([a, b])
eq([two.id, two.healthkitUuid], ['p0', 'p0'], 'the first run keeps its id')
eq([two.distanceKm, two.timeSec], [4, 1416], 'distance and time added up, without the break')
eq(two.splits.map(s => [s.km, s.timeSec]), [[1, 390], [2, 390], [3, 336], [4, 300]], 'km 3 = 400 m at 6:30 + 600 m at 5:00, without the break')
eq(two.splits.map(s => s.avgHr), [130, 130, two.splits[2].avgHr, 160], 'heart rate per split')
eq(two.splits[3].cadence, 170, 'cadence per split')
eq([two.avgHr, two.minHr, two.maxHr], [Math.round((130 * 936 + 160 * 480) / 1416), 130, 160], 'heart rate weighted by time')
eq([two.elevGain, two.calories, two.cadence], [20, 240, 170], 'climb and calories added up, cadence over the whole run')
eq(two.splitsMi!.map(s => s.km), [1.61, 3.22, 4], 'mile splits go on across the runs')
eq(two.splitsMi!.reduce((n, s) => n + s.timeSec, 0), 1416, 'mile splits add up to the run')
eq(two.hrCurve!.length, 80, 'one heart rate line')
eq(two.segments!.map(s => [s.type, s.label, s.part, s.distanceKm, s.timeSec, s.avgHr]), [['main', 'Run 1', 1, 2.4, 936, 130], ['main', 'Run 2', 2, 1.6, 480, 160]], 'the structure is the runs')
eq(two.name, 'Run: 4.0km', 'default name')
eq(two.indoor, false, 'outdoor')

// A run with its own steps brings them, and its plan blocks don't mix with another run's
const goal = (block: [number, number, number, number]) => ({ km: 0.4, effort: 'work' as const, block })
const steps = [{ type: 'rep' as const, label: 'Work', distanceKm: 0.4, timeSec: 96, avgHr: 168, goal: goal([0, 0, 1, 1]) }, { type: 'rest' as const, label: 'Recovery', distanceKm: 0.2, timeSec: 80, avgHr: 150 }]
const wa = { ...a, run: { ...a.run, segments: steps } }, wb = { ...b, run: { ...b.run, segments: steps } }
const c = part(3000, 1, 400, 120)
eq(joinParts([wa, c]).segments!.map(s => [s.label, s.part]), [['Work', undefined], ['Recovery', undefined], ['Run 2', 2]], 'steps stay, the plain run is one')
eq(joinParts([wa, wb]).segments!.flatMap(s => (s.goal ? [s.goal.block[0]] : [])), [0, 1], 'plan blocks are numbered on')

// Best times cross a break only when it is under a minute
const best = (gap: number) => joinParts([part(0, 3, 300, 150), part(900 + gap, 3, 300, 150)]).bests
eq(best(59), { '5': 1500 }, 'an accidental stop counts as running on')
eq(best(60), {}, 'a longer rest: no 5K that wasn\'t run in one go')
eq(joinParts([part(0, 1, 400, 120), part(1000, 5, 290, 160)]).bests, { '5': 1450 }, 'a 5K inside one run always counts')

// Three runs; one without distance samples → no splits made up
const three = joinParts([part(0, 2, 495, 128), part(1000, 5, 360, 158), part(2900, 1.5, 460, 135)])
eq([three.distanceKm, three.timeSec, three.splits.length], [8.5, 990 + 1800 + 690, 9], 'three runs')
eq(three.splits.reduce((n, s) => n + s.timeSec, 0), three.timeSec, 'splits add up to the run')
const bare = { ...b, dist: [] }
eq([joinParts([a, bare]).splits, joinParts([a, bare]).splitsMi, joinParts([a, bare]).bests], [[], null, {}], 'a part without samples: no splits, no best time')
// A run that ended while paused: the pause and the break are one
const open = part(0, 1, 360, 130, { events: [{ type: 1, start: at(360), end: at(360) }] })
eq(joinParts([open, part(500, 1, 360, 130)]).splits.map(s => s.timeSec), [360, 360], 'an open pause closes when the next run starts')

const waited = part(0, 3, 300, 150, { events: [{ type: 1, start: at(850), end: at(850) }] })
eq(restSec(waited, part(930, 3, 300, 150)), 80, 'a pause at the end belongs to the break')
eq(joinParts([a, { ...b, steps: [], run: { ...b.run, cadence: null } }]).cadence, 170, 'a part without steps does not lower the cadence')

console.log('joinParts.check: all passed')
