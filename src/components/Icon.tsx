// SF Symbols (spec 2026-12-18 §8). Tinted like text; Android (Phase 3) will need a fallback per symbol.
import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import type { ColorValue } from 'react-native'

export type IconName = SymbolViewProps['name']

export function Icon({ name, size = 20, color, weight = 'regular' }: {
  name: IconName
  size?: number
  color: ColorValue
  weight?: SymbolViewProps['weight']
}) {
  return <SymbolView name={name} size={size} tintColor={color} weight={weight} type="monochrome" />
}
