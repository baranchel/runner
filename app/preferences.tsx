import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { RunsFromPicker } from '../src/components/RunsFromPicker'
import { changeRunsFrom } from '../src/healthkit/importRuns'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore, useUnits } from '../src/store/useProfileStore'
import { buttons, colors, fonts } from '../src/utils/tokens'

// RA-6: More → App → Preferences. Each tap saves at once (writeChange → syncNow via save()).
type Opt<T> = { value: T; label: string }
const ROWS = [
  { key: 'unit', title: 'Distance', pick: 'dist', opts: [{ value: 'km', label: 'km' }, { value: 'mi', label: 'mi' }] },
  { key: 'temp_unit', title: 'Temperature', pick: 'temp', opts: [{ value: 'c', label: '°C' }, { value: 'f', label: '°F' }] },
  { key: 'weight_unit', title: 'Weight', pick: 'weight', opts: [{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }] },
  { key: 'height_unit', title: 'Height', pick: 'height', opts: [{ value: 'cm', label: 'cm' }, { value: 'ftin', label: 'ft / in' }] },
  { key: 'week_start', title: 'Week starts', pick: 'weekStart', opts: [{ value: 0, label: 'Sunday' }, { value: 1, label: 'Monday' }] },
] as const

export default function Preferences() {
  const router = useRouter()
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
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.content}>
        <TouchableOpacity onPress={() => router.back()}><Text style={s.back}>‹ More</Text></TouchableOpacity>
        <Text style={s.title}>Preferences</Text>
        <View style={s.group}>
          {ROWS.map(r => (
            <View key={r.key} style={s.row}>
              <Text style={s.rowText}>{r.title}</Text>
              <View style={s.seg}>
                {(r.opts as readonly Opt<string | number>[]).map(o => {
                  const on = units[r.pick] === o.value
                  return (
                    <TouchableOpacity key={String(o.value)} style={[s.segBtn, on && s.segOn]}
                      onPress={() => userId && (!on || profile?.[r.key] == null) && save(userId, { [r.key]: o.value })}>
                      <Text style={[s.segText, on && s.segTextOn]}>{o.label}</Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
            </View>
          ))}
        </View>
        <Text style={s.note}>Until you pick one, each setting follows your iPhone's region.</Text>

        <Text style={s.section}>Runs to use</Text>
        <RunsFromPicker value={from} onChange={setPicked} disabled={busy} />
        {from !== savedFrom && (
          <TouchableOpacity style={[buttons.primary, { paddingVertical: 12 }]} onPress={apply} disabled={busy} activeOpacity={0.82}>
            <Text style={buttons.primaryText}>{busy ? 'Updating your runs…' : 'Apply'}</Text>
          </TouchableOpacity>
        )}
        <Text style={s.note}>Runs before the date disappear from the whole app: lists, stats, shoes and achievements. Nothing is deleted, so an earlier date brings them back.</Text>
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  safe:      { flex: 1, backgroundColor: colors.bgApp },
  content:   { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 32, gap: 18 },
  back:      { fontFamily: fonts.body, fontSize: 15, color: colors.accent },
  title:     { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },
  group:     { backgroundColor: colors.bgSurface, borderRadius: 14, overflow: 'hidden' },
  row:       { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14,
               borderTopWidth: 1, borderTopColor: colors.borderSubtle, marginTop: -1 },
  rowText:   { flex: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  seg:       { flexDirection: 'row', backgroundColor: colors.bgElevated, borderRadius: 10, padding: 2 },
  segBtn:    { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8 },
  segOn:     { backgroundColor: colors.accent },
  segText:   { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  segTextOn: { color: colors.onAccent },
  section:   { fontFamily: fonts.body, fontSize: 16, fontWeight: '600', color: colors.textPrimary, marginTop: 10 },
  note:      { fontFamily: fonts.body, fontSize: 12, color: colors.textGhost, marginLeft: 4 },
})
