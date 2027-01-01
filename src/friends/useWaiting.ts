// Something waits under the bell: requests, new kudos, new targets. Lights the dot on the bell and on the People tab.
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { useNewTargets } from '../store/useTargetStore'
import { waiting } from './friends'

export function useWaiting(): boolean {
  const coachRequests = useCoachStore(s => s.home?.received.length ?? 0)  // RA-49
  const newTargets = useNewTargets()
  return useFriendsStore(s => waiting(s.home, coachRequests, newTargets))
}
