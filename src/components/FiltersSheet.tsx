// RA-17: one sheet for all All runs filters. Edits apply live (the list behind updates); Done closes. Nothing stored.
import { useEffect, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { fmtTime, NO_FILTERS, parseTime, UNCLASSIFIED, type Range, type RunFilters } from '../runs/filters'
import { key, labelRows } from '../subtypes/subtypes'
import type { RunType, SubType } from '../types'
import { font, palette, shape } from '../utils/tokens'
import { distIn, parseDist, type DistUnit } from '../utils/units'
import { useUnits } from '../store/useProfileStore'
import { Check, Group, Row } from './ui'

const kmText = (v: number | null, u: DistUnit) => (v == null ? '' : String(+distIn(v, u).toFixed(2)))
const secText = (v: number | null) => (v == null ? '' : fmtTime(v))
const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter(y => y !== x) : [...xs, x])

export function FiltersSheet({ visible, filters, types, subs, onChange, onClose }: {
  visible: boolean; filters: RunFilters; types: RunType[]; subs: SubType[]
  onChange: (f: RunFilters) => void; onClose: () => void
}) {
  const units = useUnits()
  const parseKm = (t: string) => parseDist(t, units.dist)
  // text boxes keep what is typed ("8," / "1:0") until it parses; reloaded from the filters on open
  const [text, setText] = useState({ km0: '', km1: '', sec0: '', sec1: '' })
  useEffect(() => {
    if (visible) setText({ km0: kmText(filters.km[0], units.dist), km1: kmText(filters.km[1], units.dist), sec0: secText(filters.sec[0]), sec1: secText(filters.sec[1]) })
  }, [visible])

  const setTypes = (ts: string[]) => onChange({ ...filters, types: ts, subKeys: ts.length ? filters.subKeys : [] })
  const editRange = (field: 'km0' | 'km1' | 'sec0' | 'sec1', v: string) => {
    const next = { ...text, [field]: v }
    setText(next)
    const km: Range = [parseKm(next.km0), parseKm(next.km1)]
    const sec: Range = [parseTime(next.sec0), parseTime(next.sec1)]
    onChange({ ...filters, km, sec })
  }
  const bad = (v: string, parse: (t: string) => number | null) => v.trim() !== '' && parse(v) === null
  const reset = () => { onChange(NO_FILTERS); setText({ km0: '', km1: '', sec0: '', sec1: '' }) }

  const typeRows = [...types.map(t => ({ id: t.id, name: t.name })), { id: UNCLASSIFIED, name: 'Unclassified' }]

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={shape.screen}>
        <View style={s.header}>
          <TouchableOpacity onPress={reset} hitSlop={12}><Text style={font.link}>Reset</Text></TouchableOpacity>
          <Text style={font.bodyStrong}>Filters</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12}><Text style={font.link}>Done</Text></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive">
          <Group title="Run type">
            {typeRows.map(t => (
              <Row key={t.id} label={t.name} selected={filters.types.includes(t.id)} left={<Check on={filters.types.includes(t.id)} />} onPress={() => setTypes(toggle(filters.types, t.id))} />
            ))}
          </Group>

          {subs.length > 0 && (
            <Group title="Sub-type">
              {subs.map(sub => {
                const k = key(sub)!
                return <Row key={k} label={labelRows(sub, units.dist) ?? ''} selected={filters.subKeys.includes(k)} left={<Check on={filters.subKeys.includes(k)} />} onPress={() => onChange({ ...filters, subKeys: toggle(filters.subKeys, k) })} />
              })}
            </Group>
          )}

          <View>
            <Group title={`Distance (${units.dist})`}>
              <View style={s.rangeRow}>
                <Box value={text.km0} onChange={v => editRange('km0', v)} placeholder="min" bad={bad(text.km0, parseKm)} keyboard="decimal-pad" />
                <Text style={font.support}>to</Text>
                <Box value={text.km1} onChange={v => editRange('km1', v)} placeholder="max" bad={bad(text.km1, parseKm)} keyboard="decimal-pad" />
              </View>
            </Group>
            {(bad(text.km0, parseKm) || bad(text.km1, parseKm)) && <Text style={s.hint}>Distance as a number, e.g. 8 or 8.5</Text>}
          </View>

          <View>
            <Group title="Time">
              <View style={s.rangeRow}>
                <Box value={text.sec0} onChange={v => editRange('sec0', v)} placeholder="45:00" bad={bad(text.sec0, parseTime)} keyboard="numbers-and-punctuation" />
                <Text style={font.support}>to</Text>
                <Box value={text.sec1} onChange={v => editRange('sec1', v)} placeholder="1:05:00" bad={bad(text.sec1, parseTime)} keyboard="numbers-and-punctuation" />
              </View>
            </Group>
            {(bad(text.sec0, parseTime) || bad(text.sec1, parseTime)) && <Text style={s.hint}>Time as 45, 45:00 or 1:05:00</Text>}
          </View>
        </ScrollView>
      </View>
    </Modal>
  )
}

function Box({ value, onChange, placeholder, bad, keyboard }: {
  value: string; onChange: (v: string) => void; placeholder: string; bad: boolean; keyboard: 'decimal-pad' | 'numbers-and-punctuation'
}) {
  return (
    <TextInput style={[s.input, bad && s.inputBad]} value={value} onChangeText={onChange} placeholder={placeholder}
      placeholderTextColor={palette.inkTertiary} keyboardType={keyboard} autoCorrect={false} />
  )
}

const s = StyleSheet.create({
  header:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 16 },
  body:     { paddingHorizontal: 16, paddingBottom: 40, gap: 20 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  input:    { ...shape.fieldInCard, flex: 1, minHeight: 44, borderWidth: 1, borderColor: 'transparent' },
  inputBad: { borderColor: palette.danger },
  hint:     { ...font.caption, color: palette.danger, marginHorizontal: 16, marginTop: 6 },
})
