// RA-67: the picture of a race's city: from the app itself, so it is there at once and offline; a newer one from the bucket. Without one, a plain tile with its code.
import { useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { cityPhoto } from '../api/races'
import { CITIES } from '../pictures'
import type { Race } from '../races/races'
import { font, palette } from '../utils/tokens'

/** No width = as wide as its place. */
export function RacePicture({ race, code, width, height }: { race: Race | null; code: string; width?: number; height: number }) {
  const [failed, setFailed] = useState<string | null>(null)
  const file = race?.photo && race.photo !== failed ? race.photo : null
  return (
    <View style={[s.box, { height }, width != null && { width, borderRadius: 12 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {file
        ? <Image source={CITIES[file] ?? { uri: cityPhoto(file) }} style={s.photo} resizeMode="cover" onError={() => setFailed(file)} />
        : <Text style={[width != null ? font.bodyStrong : font.number, { color: palette.runningDeep }]} maxFontSizeMultiplier={1.2}>{code}</Text>}
    </View>
  )
}

const s = StyleSheet.create({
  photo: { width: '100%', height: '100%' },   // needed: a picture inside the app otherwise keeps its own size (900 × 563)
  box: { backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
})
