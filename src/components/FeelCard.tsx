// RA-79 / RA-80: how a run felt, on the run screen. Own run: tap → the sheet. A trainee's: read-only, and no card when empty.
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { EFFORT, effortText } from '../run/feel'
import type { Run } from '../types'
import { effortColors, effortInk, font, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { Chevron } from './ui'

/** Number on its colour, name, description. */
export function EffortLine({ rpe }: { rpe: number }) {
  return (
    <View style={s.line} accessible accessibilityLabel={`Effort ${effortText(rpe)}`}>
      <View style={[s.chip, { backgroundColor: effortColors[rpe - 1] }]}><Text maxFontSizeMultiplier={1.3} style={[font.stat, { color: effortInk(rpe) }]}>{rpe}</Text></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={font.bodyStrong}>{EFFORT[rpe - 1][0]}</Text>
        <Text style={font.caption}>{EFFORT[rpe - 1][1]}</Text>
      </View>
    </View>
  )
}

/** onEdit missing = read-only. */
export function FeelCard({ run, onEdit }: { run: Run; onEdit?: () => void }) {
  if (run.rpe == null && !run.notes) {
    return onEdit ? (
      <TouchableOpacity style={[s.card, s.empty]} activeOpacity={0.7} onPress={onEdit} accessibilityRole="button">
        <Icon name="plus" size={20} color={palette.runningStrong} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={font.bodyStrong}>How did it feel?</Text>
          <Text style={font.caption}>Add effort and notes</Text>
        </View>
        <Chevron />
      </TouchableOpacity>
    ) : null
  }
  const body = (
    <>
      <View style={s.head}>
        <Text style={font.section}>How it felt</Text>
        {onEdit && <Text style={font.link}>Edit</Text>}
      </View>
      {run.rpe != null && <EffortLine rpe={run.rpe} />}
      {run.rpe != null && run.notes ? <View style={shape.divider} /> : null}
      {run.notes ? <Text style={font.body}>{run.notes}</Text> : null}
    </>
  )
  if (!onEdit) return <View style={s.card}>{body}</View>
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.7} onPress={onEdit} accessibilityRole="button" accessibilityHint="Edits effort and notes"
      accessibilityLabel={['How it felt', run.rpe != null && `Effort ${effortText(run.rpe)}`, run.notes].filter(Boolean).join('. ')}>
      {body}
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  card:  { ...shape.card, gap: 12 },
  empty: { flexDirection: 'row', alignItems: 'center' },
  head:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  line:  { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chip:  { minWidth: 44, height: 44, borderRadius: 22, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
})
