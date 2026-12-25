// RA-59: iOS wakes the app when a workout is added to Health. The library registers for it at every launch by itself, before JavaScript runs,
// and hands over a wake that came before we subscribed.
import { getMeta, setMeta } from '../db/queries'
import { useAuthStore } from '../store/useAuthStore'
import { importNewRuns } from './importRuns'
import { hk } from './native'

const WATCHING = 'health_background_1'   // sync_state: once per login, as registering again would drop the subscription
let sub: { remove: () => unknown } | null = null

/** Only after the user was asked about Health. */
export async function watchWorkouts(): Promise<void> {
  const m = await hk()
  if (!m || sub) return
  if (!getMeta(WATCHING)) {
    if (!(await m.configureBackgroundTypes(['HKWorkoutTypeIdentifier'], m.UpdateFrequency.immediate))) return
    setMeta(WATCHING, '1')
  }
  sub ??= m.subscribeToChanges('HKWorkoutTypeIdentifier', () => { if (useAuthStore.getState().session) importNewRuns() })
}

/** Logout. */
export async function stopWatching(): Promise<void> {
  sub?.remove()
  sub = null
  await (await hk())?.clearBackgroundTypes().catch(() => {})
}
