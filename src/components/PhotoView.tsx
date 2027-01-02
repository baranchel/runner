// A photo on the full screen: a run's (RA-70) or a person's (RA-71). Pinch = zoom; a tap, or pulling it down, closes it.
import type { ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { palette } from '../utils/tokens'

const PULL = 70   // pt pulled down before letting go closes it

export function PhotoView({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const { width, height } = useWindowDimensions()
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={s.ground}>
        <ScrollView maximumZoomScale={4} minimumZoomScale={1} alwaysBounceVertical contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
          onScrollEndDrag={e => { if (e.nativeEvent.contentOffset.y < -PULL && (e.nativeEvent.zoomScale ?? 1) <= 1.01) onClose() }}>
          <Pressable style={{ width, height, justifyContent: 'center' }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close photo">
            {children}
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({ ground: { flex: 1, backgroundColor: palette.ink } })
