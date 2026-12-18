// RA-17: one sheet for all All runs filters. Edits apply live (the list behind updates); Done closes. Nothing stored.
import { useEffect, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { fmtTime, NO_FILTERS, parseTime, UNCLASSIFIED, type Range, type RunFilters } from '../runs/filters'
import { key, label } from '../subtypes/subtypes'
import type { RunType, SubType } from '../types'
import { colors, fonts } from '../utils/tokens'
import { distIn, parseDist, type DistUnit } from '../utils/units'
import { useUnits } from '../store/useProfileStore'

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
      <View style={s.screen}>
        <View style={s.header}>
          <TouchableOpacity onPress={reset} hitSlop={8}><Text style={s.link}>Reset</Text></TouchableOpacity>
          <Text style={s.title}>Filters</Text>
          <TouchableOpacity onPress={onClose} hitSlop={8}><Text style={[s.link, s.done]}>Done</Text></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive">
          <Text style={s.section}>RUN TYPE</Text>
          {typeRows.map(t => (
            <Check key={t.id} label={t.name} on={filters.types.includes(t.id)} onPress={() => setTypes(toggle(filters.types, t.id))} />
          ))}

          {subs.length > 0 && (
            <>
              <Text style={s.section}>SUB-TYPE</Text>
              {subs.map(sub => {
                const k = key(sub)!
                return <Check key={k} label={label(sub, units.dist) ?? ''} on={filters.subKeys.includes(k)} onPress={() => onChange({ ...filters, subKeys: toggle(filters.subKeys, k) })} />
              })}
            </>
          )}

          <Text style={s.section}>DISTANCE ({units.dist.toUpperCase()})</Text>
          <View style={s.rangeRow}>
            <Box value={text.km0} onChange={v => editRange('km0', v)} placeholder="min" bad={bad(text.km0, parseKm)} keyboard="decimal-pad" />
            <Text style={s.to}>to</Text>
            <Box value={text.km1} onChange={v => editRange('km1', v)} placeholder="max" bad={bad(text.km1, parseKm)} keyboard="decimal-pad" />
          </View>

          <Text style={s.section}>TIME</Text>
          <View style={s.rangeRow}>
            <Box value={text.sec0} onChange={v => editRange('sec0', v)} placeholder="45:00" bad={bad(text.sec0, parseTime)} keyboard="numbers-and-punctuation" />
            <Text style={s.to}>to</Text>
            <Box value={text.sec1} onChange={v => editRange('sec1', v)} placeholder="1:05:00" bad={bad(text.sec1, parseTime)} keyboard="numbers-and-punctuation" />
          </View>
          {(bad(text.sec0, parseTime) || bad(text.sec1, parseTime)) && <Text style={s.hint}>Time as 45, 45:00 or 1:05:00</Text>}
          {(bad(text.km0, parseKm) || bad(text.km1, parseKm)) && <Text style={s.hint}>Distance as a number, e.g. 8 or 8.5</Text>}
        </ScrollView>
      </View>
    </Modal>
  )
}

function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={s.check} onPress={onPress} activeOpacity={0.7}>
      <View style={[s.box, on && s.boxOn]}>{on && <Text style={s.tick}>✓</Text>}</View>
      <Text style={s.checkText} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  )
}

function Box({ value, onChange, placeholder, bad, keyboard }: {
  value: string; onChange: (v: string) => void; placeholder: string; bad: boolean; keyboard: 'decimal-pad' | 'numbers-and-punctuation'
}) {
  return (
    <TextInput style={[s.input, bad && s.inputBad]} value={value} onChangeText={onChange} placeholder={placeholder}
      placeholderTextColor={colors.textGhost} keyboardType={keyboard} autoCorrect={false} />
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  header:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16 },
  title:    { fontFamily: fonts.body, fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  link:     { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary },
  done:     { color: colors.lime, fontWeight: '600' },
  body:     { paddingHorizontal: 20, paddingBottom: 40 },
  section:  { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', letterSpacing: 0.6, color: colors.textDim, marginTop: 22, marginBottom: 8 },
  check:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  box:      { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn:    { backgroundColor: colors.accent, borderColor: colors.accent },
  tick:     { fontSize: 13, fontWeight: '700', color: colors.onAccent },
  checkText:{ flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.textPrimary },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  to:       { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  input:    { flex: 1, height: 44, borderRadius: 12, backgroundColor: colors.bgSurface, paddingHorizontal: 14,
              fontFamily: fonts.mono, fontSize: 15, color: colors.textPrimary, borderWidth: 1, borderColor: 'transparent' },
  inputBad: { borderColor: colors.danger },
  hint:     { fontFamily: fonts.body, fontSize: 12, color: colors.danger, marginTop: 8 },
})
