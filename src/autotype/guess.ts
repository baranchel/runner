// The type the app suggests for a run, with the blocks it would get: the New run card and the reminder must say the same. Pure.
import { blockLabels, defaultFor, detect, isFartlek, subProblem } from '../subtypes/subtypes.ts'
import type { Run, RunType, SubType } from '../types/index.ts'
import { suggestType, type Suggestion } from './suggest.ts'

export interface Guess extends Suggestion { type: RunType; blocks: SubType | null }

export function guessType(run: Run, runs: Run[], types: readonly RunType[]): Guess | null {
  const s = suggestType(run, runs, types), type = s && types.find(t => t.id === s.typeId)
  if (!s || !type) return null
  const sub = detect({ ...run, typeId: type.id }, defaultFor(runs, type.id), isFartlek(type.name))
  return { ...s, type, blocks: sub && blockLabels(sub).length > 0 && !subProblem(sub) ? sub : null }
}
