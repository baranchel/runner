// RA-52: one comment. Tap the photo or the name = who wrote it; hold = delete or report.
import { ActionSheetIOS, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { agoText, type Comment } from '../comments/comments'
import { font, palette } from '../utils/tokens'
import { Face } from './Person'
import { Bone } from './Skeleton'

type Action = { name: string; label: string; run: () => void }

export function CommentRow({ c, own, onPerson, onDelete, onReport }: { c: Comment; own: boolean; onPerson: () => void; onDelete: () => void; onReport: () => void }) {
  const actions: Action[] = [
    ...(c.mine || own ? [{ name: 'delete', label: 'Delete comment', run: onDelete }] : []),
    ...(c.mine ? [] : [{ name: 'report', label: 'Report comment', run: onReport }]),
  ]
  const menu = () => ActionSheetIOS.showActionSheetWithOptions(
    { options: [...actions.map(a => a.label), 'Cancel'], cancelButtonIndex: actions.length, destructiveButtonIndex: actions.map((_, i) => i) },
    i => actions[i]?.run(),
  )
  const name = c.mine ? 'You' : c.person.name, ago = agoText(c.createdAt, new Date())
  return (
    // accessible={false}: VoiceOver gets the name and the text on their own, the text with the actions
    <Pressable style={s.row} onLongPress={menu} accessible={false}>
      <TouchableOpacity activeOpacity={0.6} disabled={c.mine} onPress={onPerson} onLongPress={menu} hitSlop={6} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Face name={c.person.name} photo={c.person.photo} />
      </TouchableOpacity>
      <View style={s.text}>
        <TouchableOpacity style={s.who} activeOpacity={0.6} disabled={c.mine} onPress={onPerson} onLongPress={menu} hitSlop={8}
          accessibilityRole={c.mine ? undefined : 'button'} accessibilityLabel={`${name}, ${ago}`} accessibilityHint={c.mine ? undefined : 'Opens their profile'}>
          <Text style={[font.support, s.name]}>{name}</Text>
          <Text style={font.caption}>{ago}</Text>
        </TouchableOpacity>
        <Text style={font.body} accessible accessibilityActions={actions.map(({ name, label }) => ({ name, label }))}
          onAccessibilityAction={e => actions.find(a => a.name === e.nativeEvent.actionName)?.run()}>{c.text}</Text>
      </View>
    </Pressable>
  )
}

/** The rows while they load (RA-87). */
export const CommentBones = () => <>{[0, 1, 2].map(i => (
  <View key={i} style={s.row}>
    <Bone w={40} h={40} r={20} />
    <View style={s.text}><Bone text={font.support} w="35%" /><Bone text={font.body} w="75%" /></View>
  </View>
))}</>

const s = StyleSheet.create({
  row:  { flexDirection: 'row', gap: 12, paddingVertical: 10 },
  text: { flex: 1, gap: 2 },
  who:  { flexDirection: 'row', alignItems: 'baseline', gap: 6, alignSelf: 'flex-start' },
  name: { fontWeight: '600', color: palette.ink },
})
