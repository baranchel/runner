// iOS-style row delete (RA-8 shoes, RA-49 trainees / coaches / friends): a short swipe left reveals the red button;
// swiping most of the way across (past FULL) stretches the red over the row and asks on release.
// ask(close): show the confirmation; call close() when the user cancels, so the row slides back.
import { useRef, type ReactNode } from 'react'
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated'
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable'
import { colors, fonts } from '../utils/tokens'

const FULL = Dimensions.get('window').width * 0.5
const ACTION_W = 88

export function SwipeToRemove({ label, ask, radius = 16, children }: {
  label: string               // "Delete" / "Remove"
  ask: (close: () => void) => void
  radius?: number             // the row's corner radius
  children: ReactNode
}) {
  const ref = useRef<SwipeableMethods>(null)
  const armed = useSharedValue(false)
  const go = () => ask(() => ref.current?.close())
  return (
    <ReanimatedSwipeable ref={ref} friction={1} rightThreshold={40}
      onSwipeableWillOpen={() => { if (armed.value) go() }}
      renderRightActions={(_, drag) => <Action drag={drag} armed={armed} label={label} radius={radius} onPress={go} />}>
      {/* opaque backing: a row dims when pressed, which would show the red action behind it */}
      <View style={{ backgroundColor: colors.bgApp, borderRadius: radius }}>{children}</View>
    </ReanimatedSwipeable>
  )
}

function Action({ drag, armed, label, radius, onPress }: {
  drag: SharedValue<number>; armed: SharedValue<boolean>; label: string; radius: number; onPress: () => void
}) {
  useAnimatedReaction(() => drag.value < -FULL, on => { armed.value = on })
  const red = useAnimatedStyle(() => ({ width: Math.max(ACTION_W, -drag.value) }))
  return (
    <View style={{ width: ACTION_W + 10 }}>
      <Animated.View style={[s.action, { borderRadius: radius }, red]}>
        <TouchableOpacity style={s.touch} activeOpacity={0.8} onPress={onPress} accessibilityRole="button">
          <Text style={s.text}>{label}</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  )
}

const s = StyleSheet.create({
  action: { position: 'absolute', right: 0, top: 0, bottom: 0, backgroundColor: colors.danger },
  touch:  { flex: 1, alignItems: 'center', justifyContent: 'center' },
  text:   { fontFamily: fonts.body, fontSize: 14, fontWeight: '700', color: '#fff' },
})
