// iOS-style row delete (RA-8 shoes, RA-49 trainees / coaches / friends, RA-58 targets): a short swipe left reveals the red button;
// swiping most of the way across (past FULL) stretches the red over the row and asks on release.
// edit: a grey Edit button left of the red one. Both grow with the finger; past the long-swipe point the red covers Edit.
// ask(close): show the confirmation; call close() when the user cancels, so the row slides back.
import { useRef, type ReactNode } from 'react'
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable'
import { font, palette } from '../utils/tokens'

const W = Dimensions.get('window').width
// one button / two: their width at rest, and how far a long swipe goes (two need more room before it)
const ONE = { width: 88, full: W * 0.5 }, TWO = { width: 76, full: W * 0.65 }

export function SwipeToRemove({ label, ask, edit, radius = 16, background = palette.page, children }: {
  label: string               // "Delete" / "Remove"
  ask: (close: () => void) => void
  edit?: () => void
  radius?: number             // the row's corner radius
  background?: string         // what the row sits on: the page, or white inside a Group
  children: ReactNode
}) {
  const ref = useRef<SwipeableMethods>(null)
  const armed = useSharedValue(false)
  const go = () => ask(() => ref.current?.close())
  return (
    <ReanimatedSwipeable ref={ref} friction={1} rightThreshold={40}
      onSwipeableWillOpen={() => { if (armed.value) go() }}
      renderRightActions={(_, drag) => <Action drag={drag} armed={armed} label={label} radius={radius} onPress={go}
        onEdit={edit && (() => { ref.current?.close(); edit() })} />}>
      {/* opaque backing: a row dims when pressed, which would show the red action behind it */}
      <View style={{ backgroundColor: background, borderRadius: radius }}>{children}</View>
    </ReanimatedSwipeable>
  )
}

function Action({ drag, armed, label, radius, onPress, onEdit }: {
  drag: SharedValue<number>; armed: SharedValue<boolean>; label: string; radius: number; onPress: () => void; onEdit?: () => void
}) {
  const { width, full } = onEdit ? TWO : ONE, rest = onEdit ? 2 * width : width
  const cover = useSharedValue(0)   // 0 = the red is one half, 1 = it covers Edit
  useAnimatedReaction(() => drag.value < -full, (on, was) => {
    armed.value = on
    if (on !== was) cover.value = withTiming(on ? 1 : 0, { duration: 180 })
  })
  const both = useAnimatedStyle(() => ({ width: Math.max(rest, -drag.value) }))
  const half = useAnimatedStyle(() => ({ width: Math.max(rest, -drag.value) / 2 }))
  const red = useAnimatedStyle(() => {
    const all = Math.max(rest, -drag.value)
    return { width: onEdit ? all * (0.5 + cover.value / 2) : all }
  })
  return (
    <View style={{ width: rest + 10 }}>
      {onEdit && (
        <Animated.View style={[s.action, s.edit, { borderRadius: radius }, both]}>
          <Animated.View style={[s.half, half]}>
            <TouchableOpacity style={s.touch} activeOpacity={0.8} onPress={onEdit} accessibilityRole="button">
              <Text style={s.text}>Edit</Text>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      )}
      <Animated.View style={[s.action, { borderRadius: radius }, red]}>
        <TouchableOpacity style={s.touch} activeOpacity={0.8} onPress={onPress} accessibilityRole="button">
          <Text style={s.text} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  )
}

const s = StyleSheet.create({
  action: { position: 'absolute', right: 0, top: 0, bottom: 0, backgroundColor: palette.danger },
  edit:   { backgroundColor: palette.inkSecondary },
  half:   { flex: 1 },
  touch:  { flex: 1, alignItems: 'center', justifyContent: 'center' },
  text:   { ...font.link, color: palette.onRunning },
})
