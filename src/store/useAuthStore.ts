import { AppState } from 'react-native'
import { create } from 'zustand'
import { useNews } from '../achievements/useAchievements'
import { onSessionChange, type Session } from '../api/auth'
import { clearAll, getMeta, setMeta } from '../db/queries'
import { onPulled } from '../db/sync'
import { importNewRuns } from '../healthkit/importRuns'
import { clearMessages, register } from '../notify/native'
import { planReminders } from '../notify/remind'
import { useCoachStore } from './useCoachStore'
import { useFriendsStore } from './useFriendsStore'
import { useProfileStore } from './useProfileStore'
import { useRaceStore } from './useRaceStore'
import { useRunStore } from './useRunStore'
import { useRunTypeStore } from './useRunTypeStore'
import { useShoeStore } from './useShoeStore'
import { useTargetStore } from './useTargetStore'

type AuthState = { session: Session | null; loading: boolean }

export const useAuthStore = create<AuthState>(() => ({ session: null, loading: true }))

function loadStores() {
  useProfileStore.getState().load()
  useShoeStore.getState().load()
  useRunTypeStore.getState().load()
  useRunStore.getState().load()
  useTargetStore.getState().load()
  useRaceStore.getState().load()
}
onPulled(loadStores)
useRunStore.subscribe(() => planReminders())  // RA-59: classified or rated → the reminder changes or goes

// Supabase calls must not run inside its auth callback (it holds a lock) → start sync on the next tick.
// importNewRuns() syncs first, then imports from HealthKit (just a sync when Health isn't connected).
const syncThenImport = () => {
  importNewRuns()
  register()
  useFriendsStore.getState().loadHome()  // RA-48: requests and kudos for the badge on the People tab
  useCoachStore.getState().loadHome()    // RA-49: coach requests (the badge) and whether I coach anyone
  useRaceStore.getState().loadHome()     // RA-68: races friends added me to
}
const syncSoon = () => setTimeout(syncThenImport, 0)

let currentUser: string | null | undefined  // undefined = first event not seen yet

// Supabase fires INITIAL_SESSION right away (from AsyncStorage), then every sign-in/out/refresh.
onSessionChange(session => {
  const userId = session?.user.id ?? null
  if (userId !== currentUser) {
    currentUser = userId
    useFriendsStore.getState().reset()  // memory only, so also when one account replaces another without a logout
    useCoachStore.getState().reset()
    useRaceStore.getState().reset()     // friends in races too
    if (userId) {
      // The phone holds one user's data. Another owner (e.g. app killed mid-logout) → start clean.
      if (getMeta('owner') !== userId) { clearAll(); clearMessages(); setMeta('owner', userId) }
      loadStores()  // synchronous, so screens have data on their first render
      syncSoon()
    } else {
      // Only the in-memory copy. The SQLite copy (and its outbox) survives a forced sign-out
      // (e.g. rejected refresh token) so unsent edits push after the same user logs back in;
      // an explicit logout / delete wipes it in Settings, and another user is caught by the owner check.
      useRunStore.getState().reset()
      useRunTypeStore.getState().reset()
      useShoeStore.getState().reset()
      useTargetStore.getState().reset()
      useProfileStore.getState().reset()
      useNews.getState().reset()
    }
  }
  useAuthStore.setState({ session, loading: false })
})

AppState.addEventListener('change', state => {
  if (state === 'active' && currentUser) syncThenImport()
})
