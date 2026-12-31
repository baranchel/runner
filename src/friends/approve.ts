// Approving a friend or coach: the bell and the button on the notification do the same.
import { Alert } from 'react-native'
import { askOnce } from '../notify/native'
import { uploadRoutes } from '../routes/uploadRoutes'
import { reloadPeople } from './endLinks'
import type { Person } from './friends'

/** true = approved. */
export async function approve(p: Person, call: () => Promise<{ data: boolean } | null>): Promise<boolean> {
  const res = await call()
  if (!res) { Alert.alert("Couldn't save", 'Check your connection and try again.'); return false }
  if (!res.data) Alert.alert('Request not there any more', `${p.name.split(' ')[0]} cancelled it.`)
  else askOnce()
  reloadPeople()
  uploadRoutes(true)  // asks the server first: nothing is sent when nobody may see routes
  return res.data
}
