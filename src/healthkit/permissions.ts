import { getMeta, setMeta } from '../db/queries'
import type { ObjectTypeIdentifier } from '@kingstinct/react-native-healthkit'
import { METRICS } from '../insights/metrics'
import { hk } from './native'

// One prompt for everything the app reads (RA-3 runs, RA-11 body data, RA-29 Insights).
// iOS shows it once per install; types added later are asked about once more (only the new ones).
const BASE = [
  'HKWorkoutTypeIdentifier',
  'HKWorkoutRouteTypeIdentifier',  // the map in the run row
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierDistanceWalkingRunning',
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierRunningStrideLength',  // RA-43
  'HKCharacteristicTypeIdentifierDateOfBirth',
  'HKCharacteristicTypeIdentifierBiologicalSex',
  'HKQuantityTypeIdentifierHeight',
  'HKQuantityTypeIdentifierBodyMass',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierVO2Max',
]
const READ = [...new Set([...BASE, ...METRICS.flatMap(m => m.hk)])] as ObjectTypeIdentifier[]

/** True while iOS has not shown the prompt yet (iOS remembers per install, so no flag of ours). */
export async function needsHealthPrompt(): Promise<boolean> {
  const m = await hk()
  if (!m) return false
  // A HealthKit error must not leave index / Settings waiting forever → treat as "nothing to ask".
  return m.getRequestStatusForAuthorization({ toRead: READ })
    .then(s => s === m.AuthorizationRequestStatus.shouldRequest)
    .catch(() => false)
}

/** Shows the iOS prompt. iOS never says what was allowed: a "no" simply returns no data later. */
export async function requestHealthAccess(): Promise<void> {
  const m = await hk()
  if (m) await m.requestAuthorization({ toRead: READ }).catch(e => console.warn('[healthkit] prompt failed', e))
}

// "Not now" on the Health screen: don't show it again on every launch (Settings → Connect brings it back).
// Lives in sync_state, so logout clears it — fine, the next login asks once more.
// Raise the number with every type added to READ: the import waits for the answer, so an old "Not now"
// (perhaps from before the user connected in More) must not hide the question.
const SKIPPED = 'health_skipped_2'  // _2: workout routes
export const healthSkipped = () => getMeta(SKIPPED) === '1'
export const skipHealth = () => setMeta(SKIPPED, '1')
