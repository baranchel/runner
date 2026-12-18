// People tab: Friends (RA-48) | Trainees (RA-49). Each list is built when first shown, then stays mounted and reloads on focus.
import { useMemo, useState } from 'react'
import { Stack, useRouter } from 'expo-router'
import { FriendsFeed } from '../../../src/components/FriendsFeed'
import { Segmented } from '../../../src/components/Segmented'
import { Side } from '../../../src/components/Side'
import { TraineesList } from '../../../src/components/TraineesList'

const VIEWS = [{ key: 'friends', label: 'Friends' }, { key: 'trainees', label: 'Trainees' }] as const

export default function People() {
  const router = useRouter()
  const [view, setView] = useState<'friends' | 'trainees'>('friends')  // the tab keeps its side while the app is open
  const bar = useMemo(() => ({ headerTitle: () => <Segmented options={VIEWS} value={view} onChange={setView} width={220} /> }), [view])  // same object between renders, so the bar isn't re-set every time
  return (
    <>
      <Stack.Screen options={bar} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="person.badge.plus" accessibilityLabel="Add a friend or a runner" onPress={() => router.push('/friends')} />
      </Stack.Toolbar>
      <Side on={view === 'friends'}><FriendsFeed /></Side>
      <Side on={view === 'trainees'}><TraineesList /></Side>
    </>
  )
}
