// A tap on somebody in a list of comments or kudos: their page if we are connected, else their profile.
import type { useRouter } from 'expo-router'
import { whereTo } from '../comments/comments'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import type { Person } from './friends'

export function openPerson(p: Person, router: Pick<ReturnType<typeof useRouter>, 'push'>) {
  const friends = useFriendsStore.getState().home?.friends ?? [], coach = useCoachStore.getState().home
  const to = whereTo(p.id, { friends: friends.map(l => l.person.id), coaches: coach?.coaches.map(x => x.id) ?? [],
    trainees: [...(coach?.trainees.map(x => x.id) ?? []), ...friends.filter(l => l.coachedByMe).map(l => l.person.id)] })
  // linked people under their full name, as everywhere else
  const name = friends.find(l => l.person.id === p.id)?.person.name ?? [...(coach?.coaches ?? []), ...(coach?.trainees ?? [])].find(x => x.id === p.id)?.name ?? p.name
  const who = { name, username: p.username ?? '', photo: p.photo ?? '' }
  if (to === 'trainee') router.push({ pathname: '/trainee/[tid]', params: { tid: p.id, ...who } })
  else if (to === 'person') router.push({ pathname: '/person/[id]', params: { id: p.id, ...who } })
  else if (p.username) router.push({ pathname: '/friends/profile', params: { id: p.id, ...who } })
}
