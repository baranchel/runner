import { useRunStore } from '../store/useRunStore'
import type { Run, SubType } from '../types'
import { effectiveAll } from './subtypes'

// One compute per store change, shared by every caller (RunCard rows call it too).
let cache: { runs: Run[]; eff: Record<string, SubType | null> } | null = null

/** Effective sub-type (saved ?? detected) of every run, by id. */
export function useEffectiveSubTypes(): Record<string, SubType | null> {
  const runs = useRunStore(s => s.runs)
  if (cache?.runs !== runs) cache = { runs, eff: effectiveAll(runs) }
  return cache.eff
}
