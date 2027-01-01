// RA-8 shoe card: logo, name, meter, km. Used by My Shoes and the shoe page.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { displayName, level, shoeKmText, type ShoeRow } from '../shoes/shoes'
import { useUnits } from '../store/useProfileStore'
import { useShoeStore } from '../store/useShoeStore'
import { font, palette, runColors, runText, shape } from '../utils/tokens'
import { ShoeLogo } from './ShoeLogo'

export function ShoeCard({ shoe, dist, defaults, onPress }: { shoe: ShoeRow; dist: number; defaults: string[]; onPress?: () => void }) {
  const units = useUnits(), all = useShoeStore(x => x.shoes)
  const warn = !shoe.retired && level(dist, shoe.limit_km) > 0
  const pct = shoe.limit_km > 0 ? Math.min(1, dist / shoe.limit_km) : 0
  const sub = [shoe.brand + ' ' + shoe.model, defaults.length ? `default: ${defaults.join(', ')}` : null].filter(Boolean).join(' · ')
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.8} onPress={onPress} disabled={!onPress}>
      <View style={s.row}>
        <ShoeLogo brand={shoe.brand} color={shoe.color} />
        <View style={{ flex: 1 }}>
          <Text style={s.name} numberOfLines={1}>{displayName(shoe, all)}</Text>
          <Text style={s.sub} numberOfLines={1}>{sub}</Text>
        </View>
        {warn && <Text style={s.tag}>{Math.floor((dist / shoe.limit_km) * 100)}%</Text>}
      </View>
      <View style={s.bar}><View style={[s.fill, { width: `${pct * 100}%` }, warn && s.fillWarn]} /></View>
      <Text style={s.km}>{shoeKmText(dist, shoe.limit_km, units.dist)}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  card:     shape.card,
  row:      { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name:     font.bodyStrong,
  sub:      { ...font.caption, marginTop: 2 },
  tag:      { ...font.caption, fontWeight: '600', color: runText.warn, backgroundColor: runColors.warn + '26',
              paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  bar:      { height: 6, borderRadius: 3, backgroundColor: palette.fillSoft, marginTop: 12, overflow: 'hidden' },
  fill:     { height: '100%', backgroundColor: palette.running },
  fillWarn: { backgroundColor: runColors.warn },
  km:       { ...font.support, marginTop: 6 },
})
