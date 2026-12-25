// Shared list and section parts (spec §4): iOS inset groups, section titles, check circles.
import { Children, Fragment, isValidElement, type ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { font, listDigits, palette, shape } from '../utils/tokens'
import { Icon, type IconName } from './Icon'

/** Title above a card or list, with an optional link on the right. */
export function Section({ title, link, onLink }: { title: string; link?: string; onLink?: () => void }) {
  return (
    <View style={s.section}>
      <Text style={font.section} accessibilityRole="header">{title}</Text>
      {link && <TouchableOpacity onPress={onLink} hitSlop={12} accessibilityRole="button"><Text style={font.link}>{link}</Text></TouchableOpacity>}
    </View>
  )
}

/** White inset group: optional small title above, rows split by a line inset to the text, optional note below. */
export function Group({ title, note, inset = 16, children }: { title?: string; note?: string; inset?: number; children: ReactNode }) {
  const rows = Children.toArray(children)
  return (
    <View>
      {title && <Text style={s.groupTitle} accessibilityRole="header">{title}</Text>}
      <View style={s.group}>
        {rows.map((r, i) => (
          <Fragment key={isValidElement(r) ? r.key : i}>
            {i > 0 && <View style={[shape.divider, { marginLeft: inset }]} />}
            {r}
          </Fragment>
        ))}
      </View>
      {note && <Text style={s.groupNote}>{note}</Text>}
    </View>
  )
}

/** One row, 44 pt or more. tile = the white symbol on a coloured square, as in iOS Settings. */
export function Row({ label, tile, left, value, right, danger, chevron, selected, expanded, onPress }: {
  label: string; tile?: { name: IconName; color: string }; left?: ReactNode; value?: string; right?: ReactNode
  danger?: boolean; chevron?: boolean; onPress?: () => void
  selected?: boolean   // set on rows with a Check, so VoiceOver says it
  expanded?: boolean   // the same for rows that open
}) {
  const body = (
    <>
      {tile && <View style={[s.tile, { backgroundColor: tile.color }]}><Icon name={tile.name} size={17} color={palette.card} /></View>}
      {left}
      <Text style={[font.body, listDigits, s.label, danger && { color: palette.danger }]}>{label}</Text>
      {value && <Text style={[font.body, s.value]} numberOfLines={1}>{value}</Text>}
      {right}
      {chevron && <Chevron />}
    </>
  )
  return onPress
    ? <TouchableOpacity style={s.row} activeOpacity={0.6} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected, expanded }}>{body}</TouchableOpacity>
    : <View style={s.row}>{body}</View>
}

export const Chevron = () => <Icon name="chevron.right" size={13} color={palette.inkQuaternary} weight="semibold" />

/** Round check, ticked or empty: selection lists, filters, bulk mode. */
export const Check = ({ on }: { on: boolean }) => (
  <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? palette.runningStrong : palette.inkQuaternary} />
)

const s = StyleSheet.create({
  section:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12 },
  group:      { backgroundColor: palette.card, borderRadius: 14, overflow: 'hidden' },
  groupTitle: { ...font.support, marginLeft: 16, marginBottom: 6 },
  groupNote:  { ...font.caption, marginHorizontal: 16, marginTop: 6 },
  row:        { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 10, paddingHorizontal: 16 },
  tile:       { width: 29, height: 29, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  label:      { flex: 1 },
  value:      { color: palette.inkSecondary, flexShrink: 1, maxWidth: '60%' },   // a long value is cut, never the label
})
