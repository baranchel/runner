// Thin bar: how far `value` is towards `goal` (achievement badges, RA-37). What is left is hatched when the bar is tall enough to show it.
import { StyleSheet, View } from 'react-native'
import { Line, Svg } from 'react-native-svg'
import { palette } from '../utils/tokens'

export function ProgressBar({ value, goal, color, height = 4 }: { value: number; goal: number; color: string; height?: number }) {
  const pct = Math.min(100, Math.max(0, (value / goal) * 100))
  return (
    <View style={[s.track, { height, borderRadius: height / 2 }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.floor(pct) }}>
      {height >= 8 && (
        <Svg style={StyleSheet.absoluteFill}>
          <Line x1="0" x2="100%" y1={height / 2} y2={height / 2} stroke={color} strokeOpacity={0.3} strokeWidth={height} strokeDasharray={[1.5, 4.5]} />
        </Svg>
      )}
      <View style={{ width: `${pct}%`, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  )
}

const s = StyleSheet.create({
  track: { alignSelf: 'stretch', backgroundColor: palette.fillSoft, overflow: 'hidden' },
})
