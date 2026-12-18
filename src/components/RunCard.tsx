import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useAchievements } from '../achievements/useAchievements'
import { useRunSource } from '../run/RunSource'
import { label } from '../subtypes/subtypes'
import type { Run } from '../types'
import { fmtDate, fmtDistance, fmtDuration, fmtPace } from '../utils/format'
import { font, palette, runTypeColor, shape } from '../utils/tokens'
import { Badge, placeColor } from './Badge'
import { Check } from './ui'

// Run row: name / dot · date · type · sub-type / distance · time · pace · achievement badge
// checked: undefined = normal row; true/false = selection mode (shows a check circle)
export function RunCard({ run, unit, checked, onPress, disabled, extra, isNew }: {
  run: Run
  unit: 'km' | 'mi'
  checked?: boolean
  onPress?: () => void
  disabled?: boolean
  extra?: string | null   // RA-35: matched metric the row doesn't show, e.g. "avg HR 152"
  isNew?: boolean         // RA-49: a trainee's run the coach hasn't seen (Tartan dot)
}) {
  const router = useRouter()
  const { typeMap, eff, readOnly, base } = useRunSource()  // RA-49: own run or a trainee's
  const type = run.typeId ? typeMap[run.typeId] : null
  const typeColor = type ? runTypeColor(type.hue) : palette.inkQuaternary
  const sub = label(eff[run.id] ?? null, unit)  // RA-42
  const achievements = useAchievements()
  const won = readOnly ? [] : achievements.byRun[run.id] ?? []  // RA-37: best first; the user's own badges only
  const second = `${fmtDate(run.date)} · ${type?.name ?? 'Unclassified'}${sub ? ` · ${sub}` : ''}`
  const third = `${fmtDistance(run.distanceKm, unit)}  ·  ${fmtDuration(run.timeSec)}  ·  ${fmtPace(run.timeSec / run.distanceKm, unit)}`

  return (
    <TouchableOpacity
      style={[s.card, checked && s.cardChecked, disabled && { opacity: 0.35 }]}
      activeOpacity={0.7}
      disabled={disabled}
      accessibilityLabel={[isNew && 'New', run.name, second, third, extra, won.length > 0 && `${won.length} achievement${won.length > 1 ? 's' : ''}`].filter(Boolean).join('. ')}
      accessibilityState={checked === undefined ? undefined : { selected: checked }}
      onPress={onPress ?? (() => router.push(`${base}/${run.id}`))}
    >
      <View style={s.center}>
        <Text style={font.bodyStrong} numberOfLines={1}>{isNew && <Text style={{ color: palette.running }}>● </Text>}{run.name}</Text>
        <View style={s.secondRow}>
          <View style={[s.dot, { backgroundColor: typeColor }]} />
          <Text style={[font.caption, s.second, checked && { color: palette.ink }]} numberOfLines={1}>{second}</Text>
        </View>
        <Text style={[font.support, { color: palette.ink }]}>{third}</Text>
        {extra ? <Text style={[font.caption, { color: checked ? palette.ink : palette.runningStrong }]}>{extra}</Text> : null}
      </View>
      {won.length > 0 && (
        <View style={s.achievements}>
          <Badge badge={won[0].badge} size={34} color={won[0].place ? placeColor(won[0].place) : undefined} />
          {won.length > 1 && <Text style={font.caption}>+{won.length - 1}</Text>}
        </View>
      )}
      {checked !== undefined && <Check on={checked} />}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  card:   { ...shape.card, flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 },
  cardChecked: { backgroundColor: palette.runningTint },
  center: { flex: 1, gap: 2 },
  secondRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  second: { flexShrink: 1 },
  dot:    { width: 10, height: 10, borderRadius: 5 },
  achievements: { alignItems: 'center', gap: 2 },
})
