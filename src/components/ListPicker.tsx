// Full-screen list in a modal: brand and model pickers (RA-8). Last row "Other…" when onOther is given.
import { FlatList, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { buttons, font, palette, shape } from '../utils/tokens'
import { Row } from './ui'

export function ListPicker<T>({ visible, title, items, label, left, onPick, onOther, onClose }: {
  visible: boolean
  title: string
  items: T[]
  label: (item: T) => string
  left?: (item: T) => React.ReactNode
  onPick: (item: T) => void
  onOther?: () => void
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[s.screen, { paddingBottom: insets.bottom }]}>
        <View style={s.head}>
          <Text style={[font.section, s.title]}>{title}</Text>
          <TouchableOpacity style={buttons.link} onPress={onClose} hitSlop={8}><Text style={buttons.linkText}>Cancel</Text></TouchableOpacity>
        </View>
        <FlatList
          data={items}
          keyExtractor={(it, i) => `${label(it)}-${i}`}
          ItemSeparatorComponent={() => <View style={shape.divider} />}
          renderItem={({ item }) => <Row label={label(item)} left={left?.(item)} onPress={() => onPick(item)} />}
          ListFooterComponent={onOther ? (
            <>
              <View style={shape.divider} />
              <Row label="Other…" onPress={onOther} />
            </>
          ) : undefined}
        />
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.card },
  head:   { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  title:  { flex: 1 },
})
