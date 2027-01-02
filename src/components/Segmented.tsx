// The native iOS segmented control, with keys instead of indexes. For exactly one choice out of a few; null = none yet.
import SegmentedControl from '@expo/ui/community/segmented-control'
import { Host, Image, Picker } from '@expo/ui/swift-ui'
import { accessibilityLabel, environment, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers'
import type { ComponentProps } from 'react'

export function Segmented<K extends string>({ options, value, onChange, width, enabled }: {
  options: readonly { key: K; label: string }[]; value: K | null; onChange: (k: K) => void; width?: number; enabled?: boolean
}) {
  return (
    <SegmentedControl
      values={options.map(o => o.label)}
      selectedIndex={options.findIndex(o => o.key === value)}
      onChange={e => { const o = options[e.nativeEvent.selectedSegmentIndex]; if (o) onChange(o.key) }}
      appearance="light"
      enabled={enabled}
      style={{ height: 32, width }}
    />
  )
}

/** The same control with symbols in place of words; `label` is what VoiceOver says. */
export function SegmentedIcons<K extends string>({ options, value, onChange, width }: {
  options: readonly { key: K; label: string; icon: ComponentProps<typeof Image>['systemName'] }[]; value: K; onChange: (k: K) => void; width: number
}) {
  return (
    <Host matchContents={{ vertical: true }} style={{ height: 32, width }} ignoreSafeArea="all">
      <Picker label="" selection={options.findIndex(o => o.key === value)} modifiers={[pickerStyle('segmented'), environment('colorScheme', 'light')]}
        onSelectionChange={i => { const o = options[Number(i)]; if (o) onChange(o.key) }}>
        {options.map((o, i) => <Image key={o.key} systemName={o.icon} modifiers={[tag(i), accessibilityLabel(o.label)]} />)}
      </Picker>
    </Host>
  )
}
