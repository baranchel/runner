import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useAchievements } from '../achievements/useAchievements'
import { useRunSource } from '../run/RunSource'
import { label } from '../subtypes/subtypes'
import type { Run } from '../types'
import { fmtDate, fmtDistance, fmtDuration, fmtPace } from '../utils/format'
import { colors, fonts, runTypeColor } from '../utils/tokens'
import { Badge, placeColor } from './Badge'

// Run row from the Strides Figma: type tile · name / date · type / distance · time · pace · achievements slot
// checked: undefined = normal row; true/false = selection mode (shows a check circle)
export function RunCard({ run, unit, checked, onPress, disabled, extra, isNew }: {
  run: Run
  unit: 'km' | 'mi'
  checked?: boolean
  onPress?: () => void
  disabled?: boolean
  extra?: string | null   // RA-35: matched metric the row doesn't show, e.g. "avg HR 152"
  isNew?: boolean         // RA-49: a trainee's run the coach hasn't seen (lime dot)
}) {
  const router = useRouter()
  const { typeMap, eff, readOnly, base } = useRunSource()  // RA-49: own run or a trainee's
  const type = run.typeId ? typeMap[run.typeId] : null
  const typeColor = type ? runTypeColor(type.hue) : colors.textGhost
  const sub = label(eff[run.id] ?? null, unit)  // RA-42
  const achievements = useAchievements()
  const won = readOnly ? [] : achievements.byRun[run.id] ?? []  // RA-37: best first; the user's own badges only

  return (
    <TouchableOpacity
      style={[s.card, checked && s.cardChecked, disabled && { opacity: 0.35 }]}
      activeOpacity={0.7}
      disabled={disabled}
      onPress={onPress ?? (() => router.push(`${base}/${run.id}`))}
    >
      <View style={[s.tile, { backgroundColor: typeColor + '40' }]}>
        <View style={[s.dot, { backgroundColor: typeColor }]} />
      </View>
      <View style={s.center}>
        <Text style={s.name} numberOfLines={1}>{isNew && <Text style={{ color: colors.lime }}>● </Text>}{run.name}</Text>
        <Text style={s.sub} numberOfLines={1}>{fmtDate(run.date)} · {type?.name ?? 'Unclassified'}{sub ? ` · ${sub}` : ''}</Text>
        <Text style={s.meta}>
          {fmtDistance(run.distanceKm, unit)}  ·  {fmtDuration(run.timeSec)}  ·  {fmtPace(run.timeSec / run.distanceKm, unit)}
        </Text>
        {extra ? <Text style={s.extra}>{extra}</Text> : null}
      </View>
      <View style={s.achievements}>
        {won.length > 0 && <Badge badge={won[0].badge} size={34} color={won[0].place ? placeColor(won[0].place) : undefined} />}
        {won.length > 1 && <Text style={s.more}>+{won.length - 1}</Text>}
      </View>
      {checked !== undefined && (
        <View style={[s.check, checked && s.checkOn]}>
          {checked && <Text style={s.checkMark}>✓</Text>}
        </View>
      )}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  card:   { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgSurface, borderRadius: 18, padding: 12, gap: 14 },
  tile:   { width: 48, height: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dot:    { width: 14, height: 14, borderRadius: 7 },
  center: { flex: 1, gap: 4 },
  name:   { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  sub:    { fontFamily: fonts.body, fontSize: 10, color: colors.textDim },
  meta:   { fontFamily: fonts.mono, fontSize: 10, fontWeight: '500', color: colors.textSecondary },
  extra:  { fontFamily: fonts.mono, fontSize: 10, fontWeight: '500', color: colors.lime },
  achievements: { width: 44, alignItems: 'center', gap: 2 },
  more:   { fontFamily: fonts.mono, fontSize: 10, fontWeight: '600', color: colors.textDim },
  cardChecked: { borderWidth: 1.5, borderColor: colors.lime },
  check:     { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderFocus, alignItems: 'center', justifyContent: 'center' },
  checkOn:   { backgroundColor: colors.lime, borderColor: colors.lime },
  checkMark: { fontFamily: fonts.body, fontSize: 13, fontWeight: '700', color: colors.onAccent },
})
