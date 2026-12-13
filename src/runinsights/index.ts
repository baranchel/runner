// RA-36 run insights: rank the findings and word them. The run screen calls runInsights(). Pure.
import type { Run } from '../types/index.ts'
import type { DistUnit, TempUnit } from '../utils/units.ts'
import { word } from './phrases.ts'
import { findings, type Link, type RunFinding, type RunKey, type TypeNames } from './rules.ts'

export interface Shown { key: RunKey; text: string; link: Link }

const ORDER: RunKey[] = ['split', 'drift', 'longest', 'quickest', 'reps', 'weather', 'fastestKm']   // tie-break

/** Up to 3 notable findings (score ≥ 1), best first; none → the single best (fastest km only as last resort). */
export function pickShown(fs: RunFinding[]): RunFinding[] {
  const sorted = [...fs].sort((a, b) => b.score - a.score || ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
  const notable = sorted.filter(f => f.score >= 1).slice(0, 3)
  if (notable.length) return notable
  const best = sorted.find(f => f.key !== 'fastestKm') ?? sorted[0]
  return best ? [best] : []
}

/** The facts for one run: the first goes in the lime card. */
export const runInsights = (run: Run, runs: Run[], types: TypeNames, u: DistUnit = 'km', t: TempUnit = 'c'): Shown[] =>
  pickShown(findings(run, runs, types, u, t)).map(f => ({ key: f.key, text: word(f, run.id), link: f.link }))
