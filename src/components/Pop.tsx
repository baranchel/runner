// What an achievement does when it appears (spec 2026-12-24-animations). These are Reanimated `entering` animations:
// they play once, when the view is first shown. With Reduce Motion iOS shows the view as its style says, straight away.
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, FadeIn, FadeInDown, Keyframe } from 'react-native-reanimated'
import { confetti, HOP, STEP_MS } from '../utils/motion'
import { palette } from '../utils/tokens'

const out = Easing.out(Easing.cubic)

/** A badge springs in: small and turned, a little too big, then right. */
export const popIn = (delay: number) => new Keyframe({
  0:   { opacity: 0, transform: [{ scale: 0.2 }, { rotate: '-14deg' }] },
  55:  { opacity: 1, transform: [{ scale: 1.1 }, { rotate: '4deg' }], easing: out },
  78:  { opacity: 1, transform: [{ scale: 0.97 }, { rotate: '-1deg' }] },
  100: { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
}).duration(750).delay(delay)

/** A line of text comes up. */
export const lineIn = (delay: number) => FadeInDown.duration(350).delay(delay)
/** Text on a podium step. */
export const textIn = (delay: number) => FadeIn.duration(300).delay(delay)

/** A podium step rises from the floor and hops. The step is HOP taller than it looks, so the floor stays covered. */
export const riseIn = (height: number, delay: number) => new Keyframe({
  0:   { transform: [{ translateY: height }] },
  70:  { transform: [{ translateY: -HOP }], easing: out },
  100: { transform: [{ translateY: 0 }] },
}).duration(STEP_MS).delay(delay)

const COLORS = [palette.running, palette.runningSoft, palette.gold, palette.runningPale]
const PIECES = confetti(22)

/** For a new 1st place. Lies over the badge, takes no touches; each piece ends invisible, as its style is. */
export function Confetti({ delay, colors = COLORS }: { delay: number; colors?: readonly string[] }) {
  return (
    <View style={[StyleSheet.absoluteFill, s.middle]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {PIECES.map((p, i) => (
        <Animated.View key={i} style={[s.piece, { backgroundColor: colors[p.color % colors.length] }]} entering={new Keyframe({
          0:   { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
          15:  { opacity: 1, transform: [{ translateX: p.x * 0.4 }, { translateY: p.y * 0.4 }, { rotate: `${p.turn * 0.3}deg` }] },
          100: { opacity: 0, transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.turn}deg` }], easing: out },
        }).duration(1100).delay(delay)} />
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  middle: { alignItems: 'center', justifyContent: 'center' },
  piece:  { position: 'absolute', width: 7, height: 11, borderRadius: 2, opacity: 0 },
})
