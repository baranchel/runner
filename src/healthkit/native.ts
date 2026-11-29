// The HealthKit package is loaded lazily: it doesn't exist in Expo Go, and a top-level import would crash it.
// requireOptionalNativeModule (workout-plan below) returns null in Expo Go, so it is safe at top level.
import { requireOptionalNativeModule } from 'expo'
import type { Plan } from './plan'

type HK = typeof import('@kingstinct/react-native-healthkit')
let mod: Promise<HK | null> | null = null

/** The HealthKit module, or null (Expo Go, or a device without Health such as an iPad). */
export function hk(): Promise<HK | null> {
  mod ??= import('@kingstinct/react-native-healthkit')
    .then(m => (m.isHealthDataAvailable() ? m : null))
    .catch(() => null)
  return mod
}

// RA-40: local module modules/workout-plan. null in Expo Go / before the dev build that includes it.
const planModule = requireOptionalNativeModule<{
  getPlan(uuid: string): Promise<Plan | null>
  getStepKm?(uuid: string): Promise<number[] | null>  // missing in the first RA-40 dev build
}>('WorkoutPlan')

/** The WorkoutKit plan a workout was started from, or null (no plan, no module, any error). */
export const getPlan = (uuid: string): Promise<Plan | null> =>
  planModule ? planModule.getPlan(uuid).catch(() => null) : Promise.resolve(null)

/** The Watch's own distance per step in km (step order), or null (no module, no figures, any error). */
export const getStepKm = (uuid: string): Promise<number[] | null> =>
  planModule?.getStepKm ? planModule.getStepKm(uuid).catch(() => null) : Promise.resolve(null)

/** False in Expo Go and in builds made before getStepKm existed (the backfill waits for that build). */
export const hasPlanModule = () => planModule?.getStepKm != null
