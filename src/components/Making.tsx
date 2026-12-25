// Over a card while its video is made. Share run (RA-62) and the year recap (RA-69).
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Circle, Svg } from 'react-native-svg'
import { buttons, font, palette, shape } from '../utils/tokens'

export function Making({ done, onCancel }: { done: number; onCancel(): void }) {
  return (
    <View style={s.over}>
      <View style={s.box}>
        <Ring done={done} />
        <Text style={font.support}>Making the video</Text>
        <TouchableOpacity style={buttons.link} onPress={onCancel}><Text style={buttons.linkText}>Cancel</Text></TouchableOpacity>
      </View>
    </View>
  )
}

const R = 22, AROUND = 2 * Math.PI * R
function Ring({ done }: { done: number }) {
  return (
    <View accessible accessibilityLabel="Making the video" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}>
      <Svg width={52} height={52}>
        <Circle cx={26} cy={26} r={R} fill="none" stroke={palette.fill} strokeWidth={5} />
        <Circle cx={26} cy={26} r={R} fill="none" stroke={palette.running} strokeWidth={5}
          strokeDasharray={[AROUND * done, AROUND]} transform="rotate(-90 26 26)" />
      </Svg>
    </View>
  )
}

const s = StyleSheet.create({
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  box:  { ...shape.card, alignItems: 'center', gap: 8, minWidth: 180 },
})
