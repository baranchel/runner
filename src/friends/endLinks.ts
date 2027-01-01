// Ending a friendship or coaching: the question, the call, and reading both lists again. Used by the swipe in the lists and by the person pages.
import { Alert } from 'react-native'
import { removeCoaching } from '../api/coach'
import { removeFriend } from '../api/friends'
import { removeTraineeText } from '../coach/coach'
import { syncNow } from '../db/sync'
import { forgetPictures } from '../routes/picture'
import { useAuthStore } from '../store/useAuthStore'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { removeFriendText, type Link, type Person } from './friends'

type Then = {
  done?: () => void    // it ended
  close?: () => void   // cancelled, failed or done: a swiped row slides back
}
const first = (p: Person) => p.name.split(' ')[0]
const busy = new Set<string>()  // one at a time per person and kind of link

/** A friend moves between the lists when coaching starts or ends, so both are read again. */
export function reloadPeople() {
  useCoachStore.getState().loadHome()
  return useFriendsStore.getState().refresh()
}

/** Decline, cancel and remove. false = it failed and the user was told, or the same person's last one is still on its way. */
async function end(id: string, call: () => Promise<{ data: null } | null>, lock = id): Promise<boolean> {
  if (busy.has(lock)) return false
  busy.add(lock)
  const res = await call()
  busy.delete(lock)
  if (!res) { Alert.alert("Couldn't save", 'Check your connection and try again.'); return false }
  forgetPictures(id)
  reloadPeople()
  syncNow()  // a former coach's targets are the user's own now
  return true
}

const ask = (id: string, title: string, text: string, call: () => Promise<{ data: null } | null>, { done, close }: Then) => Alert.alert(title, text, [
  { text: 'Cancel', style: 'cancel', onPress: close },
  { text: 'Remove', style: 'destructive', onPress: async () => { if (await end(id, call)) done?.(); close?.() } },
])

const me = () => useAuthStore.getState().session?.user.id ?? ''

export const askRemoveFriend = (l: Pick<Link, 'person' | 'coachesMe' | 'coachedByMe'>, then: Then = {}) =>
  ask(l.person.id, `Remove ${l.person.name}?`, removeFriendText(l), () => removeFriend(l.person.id), then)

/** friends = still friends after it: then the user chooses what the former coach sees. */
export const askRemoveCoach = (p: Person, friends: boolean, then: Then = {}) =>
  ask(p.id, `Remove ${p.name} as your coach?`, friends ? `You're still friends. Next you choose what ${first(p)} sees.` : `${first(p)} won't see your runs any more.`,
    () => removeCoaching(p.id, me()), then)

export const askRemoveTrainee = (p: Person, friends: boolean, then: Then = {}) =>
  ask(p.id, `Remove ${p.name}?`, removeTraineeText(first(p), friends), () => removeCoaching(me(), p.id), then)

export const cancelCoachRequest = (trainee: string) => end(trainee, () => removeCoaching(me(), trainee), `coach-${trainee}`)
export const declineCoach = (coach: string) => end(coach, () => removeCoaching(coach, me()), `coach-${coach}`)   // both requests of one person can be declined together
export const dropFriendRequest = (other: string) => end(other, () => removeFriend(other))
