// Which runs the app uses: all of them, or only from a date (profiles.runs_from). Health screen + Preferences.
import DateTimePicker from '@react-native-community/datetimepicker'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { isoDate } from '../utils/profile'
import { colors, fonts, palette } from '../utils/tokens'

export function RunsFromPicker({ value, onChange, disabled }: {
  value: string | null   // 'YYYY-MM-DD'; null = all runs
  onChange: (v: string | null) => void
  disabled?: boolean
}) {
  return (
    <View style={[s.box, disabled && { opacity: 0.5 }]} pointerEvents={disabled ? 'none' : 'auto'}>
      <View style={s.seg}>
        {([['All my runs', null], ['From a date', value ?? `${new Date().getFullYear()}-01-01`]] as const).map(([label, v]) => {
          const on = (v === null) === (value === null)
          return (
            <TouchableOpacity key={label} style={[s.btn, on && s.on]} onPress={() => onChange(v)} accessibilityState={{ selected: on }}>
              <Text style={[s.text, on && s.textOn]}>{label}</Text>
            </TouchableOpacity>
          )
        })}
      </View>
      {value !== null && (
        <DateTimePicker mode="date" display="spinner" themeVariant="dark" maximumDate={new Date()}
          value={new Date(`${value}T12:00:00`)} onChange={(_, d) => { if (d) onChange(isoDate(d)) }} />
      )}
    </View>
  )
}

const s = StyleSheet.create({
  box:    { gap: 8 },
  seg:    { flexDirection: 'row', backgroundColor: palette.fill, borderRadius: 10, padding: 2 },
  btn:    { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 8 },
  on:     { backgroundColor: colors.accent },
  text:   { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  textOn: { color: colors.onAccent },
})
