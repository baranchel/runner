import { create } from 'zustand'
import { keep } from '../utils/keep'
import { ensureProfileRow, loadProfile, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { useRunStore } from './useRunStore'
import { effectiveHrMax, nextAutoHrMax, type ProfileRow } from '../utils/profile'
import { regionDefaults, regionOf, type Units } from '../utils/units'
import { zoneStarts, type Starts } from '../utils/zones'

type Patch = Partial<Omit<ProfileRow, 'id' | 'updated_at'>>

type State = {
  profile: ProfileRow | null
  load: () => void
  reset: () => void
  save: (userId: string, patch: Patch) => void
  /** After an import: raise the auto HRmax if a run went higher (never touches a typed value). */
  bumpAutoHrMax: (runs: readonly { maxHr: number | null }[]) => void
}

export const useProfileStore = create<State>((set, get) => ({
  profile: null,
  load: () => set(s => ({ profile: keep(s.profile, loadProfile()) })),
  reset: () => set({ profile: null }),

  save: (userId, patch) => {
    ensureProfileRow(userId)
    writeChange('profiles', 'update', { id: userId, ...patch })
    get().load()
    syncNow()
  },

  bumpAutoHrMax: runs => {
    const p = get().profile
    const next = p ? nextAutoHrMax(p, runs) : null
    if (p && next != null) get().save(p.id, { hr_max: next })
  },
}))

/** The user's zone starts (Z2..Z5). Every screen that shows zones uses this, so a method change shows everywhere. */
export function useZoneStarts(): Starts {
  const profile = useProfileStore(s => s.profile)
  const runs = useRunStore(s => s.runs)
  return zoneStarts(profile, effectiveHrMax(profile, runs, new Date()))
}

// The phone's region, read once. Hermes on iOS gives e.g. "en-IL" (language-region).
const PHONE = (() => {
  try { return regionDefaults(regionOf(Intl.DateTimeFormat().resolvedOptions().locale)) } catch { return regionDefaults(null) }
})()

const resolve = (p: ProfileRow | null): Units => ({
  dist: p?.unit ?? PHONE.dist, temp: p?.temp_unit ?? PHONE.temp, weight: p?.weight_unit ?? PHONE.weight,
  height: p?.height_unit ?? PHONE.height, weekStart: p?.week_start ?? PHONE.weekStart,
})

/** RA-6: the user's units — saved choice, else the phone's region. Every screen that shows a distance, pace,
 *  temperature, weight, height or a week uses this, so a change in Preferences shows everywhere at once.
 *  Returns a new object each render: put `units.dist` etc. in deps, never the whole object. */
export function useUnits(): Units { return resolve(useProfileStore(s => s.profile)) }
/** Same, outside React (imports, sync). */
export function unitsNow(): Units { return resolve(useProfileStore.getState().profile) }
