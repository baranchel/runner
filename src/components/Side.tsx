// One side of a tab's switch. Built when first shown (all tabs start with the app), then stays mounted, so it keeps its scroll position.
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'

export function Side({ on, children }: { on: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(on)
  if (on && !seen) setSeen(true)
  if (!seen) return null
  return <View style={on ? { flex: 1 } : { display: 'none' }}>{children}</View>
}
