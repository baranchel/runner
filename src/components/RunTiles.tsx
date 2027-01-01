// Type, workout and shoe under the numbers of a run (Bar, 2027-01-01). Three equal tiles while the workout is short ("5 × 800 m");
// a longer one (pyramid, sets, several blocks) gets the whole width below, a row per block with its rest on the right.
import type { ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { fitsTile, type WorkoutRow } from '../subtypes/subtypes'
import { font, listDigits, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'

const ROWS = 5   // blocks shown; the rest is one tap away

/** on… missing = read-only. workout null = this run can't have one (no type yet); [] = none set or found. */
export function RunTiles({ type, color, workout, shoe, onType, onWorkout, onShoe }: {
  type: string | null; color: string; workout: WorkoutRow[] | null; shoe: string | null
  onType?: () => void; onWorkout?: () => void; onShoe?: () => void
}) {
  const large = useWindowDimensions().fontScale > 1.3
  const some = workout != null && (workout.length > 0 || !!onWorkout)
  const wide = some && workout.length > 0 && (large || !fitsTile(workout))
  const showShoe = shoe != null || !!onShoe
  return (
    <View style={s.all}>
      <View style={[s.row, large && s.column]}>
        <Tile name="Type" value={type ?? (onType ? 'Choose' : 'Unclassified')} empty={!type && !!onType} onPress={onType} large={large}
          mark={<View style={[s.dot, { backgroundColor: color }]} />} />
        {some && !wide && (
          <Tile name="Workout" value={workout[0]?.work ?? 'Add'} below={workout[0]?.rest && `${workout[0].rest} rest`} empty={!workout.length} onPress={onWorkout} large={large}
            mark={<Icon name="chart.bar" size={16} color={palette.inkSecondary} />} />
        )}
        {showShoe && (
          <Tile name="Shoe" value={shoe ?? 'Add'} empty={!shoe} onPress={onShoe} large={large} mark={<Icon name="shoeprints.fill" size={16} color={palette.inkSecondary} />} />
        )}
      </View>
      {wide && (
        <TouchableOpacity style={s.wide} activeOpacity={0.7} disabled={!onWorkout} onPress={onWorkout} accessibilityRole={onWorkout ? 'button' : undefined} accessibilityHint={onWorkout ? 'Changes the workout' : undefined}>
          <View style={s.head}>
            <Icon name="chart.bar" size={16} color={palette.inkSecondary} />
            <Text style={font.caption}>Workout</Text>
          </View>
          {workout.slice(0, ROWS).map((r, i) => (
            <View key={i} style={[s.block, large && s.blockBig, i > 0 && s.line]}>
              <Text style={[s.value, listDigits, !large && s.work]}>{r.work}</Text>
              {r.rest && <Text style={[font.caption, listDigits, s.rest]}>{r.rest} rest</Text>}
            </View>
          ))}
          {workout.length > ROWS && <Text style={font.caption}>+ {workout.length - ROWS} more {workout.length - ROWS === 1 ? 'block' : 'blocks'}</Text>}
        </TouchableOpacity>
      )}
    </View>
  )
}

function Tile({ name, value, below, empty, mark, large, onPress }: { name: string; value: string; below?: string | null; empty: boolean; mark: ReactNode; large: boolean; onPress?: () => void }) {
  return (
    <TouchableOpacity style={[s.tile, !large && s.third]} activeOpacity={0.7} disabled={!onPress} onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={[name, value, below].filter(Boolean).join(', ')}>
      <View style={s.mark}>{mark}</View>
      <Text style={font.caption} numberOfLines={1}>{name}</Text>
      <Text style={[s.value, listDigits, empty && { color: palette.runningStrong }]} numberOfLines={value.includes(' ') ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.8}>{value}</Text>
      {below ? <Text style={[font.caption, listDigits]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{below}</Text> : null}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  all:    { gap: 8 },
  row:    { flexDirection: 'row', gap: 8 },
  column: { flexDirection: 'column' },   // large text: under each other
  tile:   { ...shape.card, padding: 12, gap: 2 },
  third:  { flex: 1 },
  mark:   { height: 20, justifyContent: 'center', alignItems: 'flex-start', marginBottom: 2 },
  dot:    { width: 16, height: 16, borderRadius: 8 },
  value:  { ...font.support, fontWeight: '600', color: palette.ink },
  wide:   { ...shape.card, padding: 12, gap: 4 },
  head:   { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  block:  { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingVertical: 6 },
  blockBig: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  line:   { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.separatorStrong },
  work:   { flex: 1 },
  rest:   { flexShrink: 0 },
})
