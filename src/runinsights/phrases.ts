// RA-36 run insight wording: findings → one headline each, from this fixed table only. Facts, never a verdict.
// The variant is seeded by run id + key, so a run always reads the same. Pure — runinsights.check.ts checks every
// template against BANNED and for unfilled slots.
import { hash } from '../insights/phrases.ts'
import type { Direction, RunFinding, RunKey } from './rules.ts'

export const PHRASES: Record<RunKey, Partial<Record<Direction, string[]>>> = {
  split: {
    down: ['Negative split: second half {delta} quicker than the first', 'Second half {delta} quicker than the first'],
    up: ['Second half {delta} slower than the first', 'The second half came in {delta} slower than the first'],
    steady: ['Even pacing: halves within {delta}', 'First and second half within {delta} of each other'],
  },
  drift: {
    up: ['Heart rate rose {pct} from the first third to the last, at a similar pace', 'At a similar pace, heart rate climbed {pct} by the last third'],
    down: ['Heart rate fell {pct} from the first third to the last', 'At a similar pace, heart rate dropped {pct} by the last third'],
    steady: ['Heart rate held within {pct} at a steady pace', 'Steady pace, heart rate within {pct} from start to finish'],
  },
  longest: { up: ['Your longest run {since}', 'Longest run {since}'] },
  quickest: { up: ['Quickest run around this distance {since}', 'Your quickest pace around this distance {since}'] },
  reps: {
    steady: ['{n} reps between {fast} and {slow}', 'All {n} reps between {fast} and {slow}'],
    down: ['Last rep {delta} quicker than the first', '{n} reps, the last {delta} quicker than the first'],
    up: ['Last rep {delta} slower than the first', '{n} reps, the last {delta} slower than the first'],
  },
  weather: {
    up: ['Warmest run {since}: {temp}, {hum} humidity', 'Warmest run {since}, at {temp}'],
    down: ['Coldest run {since}: {temp}', 'Coldest run {since}, at {temp}'],
  },
  fastestKm: { steady: ['Fastest {unit}: {unit} {km} · {pace}'] },
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m)

/** The headline for one finding of run `runId`. */
export function word(f: RunFinding, runId: string): string {
  const ts = PHRASES[f.key][f.direction] ?? []
  return ts.length ? fill(ts[hash(runId + f.key) % ts.length], f.values) : ''
}
