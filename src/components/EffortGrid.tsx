// RA-79 on the New run card: ten buttons, one tap is the answer. The run screen has the slider (EffortSteps) and the notes.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { EFFORT, effortText } from '../run/feel'
import { effortColors, effortInk, font } from '../utils/tokens'

export function EffortGrid({ onPick }: { onPick: (rpe: number) => void }) {
  const row = (from: number) => (
    <View style={s.row}>
      {EFFORT.slice(from, from + 5).map((_, i) => {
        const n = from + i + 1
        return (
          <TouchableOpacity key={n} style={[s.step, { backgroundColor: effortColors[n - 1] }]} activeOpacity={0.6} onPress={() => onPick(n)}
            accessibilityRole="button" accessibilityLabel={effortText(n)}>
            <Text style={[font.bodyStrong, { color: effortInk(n) }]} maxFontSizeMultiplier={1.4}>{n}</Text>
          </TouchableOpacity>
        )
      })}
    </View>
  )
  return (
    <View style={s.grid}>
      {row(0)}
      {row(5)}
      <View style={s.ends} accessibilityElementsHidden>
        <Text style={font.caption}>1 {EFFORT[0][0]}</Text>
        <Text style={font.caption}>10 {EFFORT[9][0]}</Text>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  grid: { gap: 8, marginTop: 8 },
  row:  { flexDirection: 'row', gap: 8 },
  step: { flex: 1, minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
})
