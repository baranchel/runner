// RA-37: one badge = a white icon (light fill baked in) tinted with one colour + its number as text.
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native'
import type { Badge as BadgeDef, Family, Icon } from '../achievements/badges'
import { badgeColors, fonts } from '../utils/tokens'

// Where the number sits, in the icons' 512 px: centre y and the room it has across.
const ICONS: Record<Icon, { src: ImageSourcePropType; y: number; w: number }> = {
  medal:     { src: require('../../assets/badges/medal.png'),     y: 312, w: 262 },
  flame:     { src: require('../../assets/badges/flame.png'),     y: 362, w: 225 },
  trophy:    { src: require('../../assets/badges/trophy.png'),    y: 160, w: 270 },
  calendar:  { src: require('../../assets/badges/calendar.png'),  y: 332, w: 380 },
  road:      { src: require('../../assets/badges/road.png'),      y: 0,   w: 0 },
  stopwatch: { src: require('../../assets/badges/stopwatch.png'), y: 0,   w: 0 },
}
const FAMILY: Record<Family, string> = {
  distance: badgeColors.distance, longest: badgeColors.longest, week: badgeColors.week, month: badgeColors.month,
  total: badgeColors.total, monthKm: badgeColors.total,
}
export const familyColor = (f: Family): string => FAMILY[f]
/** Podium colour of a place (1–3). */
export const placeColor = (place: 1 | 2 | 3): string => [badgeColors.gold, badgeColors.silver, badgeColors.bronze][place - 1]

// Inter Bold: rough glyph widths in em
const em = (t: string) => [...t].reduce((n, c) => n + (c === '.' ? 0.3 : c === '1' ? 0.5 : 0.68), 0)

export function Badge({ badge, size, locked, color }: { badge: BadgeDef; size: number; locked?: boolean; color?: string }) {
  const icon = ICONS[badge.icon], k = size / 512
  const tint = locked ? badgeColors.locked : color ?? FAMILY[badge.family]
  const font = badge.mark ? Math.min(190, icon.w / em(badge.mark)) * k : 0
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${badge.name}${locked ? ', locked' : ''}`}>
      <Image source={icon.src} style={{ width: size, height: size, tintColor: tint }} />
      {!!badge.mark && (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[s.mark, { top: icon.y * k - font * 0.6, fontSize: font, lineHeight: font * 1.2, color: tint }]}
        >
          {badge.mark}
        </Text>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  mark: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: fonts.body, fontWeight: '700' },
})
