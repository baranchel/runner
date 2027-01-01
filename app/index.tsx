import { useEffect, useState } from 'react'
import { Redirect } from 'expo-router'
import { GettingRuns } from '../src/components/RunnerEndless'
import { getMeta } from '../src/db/queries'
import { syncNow } from '../src/db/sync'
import { healthSkipped, needsHealthPrompt } from '../src/healthkit/permissions'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore } from '../src/store/useProfileStore'
import { isComplete } from '../src/utils/profile'

// The one place that picks the screen after login: Health prompt → personal info (RA-11) → HR zones (RA-9) → Dashboard.
export default function Index() {
  const session = useAuthStore(s => s.session)
  const loading = useAuthStore(s => s.loading)
  const profile = useProfileStore(s => s.profile)
  const [askHealth, setAskHealth] = useState<boolean | null>(null)
  const [synced, setSynced] = useState(false)

  useEffect(() => {
    if (!session) return
    needsHealthPrompt().then(n => setAskHealth(n && !healthSkipped()))
    // No complete local profile (new device, reinstall, or no username yet: RA-48) → wait for one sync, so a profile filled elsewhere skips the form.
    // At most 15 s (RA-74: the runner shows meanwhile): a hanging connection would otherwise take until iOS times out (~60 s).
    // Everything was pulled once since login: nothing to wait for. After a first import the running sync is the upload of all its runs.
    if (isComplete(useProfileStore.getState().profile) || getMeta('synced') === '1') setSynced(true)
    else Promise.race([syncNow(), new Promise(r => setTimeout(r, 15_000))]).finally(() => setSynced(true))
  }, [session])

  if (loading) return null
  if (!session) return <Redirect href="/login" />
  if (askHealth === null) return null
  if (askHealth) return <Redirect href="/health-access" />
  if (!synced) return <GettingRuns />
  if (!isComplete(profile)) return <Redirect href="/personal-info" />
  return <Redirect href={profile!.zone_method == null ? '/hr-zones' : '/(tabs)/dashboard'} />
}
