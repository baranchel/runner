// People tab: Friends (RA-48), as a feed or a list of people | Trainees (RA-49). Each list is built when first shown, then stays mounted and reloads on focus.
import { useEffect, useMemo, useState } from 'react'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { Bell } from '../../../src/components/Bell'
import { FriendsFeed } from '../../../src/components/FriendsFeed'
import { FriendsList } from '../../../src/components/FriendsList'
import { Segmented } from '../../../src/components/Segmented'
import { Side } from '../../../src/components/Side'
import { TraineesList } from '../../../src/components/TraineesList'
import { waiting } from '../../../src/friends/friends'
import { useCoachStore } from '../../../src/store/useCoachStore'
import { useFriendsStore } from '../../../src/store/useFriendsStore'
import { useNewTargets } from '../../../src/store/useTargetStore'

const VIEWS = [{ key: 'friends', label: 'Friends' }, { key: 'trainees', label: 'Trainees' }] as const

export default function People() {
  const router = useRouter()
  const [view, setView] = useState<'friends' | 'trainees'>('friends')  // the tab keeps its side while the app is open
  const { side } = useLocalSearchParams<{ side?: string }>()  // RA-59: a tapped daily review
  useEffect(() => { if (side === 'trainees') { setView('trainees'); router.setParams({ side: undefined }) } }, [side])
  const [list, setList] = useState(false)  // Friends as a list of people; opens on the feed
  const coachRequests = useCoachStore(s => s.home?.received.length ?? 0)
  const newTargets = useNewTargets()
  const news = useFriendsStore(s => waiting(s.home, coachRequests, newTargets))
  const bar = useMemo(() => ({ headerTitle: () => <Segmented options={VIEWS} value={view} onChange={setView} width={220} /> }), [view])  // same object between renders, so the bar isn't re-set every time
  return (
    <>
      <Stack.Screen options={bar} />
      {/* one button on each side, the same for Friends and Trainees: the switch between them must not move (Bar, 2026-12-19) */}
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View><Bell news={news} onPress={() => router.push('/friends/waiting')} /></Stack.Toolbar.View>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="person.badge.plus" accessibilityLabel="Add a friend or a runner" onPress={() => router.push('/friends')} />
      </Stack.Toolbar>
      <Side on={view === 'friends' && !list}><FriendsFeed onSwitch={() => setList(true)} /></Side>
      <Side on={view === 'friends' && list}><FriendsList onSwitch={() => setList(false)} /></Side>
      <Side on={view === 'trainees'}><TraineesList /></Side>
    </>
  )
}
