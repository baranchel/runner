// The native iOS segmented control, with keys instead of indexes. For exactly one choice out of a few; null = none yet.
import SegmentedControl from '@expo/ui/community/segmented-control'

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
