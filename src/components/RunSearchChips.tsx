// The rows under the search field: pills (tap removes), suggestions for the typed term, active filters (tap clears). Runs tab and RA-88.
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { RunSearch } from '../runs/useRunSearch'
import { font, palette } from '../utils/tokens'
import { Icon } from './Icon'

export function RunSearchChips({ q }: { q: RunSearch }) {
  if (!q.pills.length && !q.chips.length && !q.filterChips.length) return null
  return (
    <View style={s.top}>
      {q.pills.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
          {q.pills.map((p, i) => (
            <TouchableOpacity key={`${i}-${p.label}`} style={s.pill} hitSlop={SLOP} accessibilityLabel={`Remove ${p.label}`} onPress={() => q.removePill(i)}>
              <Text style={s.pillText}>{p.label}</Text>
              <Icon name="xmark" size={10} color={palette.inkSecondary} weight="bold" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      {q.chips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
          {q.chips.map((c, i) => (
            <TouchableOpacity key={c.token.label} style={[s.pill, i === 0 && s.chipOn]} hitSlop={SLOP} onPress={() => q.pickChip(c.token)}>
              <Text style={s.pillText}>{c.token.label} · {c.count}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      {q.filterChips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {q.filterChips.map(c => (
            <TouchableOpacity key={c.group} style={s.pill} hitSlop={SLOP} accessibilityLabel={`Remove ${c.label}`} onPress={() => q.clearFilter(c.group)}>
              <Text style={s.pillText}>{c.label}</Text>
              <Icon name="xmark" size={10} color={palette.inkSecondary} weight="bold" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  )
}

// The row is 44 pt high: a horizontal ScrollView cuts off touches outside itself, so the space is inside it.
const SLOP = { top: 8, bottom: 8, left: 4, right: 4 }

const s = StyleSheet.create({
  top:      { paddingHorizontal: 16 },
  chips:    { gap: 8, paddingVertical: 8 },
  pill:     { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: palette.fill },
  pillText: { ...font.caption, fontWeight: '600', color: palette.ink },
  chipOn:   { backgroundColor: palette.runningTint },
})
