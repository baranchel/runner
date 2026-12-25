// RA-59: "Tell me when Dana runs", on the page of a friend or a trainee. Stronger than the general setting in More → Notifications.
import { useState } from 'react'
import { Alert, Switch } from 'react-native'
import { setPersonNotify } from '../api/notify'
import { askOnce } from '../notify/native'
import { personChoice, personOn } from '../notify/notify'
import { usePermission } from '../notify/usePermission'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { useProfileStore } from '../store/useProfileStore'
import { palette } from '../utils/tokens'
import { Group, Row } from './ui'

export function PersonNotify({ id, first, asTrainee, saved }: { id: string; first: string; asTrainee: boolean; saved: boolean | null | undefined }) {
  const notify = useProfileStore(s => s.profile?.notify)
  const [permission] = usePermission()
  const [tapped, setTapped] = useState<boolean | null>(null)   // shown while it is on its way
  const on = tapped ?? personOn(saved, notify, asTrainee)
  const label = `Tell me when ${first} runs`

  const flip = async (next: boolean) => {
    if (tapped !== null) return
    setTapped(next)
    const res = await setPersonNotify(id, asTrainee, personChoice(next, notify, asTrainee))
    await (asTrainee ? useCoachStore : useFriendsStore).getState().loadHome()
    setTapped(null)
    if (!res?.data) Alert.alert("Couldn't save", 'Check your connection and try again.')
    else if (next) askOnce()
  }

  return (
    <Group note={on && permission === 'off' ? 'Notifications are off for Soleprint in the iPhone settings.' : undefined}>
      <Row label={label} right={
        <Switch value={on} onValueChange={flip} accessibilityLabel={label} trackColor={{ true: palette.running, false: palette.fill }} ios_backgroundColor={palette.fill} />
      } />
    </Group>
  )
}
