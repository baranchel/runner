// Over a card while its video is made. Share run (RA-62) and the year recap (RA-69).
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { buttons, font, shape } from '../utils/tokens'
import { RunnerLap } from './RunnerLap'

export function Making({ done, onCancel }: { done: number; onCancel(): void }) {
  return (
    <View style={s.over}>
      <View style={s.box}>
        <RunnerLap done={done} width={96} stroke={6} size={20} label="Making the video" />
        <Text style={font.support} accessible={false}>Making the video · {Math.round(done * 100)}%</Text>
        <TouchableOpacity style={buttons.link} onPress={onCancel}><Text style={buttons.linkText}>Cancel</Text></TouchableOpacity>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  box:  { ...shape.card, alignItems: 'center', gap: 8, minWidth: 180 },
})
