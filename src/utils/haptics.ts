// Small vibrations. Only where spec 2026-12-25-recap-video §4 lists them; iOS follows the user's System Haptics setting.
import { AppState } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

type Lib = typeof import('expo-haptics')
/** Nothing in builds before 1.6.0, and never while the app is in the background. */
function feel(play: (h: Lib) => Promise<void>) {
  if (AppState.currentState === 'background' || requireOptionalNativeModule('ExpoHaptics') === null) return
  import('expo-haptics').then(play).catch(() => {})
}
/** Something was chosen, or the next card came. */
export const tapFeel = () => feel(h => h.impactAsync(h.ImpactFeedbackStyle.Light))
/** Something was earned. */
export const successFeel = () => feel(h => h.notificationAsync(h.NotificationFeedbackType.Success))
