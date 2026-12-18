// RA-23 New / Edit target: suggestions (new only) fill the form; Save creates or changes the target.
import { useMemo, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import DateTimePicker from '@react-native-community/datetimepicker'
import { BEST_KM } from '../../src/healthkit/bests'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
import { BLANK, distField, toForm, toGoal, type Form } from '../../src/targets/form'
import { suggestions } from '../../src/targets/suggest'
import { problem, standing, startAfterEdit } from '../../src/targets/targets'
import { meaning, nameOf } from '../../src/targets/words'
import { fmtDateFull } from '../../src/utils/format'
import { isoDate } from '../../src/utils/profile'
import { buttons, colors, fonts } from '../../src/utils/tokens'

const RACES = [['5K', BEST_KM['5']], ['10K', BEST_KM['10']], ['Half', BEST_KM['21']], ['Marathon', BEST_KM['42']]] as const

function Pills<T extends string>({ items, value, onPick }: { items: readonly (readonly [label: string, value: T])[]; value: T | null; onPick: (v: T) => void }) {
  return (
    <View style={s.pills}>
      {items.map(([label, v]) => (
        <TouchableOpacity key={v} style={[s.pill, v === value && s.pillOn]} onPress={() => onPick(v)} accessibilityState={{ selected: v === value }}>
          <Text style={[s.pillText, v === value && { color: colors.onAccent }]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

export default function EditTarget() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { dist: u, weekStart } = useUnits()
  const runs = useRunStore(x => x.runs)
  const list = useTargets()
  const existing = list.find(x => x.target.id === id)
  const { add, change } = useTargetStore.getState()
  const today = isoDate(new Date())

  const [f, setF] = useState<Form>(() => (existing ? toForm(existing.target, u) : BLANK))
  const [showDate, setShowDate] = useState(false)
  const put = (patch: Partial<Form>) => setF(old => ({ ...old, ...patch }))
  const ideas = useMemo(() => (id ? [] : suggestions(runs, list.filter(x => x.state === 'running').map(x => x.target), weekStart, today, u)),
    [id, runs, list, weekStart, today, u])

  const goal = toGoal(f, u)
  const wrong = typeof goal === 'string' ? goal : problem(goal, today)
  // what it would mean today: the same maths as the saved target
  const line = typeof goal === 'string' || wrong ? '' : meaning(standing({
    ...goal, id: '', starts_on: existing && !existing.medals.length ? startAfterEdit(existing.target, goal, today) : today, ended_on: null, position: 0, celebrated_on: null,
  }, runs, weekStart, today), u)

  const save = () => {
    if (typeof goal === 'string' || wrong) return Alert.alert(wrong ?? '')
    if (existing) change(existing.target.id, goal)
    else add(goal)
    router.back()
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={s.head}>
        <Text style={s.title}>{id ? 'Edit target' : 'New target'}</Text>
        <TouchableOpacity style={buttons.outline} onPress={() => router.back()}><Text style={buttons.outlineText}>Cancel</Text></TouchableOpacity>
        <TouchableOpacity style={buttons.primary} onPress={save}><Text style={buttons.primaryText}>Save</Text></TouchableOpacity>
      </View>

      {existing && existing.medals.length > 0 && <Text style={s.hint}>You reached this target before. Saving starts a new one; the old one keeps its medals.</Text>}

      {ideas.length > 0 && <Text style={s.label}>Suggested for you</Text>}
      {ideas.map(x => (
        <TouchableOpacity key={nameOf(x.goal, u)} style={s.idea} activeOpacity={0.8} onPress={() => setF(toForm(x.goal, u))}>
          <View style={{ flex: 1 }}>
            <Text style={s.ideaName}>{nameOf(x.goal, u)}</Text>
            <Text style={s.hint}>{x.why}</Text>
          </View>
          <Text style={s.plus}>+</Text>
        </TouchableOpacity>
      ))}

      <Text style={s.label}>{ideas.length ? 'Or build your own' : 'Kind'}</Text>
      <Pills items={[['Distance', 'km'], ['Runs', 'runs'], ['One run', 'run']] as const} value={f.kind} onPick={kind => put({ kind })} />

      {f.kind === 'runs' ? (
        <>
          <Text style={s.label}>Number of runs</Text>
          <TextInput style={s.input} value={f.runs} onChangeText={runs => put({ runs })} keyboardType="number-pad" placeholder="4" placeholderTextColor={colors.textGhost} />
        </>
      ) : (
        <>
          <Text style={s.label}>{f.kind === 'run' ? 'Distance (optional with a time)' : 'Distance'}</Text>
          {f.kind === 'run' && (
            <Pills items={RACES.map(([label]) => [label, label] as const)} value={RACES.find(([, km]) => f.exact?.km === km && f.exact.text === f.dist)?.[0] ?? null}
              onPick={label => put(distField(RACES.find(r => r[0] === label)![1], u))} />
          )}
          <View style={s.input}>
            <TextInput style={s.field} value={f.dist} onChangeText={dist => put({ dist })} keyboardType="decimal-pad"
              placeholder={f.kind === 'run' ? '18' : '100'} placeholderTextColor={colors.textGhost} />
            <Text style={s.unit}>{u}</Text>
          </View>
        </>
      )}

      {f.kind === 'run' ? (
        <>
          <Text style={s.label}>Time (optional with a distance)</Text>
          <TextInput style={s.input} value={f.time} onChangeText={time => put({ time })} keyboardType="numbers-and-punctuation"
            placeholder="25:00, or 90 for minutes" placeholderTextColor={colors.textGhost} />
          <Text style={s.label}>By (optional)</Text>
          <View style={s.input}>
            <TouchableOpacity style={{ flex: 1 }} onPress={() => { if (!f.due) put({ due: today }); setShowDate(v => !v) }}>
              <Text style={[s.value, !f.due && { color: colors.textGhost }]}>{f.due ? fmtDateFull(f.due) : 'No date'}</Text>
            </TouchableOpacity>
            {f.due && (
              <TouchableOpacity hitSlop={10} onPress={() => { put({ due: null }); setShowDate(false) }} accessibilityLabel="Remove the date">
                <Text style={s.unit}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          {showDate && f.due && (
            <DateTimePicker mode="date" display="spinner" themeVariant="dark" minimumDate={new Date()}
              value={new Date(`${f.due < today ? today : f.due}T12:00:00`)} onChange={(_, d) => { if (d) put({ due: isoDate(d) }) }} />
          )}
        </>
      ) : (
        <>
          <Text style={s.label}>Period</Text>
          <Pills items={[['Week', 'week'], ['Month', 'month'], ['Year', 'year']] as const} value={f.period} onPick={period => put({ period })} />
          <Text style={s.label}>How often</Text>
          <Pills items={[[`Once, this ${f.period}`, 'once'], [`Repeat every ${f.period}`, 'repeat']] as const} value={f.repeats ? 'repeat' : 'once'}
            onPick={v => put({ repeats: v === 'repeat' })} />
        </>
      )}

      {!!line && <Text style={[s.hint, { marginTop: 16 }]}>{line}</Text>}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 60 },
  head:     { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  title:    { flex: 1, fontFamily: fonts.body, fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  label:    { fontFamily: fonts.body, fontSize: 11, color: colors.textMuted, marginTop: 16, marginBottom: 6, marginLeft: 4 },
  hint:     { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },
  idea:     { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderDefault,
              borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 },
  ideaName: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  plus:     { fontSize: 20, color: colors.lime },
  pills:    { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  pill:     { borderWidth: 1, borderColor: colors.borderFocus, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn:   { backgroundColor: colors.accent, borderColor: colors.accent },
  pillText: { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  input:    { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.borderStrong,
              borderRadius: 12, paddingHorizontal: 12, minHeight: 44, fontFamily: fonts.mono, fontSize: 15, color: colors.textPrimary },
  field:    { flex: 1, minHeight: 42, fontFamily: fonts.mono, fontSize: 15, color: colors.textPrimary },
  value:    { fontFamily: fonts.body, fontSize: 15, color: colors.textPrimary },
  unit:     { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary },
})
