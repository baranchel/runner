// RA-59: everything that touches iOS notifications. Loaded lazily: the package fails at import where its native part is missing (Expo Go, builds before 1.6.0).
import { Alert } from 'react-native'
import { requireOptionalNativeModule } from 'expo'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { forgetDevice, registerDevice } from '../api/notify'
import { getEpoch, getMeta, setMeta } from '../db/queries'
import { useAuthStore } from '../store/useAuthStore'
import { homeYear, recapYears } from '../recap/recap'
import { unitsNow, useProfileStore } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import { isoDate } from '../utils/profile'
import { BUTTONS, isOn, nextRecap, quietAt, type Button, type Planned, type Reminder } from './notify'
import { planReminders } from './remind'

type Lib = typeof import('expo-notifications')
let mod: Promise<Lib | null> | null = null
function lib(): Promise<Lib | null> {
  mod ??= requireOptionalNativeModule('ExpoPushTokenManager') === null ? Promise.resolve(null)
    : import('expo-notifications').then(n => {
      // the app is open: no banner, the screens show what is new
      // (a reminder waits in the list, as it comes only once)
      n.setNotificationHandler({ handleNotification: async x => ({ shouldShowBanner: false, shouldShowList: x.request.content.data?.kind === 'remind', shouldPlaySound: false, shouldSetBadge: false }) })
      return n
    }).catch(() => null)
  return mod
}

const TOKEN = 'push_token'              // sync_state: this login's
// AsyncStorage: survives a logout, or both would come again
const ASKED = 'notify_asked'            // per phone
const recapKey = () => `recap_plan:${useAuthStore.getState().session?.user.id}`

/** none = this build can't; ask = iOS was never asked; off = refused in iOS. */
export type Permission = 'on' | 'off' | 'ask' | 'none'
export async function permission(): Promise<Permission> {
  const n = await lib()
  if (!n) return 'none'
  const p = await n.getPermissionsAsync().catch(() => null)
  return !p ? 'none' : p.granted ? 'on' : p.canAskAgain ? 'ask' : 'off'
}

/** Apple's own question; it only shows once ever. */
export async function askApple(): Promise<void> {
  const n = await lib()
  await AsyncStorage.setItem(ASKED, '1').catch(() => {})
  await n?.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }).catch(() => null)
  await register()
}

/** Our own question first, once per phone, at a moment when it makes sense (spec §3). */
export async function askOnce(): Promise<void> {
  if ((await permission()) !== 'ask' || (await AsyncStorage.getItem(ASKED).catch(() => '1'))) return
  await AsyncStorage.setItem(ASKED, '1').catch(() => {})
  Alert.alert('Get notified?', 'Soleprint can remind you to classify and rate a run, and tell you about friends and your coach. You choose which ones in More → Notifications.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Turn on', onPress: () => { askApple() } },
  ])
}

/** At every opening: this phone belongs to this user, in this time zone and unit. */
let leaving = -1   // the login that is logging out: a token on its way must not register it again
export async function register(): Promise<void> {
  const n = await lib(), epoch = getEpoch()
  if (!n || (await permission()) !== 'on') return
  for (const [kind, list] of Object.entries(BUTTONS)) setButtons(n, kind, list)
  scheduleRecap()
  planReminders()
  try {
    const token = (await n.getExpoPushTokenAsync()).data
    if (getEpoch() !== epoch || leaving === epoch) return
    setMeta(TOKEN, token)
    await registerDevice(token, Intl.DateTimeFormat().resolvedOptions().timeZone, unitsNow().dist)
  } catch (e) { console.warn('[notify] not registered', e) }
}

/** Before logout, while the server still knows us. Offline it is skipped: the next login on this phone takes the token over. */
export async function forget(): Promise<void> {
  leaving = getEpoch()
  const token = getMeta(TOKEN), n = await lib()
  if (token) await Promise.race([forgetDevice(token), new Promise(r => setTimeout(r, 3000))])
  await n?.unregisterForNotificationsAsync().catch(() => {})   // also when the server didn't hear us: Apple delivers nothing more here
}
/** The logout failed. */
export function stay() { leaving = -1; register() }

/** The next user of this phone sees nothing of this one. */
export async function clearMessages(): Promise<void> {
  const n = await lib()
  if (!n) return
  n.clearLastNotificationResponse()
  await Promise.all([n.cancelAllScheduledNotificationsAsync(), n.dismissAllNotificationsAsync()]).catch(() => {})
}

// One after the other: the package reads the list of categories and writes it back, so two at once can lose one.
let categories: Promise<unknown> = Promise.resolve()
const inTurn = (f: () => Promise<unknown>) => (categories = categories.then(f).catch(e => console.warn('[notify] buttons', e)))
/** The buttons a held message shows. Each opens the app: one that doesn't is lost when iOS has closed the app. */
const setButtons = (n: Lib, category: string, list: readonly Button[]) => inTurn(() =>
  n.setNotificationCategoryAsync(category, list.map(([identifier, buttonTitle]) => ({ identifier, buttonTitle, options: { opensAppToForeground: true } }))))

/** Plans the reminder, changes it, or takes it back (null). `at` = ms; once that has passed it is only taken back. */
export async function remind(id: string, at: number, m: Reminder | null): Promise<void> {
  const epoch = getEpoch(), n = await lib()
  if (!n) return
  if (!m) {
    await Promise.all([n.cancelScheduledNotificationAsync(id), n.dismissNotificationAsync(id), inTurn(() => n.deleteNotificationCategoryAsync(id))])
    return
  }
  if (at <= Date.now()) {   // it came: gone once it asks for something that is done
    const shown = (await n.getPresentedNotificationsAsync()).find(x => x.request.identifier === id)
    if (shown && shown.request.content.body !== m.body) await n.dismissNotificationAsync(id)
    return
  }
  if ((await permission()) !== 'on') return
  if (m.buttons.length) await setButtons(n, id, m.buttons)
  if (getEpoch() !== epoch) return
  const { title, body, data } = m, date = new Date(at)
  await n.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, data, sound: quietAt(date) ? false : 'default', ...(m.buttons.length ? { categoryIdentifier: id } : {}) },
    trigger: { type: n.SchedulableTriggerInputTypes.DATE, date },
  })
}

/** "Your 2026 is ready", planned on the phone. Called again whenever something about it may have changed. */
export async function scheduleRecap(): Promise<void> {
  const n = await lib(), epoch = getEpoch()
  if (!n || (await permission()) !== 'on' || getEpoch() !== epoch) return
  const now = new Date(), key = recapKey(), saved = await AsyncStorage.getItem(key).catch(() => null)
  if (getEpoch() !== epoch) return
  const next = nextRecap(now, saved ? JSON.parse(saved) as Planned : null)
  if (!next) return   // it came already, or its time is over
  const wanted = isOn(useProfileStore.getState().profile?.notify, 'recap') && !getMeta(`recap_closed:${next.year}`)
    && recapYears(useRunStore.getState().runs, isoDate(now)).some(y => y.year === next.year)
  if (!wanted) { await AsyncStorage.removeItem(key).catch(() => {}); await n.cancelScheduledNotificationAsync('recap').catch(() => {}); return }
  await AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {})
  await n.scheduleNotificationAsync({
    identifier: 'recap',
    content: { title: `Your ${next.year} is ready`, body: 'Look back on your year of running.', data: { kind: 'recap', year: next.year }, sound: 'default' },
    trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: next.at },
  }).catch(e => console.warn('[notify] recap not planned', e))
}
/** Opened, or its card closed, while Home offers it: nothing left to announce. */
export async function recapDone(year: number): Promise<void> {
  if (homeYear(isoDate(new Date())) !== year) return
  await AsyncStorage.setItem(recapKey(), JSON.stringify({ year, at: 0 } satisfies Planned)).catch(() => {})
  await (await lib())?.cancelScheduledNotificationAsync('recap').catch(() => {})
}

/** Calls back with a tapped message's data and which button it was, also the tap that started the app; `arrived` = one came while the app is open. */
export function onMessages(tapped: (data: unknown, button: string) => void, arrived: () => void): () => void {
  let off = false
  const subs: { remove: () => void }[] = []
  lib().then(n => {
    if (!n || off) return
    let last = ''
    const open = (r: import('expo-notifications').NotificationResponse | null) => {
      if (!r) return
      const key = `${r.notification.request.identifier} ${r.notification.date}`   // the first tap can come both ways
      n.clearLastNotificationResponse()
      if (key === last) return
      last = key
      tapped(r.notification.request.content.data, r.actionIdentifier)
    }
    subs.push(n.addNotificationResponseReceivedListener(open), n.addNotificationReceivedListener(arrived))
    open(n.getLastNotificationResponse())
  })
  return () => { off = true; subs.forEach(s => s.remove()) }
}
