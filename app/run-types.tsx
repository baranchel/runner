// RA-65: More → Training → Run types. Tap a type to open its colours; a tap on one saves at once.
import { useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Icon } from '../src/components/Icon'
import { Group, Row } from '../src/components/ui'
import { usedBy } from '../src/runtypes/runTypes'
import { useRunTypeStore } from '../src/store/useRunTypeStore'
import type { RunType } from '../src/types'
import { font, palette, runTypeColor, runTypeInk, shape, typePalette } from '../src/utils/tokens'

export default function RunTypes() {
  const { types, setColor } = useRunTypeStore()
  const [open, setOpen] = useState<string | null>(null)

  const choose = (t: RunType, hue: number) => {
    const other = usedBy(types, t.id, hue)
    if (hue === t.hue) return
    if (!other) return setColor(t.id, hue)
    Alert.alert('Swap colors?', `${other.name} uses this color. ${t.name} gets it, and ${other.name} gets ${t.name}'s color.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Swap', onPress: () => setColor(t.id, hue) },
    ])
  }

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <Group inset={42} note="Tap a type to change its color. It changes everywhere, also for coaches and for friends who see your run types.">
        {types.map(t => (
          <View key={t.id}>
            <Row label={t.name} expanded={open === t.id} onPress={() => setOpen(open === t.id ? null : t.id)}
              left={<View style={[s.dot, { backgroundColor: runTypeColor(t.hue) }]} />}
              right={<Icon name={open === t.id ? 'chevron.up' : 'chevron.down'} size={13} color={palette.inkQuaternary} weight="semibold" />} />
            {open === t.id && (
              <View style={s.colors}>
                {typePalette.map(({ hue, name }) => {
                  const on = hue === t.hue, other = usedBy(types, t.id, hue)
                  return (
                    <TouchableOpacity key={hue} style={s.cell} activeOpacity={0.6} onPress={() => choose(t, hue)}
                      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={other ? `${name}, used by ${other.name}` : name}>
                      <View style={[s.ring, on && s.ringOn]}>
                        <View style={[s.color, { backgroundColor: runTypeColor(hue) }]}>
                          {other && <Text style={[s.used, { color: runTypeInk(hue) }]} maxFontSizeMultiplier={1.2}>{other.name.slice(0, 2)}</Text>}
                        </View>
                      </View>
                    </TouchableOpacity>
                  )
                })}
              </View>
            )}
          </View>
        ))}
      </Group>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12 },
  dot:     { width: 14, height: 14, borderRadius: 7 },
  colors:  { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 10 },
  cell:    { width: '14.28%', minHeight: 46, alignItems: 'center', justifyContent: 'center' },   // seven in a row
  ring:    { padding: 2, borderRadius: 20, borderWidth: 2, borderColor: 'transparent' },
  ringOn:  { borderColor: palette.ink },
  color:   { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  used:    { ...font.caption, fontWeight: '600' },
})
