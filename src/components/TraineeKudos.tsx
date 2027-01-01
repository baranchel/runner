// A coach's kudos on a trainee's run, and the comments: all a coach can add on that screen. Data from useCoachStore (memory only).
import { Alert } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useCoachStore } from '../store/useCoachStore'
import { Reactions } from './Reactions'

const NONE = { kudos: 0, mine: false }

export function TraineeKudos({ run }: { run: string }) {
  const { tid } = useLocalSearchParams<{ tid: string }>()
  const item = useCoachStore(s => {
    const t = s.trainees[tid]
    return t && t !== 'gone' ? t.kudos[run] ?? NONE : NONE
  })
  const comments = useCoachStore(s => { const t = s.trainees[tid]; return t && t !== 'gone' ? t.comments[run] : undefined })
  const press = async () => {
    if ((await useCoachStore.getState().giveKudos(tid, run, !item.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  return <Reactions item={{ ...item, owner: tid, id: run, comments }} onKudos={press} />
}
