import { useRunStore } from '../store/useRunStore'
import { useRunTypeStore } from '../store/useRunTypeStore'
import type { Run, RunType, SubType } from '../types'
import { effectiveAll, fartlekIds } from './subtypes'

// One compute per store change, shared by every caller (RunCard rows call it too).
let cache: { runs: Run[]; types: RunType[]; eff: Record<string, SubType | null> } | null = null

/** Effective sub-type (saved ?? detected) of every run, by id. Efforts are guessed only on Fartlek types. */
export function useEffectiveSubTypes(): Record<string, SubType | null> {
  const runs = useRunStore(s => s.runs)
  const types = useRunTypeStore(s => s.types)
  if (cache?.runs !== runs || cache.types !== types) cache = { runs, types, eff: effectiveAll(runs, fartlekIds(types)) }
  return cache.eff
}
