// People tab: Friends (RA-48), as a feed or a list of people | Trainees (RA-49). Each list is built when first shown, then stays mounted and reloads on focus.
import { useEffect, useMemo } from 'react'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { Bell } from '../../../src/components/Bell'
import { FriendsFeed } from '../../../src/components/FriendsFeed'
import { FriendsList } from '../../../src/components/FriendsList'
import { Segmented } from '../../../src/components/Segmented'
import { Side } from '../../../src/components/Side'
import { TraineesList } from '../../../src/components/TraineesList'
import { useRemembered } from '../../../src/utils/useRemembered'

const VIEWS = [{ key: 'friends', label: 'Friends' }, { key: 'trainees', label: 'Trainees' }] as const

export default function People() {
  const router = useRouter()
  const [view, setView] = useRemembered('people', 'friends', ['friends', 'trainees'] as const)
  const { side } = useLocalSearchParams<{ side?: string }>()  // RA-59: a tapped daily review
  useEffect(() => { if (side === 'trainees') { setView('trainees'); router.setParams({ side: undefined }) } }, [side])
  const [show, setShow] = useRemembered('friends', 'feed', ['feed', 'list'] as const), list = show === 'list'   // Friends as a feed or a list of people
  const bar = useMemo(() => ({ headerTitle: () => <Segmented options={VIEWS} value={view} onChange={setView} width={220} /> }), [view])  // same object between renders, so the bar isn't re-set every time
  return (
    <>
      <Stack.Screen options={bar} />
      {/* one button on each side, the same for Friends and Trainees: the switch between them must not move (Bar, 2026-12-19) */}
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View><Bell /></Stack.Toolbar.View>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="person.badge.plus" accessibilityLabel="Add a friend or a runner" onPress={() => router.push('/friends')} />
      </Stack.Toolbar>
      <Side on={view === 'friends' && !list}><FriendsFeed onSwitch={() => setShow('list')} /></Side>
      <Side on={view === 'friends' && list}><FriendsList onSwitch={() => setShow('feed')} /></Side>
      <Side on={view === 'trainees'}><TraineesList /></Side>
    </>
  )
}
