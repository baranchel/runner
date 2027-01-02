// The Details card of a run: groups of facts, three columns each. Own, a trainee's and a friend's run.
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { font, palette, shape } from '../utils/tokens'
import { Facts, type Fact } from './ui'

export type FactGroup = readonly [title: string, facts: readonly (Fact | false)[]]

/** false = the run doesn't have it: left out, and a group without facts too. children = a last line. Nothing at all = no card. */
export function FactGroups({ groups, children }: { groups: readonly FactGroup[]; children?: ReactNode }) {
  const some = (x: Fact | false): x is NonNullable<Fact> => !!x
  const shown = groups.map(([title, list]) => [title, list.filter(some)] as const).filter(([, list]) => list.length > 0)
  if (!shown.length && !children) return null
  return (
    <View style={s.card}>
      {shown.map(([title, list], i) => (
        <View key={title} style={[s.group, i > 0 && s.line]}>
          <Text style={font.bodyStrong} accessibilityRole="header">{title}</Text>
          {rows(list).map((r, n) => <Facts key={n} list={r} />)}
        </View>
      ))}
      {children ? <View style={shown.length > 0 && s.line}>{children}</View> : null}
    </View>
  )
}
/** Three to a row; empty columns keep the last row in line. */
const rows = (list: readonly NonNullable<Fact>[]): Fact[][] =>
  Array.from({ length: Math.ceil(list.length / 3) }, (_, i) => [...list.slice(3 * i, 3 * i + 3), null, null].slice(0, 3))

const s = StyleSheet.create({
  card:  { ...shape.card, gap: 12 },
  group: { gap: 8 },
  line:  { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.separatorStrong, paddingTop: 12 },
})
