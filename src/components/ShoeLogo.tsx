// Brand logo (original colours on a white circle) from the app itself, so it is there at once; a newer brand's from the brand-logos bucket, initials without a file. Optional colour dot (RA-8).
import { useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { logoUrl } from '../api/shoes'
import { LOGOS } from '../pictures'
import { initials, logoFile, type ColorKey } from '../shoes/shoes'
import { font, palette, shoeColors } from '../utils/tokens'

export function ShoeLogo({ brand, color, size = 38 }: { brand: string; color?: ColorKey | null; size?: number }) {
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const failed = failedFor === brand
  const round = { width: size, height: size, borderRadius: size / 2 }
  return (
    <View>
      {failed ? (
        <View style={[s.circle, round]}><Text style={[s.initials, { fontSize: size * 0.34 }]}>{initials(brand)}</Text></View>
      ) : (
        <View style={[s.logoCircle, round]}>
          <Image source={LOGOS[logoFile(brand)] ?? { uri: logoUrl(brand) }} style={{ width: size * 0.72, height: size * 0.72 }} resizeMode="contain"
            onError={() => setFailedFor(brand)} />
        </View>
      )}
      {color && <ColorDot color={color} style={s.dot} />}
    </View>
  )
}

export function ColorDot({ color, size = 12, style }: { color: ColorKey; size?: number; style?: object }) {
  const dot = { width: size, height: size, borderRadius: size / 2 }
  if (color === 'multi') {
    return (
      <View style={[dot, s.dotBorder, { flexDirection: 'row', overflow: 'hidden' }, style]}>
        <View style={{ flex: 1, backgroundColor: shoeColors.blue }} />
        <View style={{ flex: 1, backgroundColor: palette.running }} />
      </View>
    )
  }
  return <View style={[dot, s.dotBorder, { backgroundColor: shoeColors[color] }, color === 'white' && s.whiteDot, style]} />
}

const s = StyleSheet.create({
  circle:    { backgroundColor: palette.fillSoft, alignItems: 'center', justifyContent: 'center' },
  logoCircle: { backgroundColor: palette.card, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },  // logos are dark / brand-coloured
  initials:  { ...font.bodyStrong, fontWeight: '700' },
  dot:       { position: 'absolute', right: -2, bottom: -2 },
  dotBorder: { borderWidth: 2, borderColor: palette.card },
  whiteDot:  { borderWidth: 1, borderColor: palette.inkQuaternary },   // a white ring would hide it on a white card
})
