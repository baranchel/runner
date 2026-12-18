// Thin bar: how far `value` is towards `goal`. Used by the achievement badges (RA-37) and targets (RA-23).
import { StyleSheet, View } from 'react-native'
import { palette } from '../utils/tokens'

export function ProgressBar({ value, goal, color, height = 4, track }: { value: number; goal: number; color: string; height?: number; track?: string }) {
  const pct = Math.min(100, Math.max(0, (value / goal) * 100))
  return (
    <View style={[s.track, { height, borderRadius: height / 2 }, track != null && { backgroundColor: track }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.floor(pct) }}>
      <View style={{ width: `${pct}%`, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  )
}

const s = StyleSheet.create({
  track: { alignSelf: 'stretch', backgroundColor: palette.fillSoft, overflow: 'hidden' },
})
