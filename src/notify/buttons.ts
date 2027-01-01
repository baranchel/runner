// What a tapped message or one of its buttons does. Every button opens the app: iOS drops one that doesn't once the app is closed.
// Nothing is shared by a button alone: Accept opens what the friend will see, or says what a coach sees.
import { Alert } from 'react-native'
import { approveCoach, coachHome } from '../api/coach'
import { approveRequest, friendsHome } from '../api/friends'
import { racesHome } from '../api/races'
import { weekFrom } from '../coach/coach'
import { COACH_SEES } from '../components/Person'
import { answerInvite, askDistance } from '../components/RaceInvite'
import { syncNow } from '../db/sync'
import { approve } from '../friends/approve'
import { invited, mine } from '../races/races'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { unitsNow } from '../store/useProfileStore'
import { useRaceStore } from '../store/useRaceStore'
import { idIn, routeOf, type Route } from './notify'
import { confirmType } from './remind'

type Go = (to: Route) => void
const offline = () => Alert.alert("Your answer wasn't sent", 'Check your connection and try again.')
const gone = (text: string) => Alert.alert('Not there any more', text)
/** iOS drops a question that opens while a page is still sliding in. */
const settled = () => new Promise(r => setTimeout(r, 1200))

export async function press(button: string, data: unknown, go: Go): Promise<void> {
  const id = (k: string) => idIn(data, k), x = (data ?? {}) as Record<string, unknown>
  const person = id('person'), run = id('run'), entry = id('entry')
  if (button === 'confirm') return go(confirmType(data))
  if (button === 'rate' && run) return go(`/run/${run}/feel`)
  if (button === 'kudos' && person && run) {
    // saved first: the page asks the server whether I gave kudos
    const ok = await (x.kind === 'traineeRun' ? useCoachStore.getState().giveKudos(person, run, true) : useFriendsStore.getState().giveKudos({ owner: person, id: run }, true))
    if (ok === false) Alert.alert('Kudos not given', 'Check your connection. The run may also not be there any more.')
    return go(routeOf(data))
  }
  if ((button === 'in' || button === 'out') && entry) return race(entry, button === 'in', () => go(routeOf(data)))
  if (button === 'accept' && person) return x.coach === true ? coach(person, go) : friend(person, go)
  go(routeOf(data))
}

async function race(entry: string, yes: boolean, open: () => void) {
  const res = await racesHome()   // not the store: at the start of the app it may not have loaded yet
  if (!res) { offline(); return open() }
  const find = () => { const { rows, races } = useRaceStore.getState(); return invited(res.data.invites.filter(i => i.entry === entry), races, mine(rows, races), Date.now())[0] }
  if (!find()) await syncNow()    // a race that is new on the list
  const item = find()
  if (!item) return gone('This invitation was answered or removed, the race is over, or it is already in your calendar.')
  if (!yes) { await answerInvite(item, false, null); return }
  open()
  await settled()
  askDistance(item, unitsNow().dist, km => answerInvite(item, true, km))
}

async function friend(who: string, go: Go) {
  const res = await friendsHome()
  if (!res) { offline(); return go('/friends/waiting') }
  const l = res.data.received.find(r => r.person.id === who)
  if (!l) return gone('This request was answered or cancelled.')
  if (l.coachesMe) {   // sees everything as my coach: nothing to choose
    go('/friends/waiting')
    if (await approve(l.person, () => approveRequest(who, null))) Alert.alert(`You and ${l.person.name.split(' ')[0]} are now friends`)
    return
  }
  go({ pathname: '/friends/[id]', params: { id: who, mode: 'approve', name: l.person.name, username: l.person.username ?? '', photo: l.person.photo ?? '' } })
}

async function coach(who: string, go: Go) {
  const res = await coachHome(weekFrom(new Date(), unitsNow().weekStart))
  go('/friends/waiting')
  if (!res) return offline()
  const p = res.data.received.find(r => r.id === who)
  if (!p) return gone('This request was answered or cancelled.')
  await settled()
  Alert.alert(`${p.name} wants to coach you`, COACH_SEES, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Approve', onPress: () => { approve(p, () => approveCoach(who)) } },
  ])
}
