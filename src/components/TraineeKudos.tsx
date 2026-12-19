// A coach's kudos on a trainee's run, the only thing to change on that screen. Data from useCoachStore (memory only).
import { Alert } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useCoachStore } from '../store/useCoachStore'
import { KudosButton } from './FriendsFeed'

const NONE = { kudos: 0, mine: false }

export function TraineeKudos({ run }: { run: string }) {
  const { tid } = useLocalSearchParams<{ tid: string }>()
  const item = useCoachStore(s => {
    const t = s.trainees[tid]
    return t && t !== 'gone' ? t.kudos[run] ?? NONE : NONE
  })
  const press = async () => {
    if ((await useCoachStore.getState().giveKudos(tid, run, !item.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  return <KudosButton item={item} onPress={press} />
}
