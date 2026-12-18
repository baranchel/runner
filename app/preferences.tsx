import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { RunsFromPicker } from '../src/components/RunsFromPicker'
import { Segmented } from '../src/components/Segmented'
import { changeRunsFrom } from '../src/healthkit/importRuns'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore, useUnits } from '../src/store/useProfileStore'
import { Group, Row, Section } from '../src/components/ui'
import { buttons, font, shape } from '../src/utils/tokens'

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
      <Group note="Each setting follows your iPhone's region until you change it.">
        {ROWS.map(r => (
          <Row key={r.key} label={r.title} right={
            <Segmented
              options={(r.opts as readonly Opt<string | number>[]).map(o => ({ key: keyOf(o.value), label: o.label }))}
              value={keyOf(units[r.pick])}
              onChange={k => {
                const o = (r.opts as readonly Opt<string | number>[]).find(x => keyOf(x.value) === k)
                if (userId && o) save(userId, { [r.key]: o.value })
              }}
              width={r.key === 'height_unit' || r.key === 'week_start' ? 170 : 130}
            />
          } />
        ))}
      </Group>

      <Section title="Runs to use" />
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
  safe:    shape.screen,
  content: { ...shape.content, paddingTop: 12, gap: 20 },
  note:    { ...font.caption, marginHorizontal: 16 },
})
