// Which runs the app uses: all of them, or only from a date (profiles.runs_from). Health screen + Preferences.
import DateTimePicker from '@react-native-community/datetimepicker'
import { StyleSheet, View } from 'react-native'
import { isoDate } from '../utils/profile'
import { palette } from '../utils/tokens'
import { Segmented } from './Segmented'

export function RunsFromPicker({ value, onChange, disabled }: {
  value: string | null   // 'YYYY-MM-DD'; null = all runs
  onChange: (v: string | null) => void
  disabled?: boolean
}) {
  return (
    <View style={[s.box, disabled && { opacity: 0.5 }]} pointerEvents={disabled ? 'none' : 'auto'}>
      <Segmented
        options={[{ key: 'all', label: 'All my runs' }, { key: 'from', label: 'From a date' }]}
        value={value === null ? 'all' : 'from'}
        onChange={k => onChange(k === 'all' ? null : value ?? `${new Date().getFullYear()}-01-01`)}
      />
      {value !== null && (
        <DateTimePicker mode="date" display="inline" themeVariant="light" accentColor={palette.running} maximumDate={new Date()}
          value={new Date(`${value}T12:00:00`)} onChange={(_, d) => { if (d) onChange(isoDate(d)) }} />
      )}
    </View>
  )
}

const s = StyleSheet.create({
  box:    { gap: 8 },
})
