import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { RunsFromPicker } from '../src/components/RunsFromPicker'
import { Segmented } from '../src/components/Segmented'
import { changeRunsFrom } from '../src/healthkit/importRuns'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore, useUnits } from '../src/store/useProfileStore'
import { buttons, colors, fonts } from '../src/utils/tokens'

// RA-6: More → App → Preferences. Each tap saves at once (writeChange → syncNow via save()).
type Opt<T> = { value: T; label: string }
const keyOf = (v: string | number) => String(v)
const ROWS = [
  { key: 'unit', title: 'Distance', pick: 'dist', opts: [{ value: 'km', label: 'km' }, { value: 'mi', label: 'mi' }] },
  { key: 'temp_unit', title: 'Temperature', pick: 'temp', opts: [{ value: 'c', label: '°C' }, { value: 'f', label: '°F' }] },
  { key: 'weight_unit', title: 'Weight', pick: 'weight', opts: [{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }] },
  { key: 'height_unit', title: 'Height', pick: 'height', opts: [{ value: 'cm', label: 'cm' }, { value: 'ftin', label: 'ft / in' }] },
  { key: 'week_start', title: 'Week starts', pick: 'weekStart', opts: [{ value: 0, label: 'Sunday' }, { value: 1, label: 'Monday' }] },
] as const

export default function Preferences() {
  const userId = useAuthStore(s => s.session?.user.id)
  const save = useProfileStore(s => s.save)
  const units = useUnits()
  const profile = useProfileStore(s => s.profile)
  const savedFrom = profile?.runs_from ?? null
  const [picked, setPicked] = useState<string | null>()   // undefined = not touched; saved with Apply, not on every wheel stop
  const from = picked === undefined ? savedFrom : picked
  const [busy, setBusy] = useState(false)
  const apply = async () => {
    if (!userId || busy) return
    setBusy(true)
    await changeRunsFrom(userId, from)
    setPicked(undefined); setBusy(false)
  }
  return (
      <ScrollView style={s.safe} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
        <View style={s.group}>
          {ROWS.map(r => (
            <View key={r.key} style={s.row}>
              <Text style={s.rowText}>{r.title}</Text>
              <Segmented
                options={(r.opts as readonly Opt<string | number>[]).map(o => ({ key: keyOf(o.value), label: o.label }))}
                value={keyOf(units[r.pick])}
                onChange={k => {
                  const o = (r.opts as readonly Opt<string | number>[]).find(x => keyOf(x.value) === k)
                  if (userId && o) save(userId, { [r.key]: o.value })
                }}
                width={r.key === 'height_unit' || r.key === 'week_start' ? 170 : 130}
              />
            </View>
          ))}
        </View>
        <Text style={s.note}>Each setting follows your iPhone's region until you change it.</Text>

        <Text style={s.section}>Runs to use</Text>
        <RunsFromPicker value={from} onChange={setPicked} disabled={busy} />
        {from !== savedFrom && (
          <TouchableOpacity style={[buttons.primary, { paddingVertical: 12 }]} onPress={apply} disabled={busy} activeOpacity={0.82}>
            <Text style={buttons.primaryText}>{busy ? 'Updating your runs…' : 'Apply'}</Text>
          </TouchableOpacity>
        )}
        <Text style={s.note}>Runs before the date disappear from the whole app: lists, stats, shoes and achievements. Nothing is deleted, so an earlier date brings them back.</Text>
      </ScrollView>
  )
}

const s = StyleSheet.create({
  safe:      { flex: 1, backgroundColor: colors.bgApp },
  content:   { paddingHorizontal: 24, paddingBottom: 32, gap: 18 },
  group:     { backgroundColor: colors.bgSurface, borderRadius: 14, overflow: 'hidden' },
  row:       { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14,
               borderTopWidth: 1, borderTopColor: colors.borderSubtle, marginTop: -1 },
  rowText:   { flex: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  section:   { fontFamily: fonts.body, fontSize: 16, fontWeight: '600', color: colors.textPrimary, marginTop: 10 },
  note:      { fontFamily: fonts.body, fontSize: 12, color: colors.textGhost, marginLeft: 4 },
})
