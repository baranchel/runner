// One side of a tab's switch. Stays mounted while hidden, so it keeps its scroll position.
import type { ReactNode } from 'react'
import { View } from 'react-native'

export function Side({ on, children }: { on: boolean; children: ReactNode }) {
  return <View style={on ? { flex: 1 } : { display: 'none' }}>{children}</View>
}
