// RA-54: with tid a coach sets it for a trainee: the trainee's runs and weeks, saved on the server.
// RA-23 New / Edit target: + on a suggestion (new only) sets it at once, its text fills the form; Save creates or changes the target.
import { useMemo, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import * as Crypto from 'expo-crypto'
import DateTimePicker from '@react-native-community/datetimepicker'
import { Icon } from '../../src/components/Icon'
import { Segmented } from '../../src/components/Segmented'
import { Group } from '../../src/components/ui'
import { BEST_KM } from '../../src/healthkit/bests'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
import { BLANK, distField, toForm, toGoal, type Form } from '../../src/targets/form'
import { suggestions } from '../../src/targets/suggest'
import { problem, standing, standings, startAfterEdit, wasReached, type Goal } from '../../src/targets/targets'
import { meaning, nameOf } from '../../src/targets/words'
import type { Run } from '../../src/types'
import { fmtDateFull } from '../../src/utils/format'
import { isoDate } from '../../src/utils/profile'
import { font, palette, shape } from '../../src/utils/tokens'

const RACES = [['5K', BEST_KM['5']], ['10K', BEST_KM['10']], ['Half', BEST_KM['21']], ['Marathon', BEST_KM['42']]] as const

function Pills<T extends string>({ items, value, onPick }: { items: readonly (readonly [label: string, value: T])[]; value: T | null; onPick: (v: T) => void }) {
  return (
    <View style={s.pills}>
      {items.map(([label, v]) => (
        <TouchableOpacity key={v} style={[s.pill, v === value && s.pillOn]} hitSlop={5} onPress={() => onPick(v)} accessibilityState={{ selected: v === value }}>
          <Text style={[s.pillText, v === value && { color: palette.onRunning }]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

// Exactly one is always chosen: the native segmented control.
function Choice<T extends string>({ items, value, onPick }: { items: readonly (readonly [label: string, value: T])[]; value: T; onPick: (v: T) => void }) {
  return <View style={{ marginBottom: 6 }}><Segmented options={items.map(([label, key]) => ({ key, label }))} value={value} onChange={onPick} /></View>
}

const NO_RUNS: Run[] = []

export default function EditTarget() {
  const router = useRouter()
  const navigation = useNavigation()
  const { id, tid, name } = useLocalSearchParams<{ id?: string; tid?: string; name?: string }>()
  const first = tid ? (name ?? '').split(' ')[0] : undefined   // a trainee's target
  const set = useCoachStore(x => (tid ? x.trainees[tid] : undefined)), theirs = set && set !== 'gone' ? set : null
  const own = useUnits(), u = own.dist, weekStart = theirs?.weekStart ?? own.weekStart
  const ownRuns = useRunStore(x => x.runs), ownList = useTargets()
  const runs = tid ? theirs?.runs ?? NO_RUNS : ownRuns
  const theirList = useMemo(() => standings((theirs?.targets ?? []).filter(t => !t.deleted && !t.ended_on), runs, weekStart, isoDate(new Date())), [theirs, runs, weekStart])
  const list = tid ? theirList : ownList
  const [newId] = useState(() => Crypto.randomUUID())   // one per form, so saving again after a timeout doesn't make a second target
  const [saving, setSaving] = useState(false)
  const existing = list.find(x => x.target.id === id)
  const { add, change } = useTargetStore.getState()
  const today = isoDate(new Date())

  const [f, setF] = useState<Form>(() => (existing ? toForm(existing.target, u) : BLANK))
  const [showDate, setShowDate] = useState(false)
  const put = (patch: Partial<Form>) => setF(old => ({ ...old, ...patch }))
  const ideas = useMemo(() => (id ? [] : suggestions(runs, list.filter(x => x.state === 'running').map(x => x.target), weekStart, today, u, first)),
    [id, runs, list, weekStart, today, u, first])

  const goal = toGoal(f, u)
  const wrong = typeof goal === 'string' ? goal : problem(goal, today)
  // what it would mean today: the same maths as the saved target
  const line = typeof goal === 'string' || wrong ? '' : meaning(standing({
    ...goal, id: '', starts_on: existing && !existing.medals.length ? startAfterEdit(existing.target, goal, today) : today, ended_on: null, position: 0, celebrated_on: null,
  }, runs, weekStart, today), u)

  const leave = () => { if (navigation.isFocused()) router.back() }   // the form may have been closed while it was saving
  const send = async (g: Goal) => {
    if (!tid || saving) return
    setSaving(true)
    const res = await useCoachStore.getState().saveTarget(tid, g, { id: newId, editing: id })
    setSaving(false)
    if (res === 'ok') return leave()
    if (res === 'full') return Alert.alert('Remove a target first', 'You can have 20 for each trainee.')
    if (res === 'gone') return Alert.alert("This isn't possible any more", `${first} removed the target or isn't your trainee any more.`, [{ text: 'OK', onPress: leave }])
    Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  const save = () => {
    if (typeof goal === 'string' || wrong) return Alert.alert(wrong ?? '')
    if (tid) return send(goal)
    if (existing) change(existing.target.id, goal)
    else add(goal)
    router.back()
  }

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Stack.Screen options={{ title: id ? 'Edit target' : first ? `Target for ${first}` : 'New target' }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button variant="done" disabled={saving} onPress={save}>Save</Stack.Toolbar.Button>
      </Stack.Toolbar>

      {existing && (tid ? wasReached(existing) : existing.medals.length > 0) && <Text style={font.caption}>{first ? `${first} reached this target before. Saving starts a new one; ${first} keeps the medals.` : 'You reached this target before. Saving starts a new one; the old one keeps its medals.'}</Text>}

      {ideas.length > 0 && (
        <Group title={first ? `Suggested for ${first}` : 'Suggested for you'}>
          {ideas.map(x => (
            <View key={nameOf(x.goal, u)} style={s.idea}>
              <TouchableOpacity style={s.ideaText} activeOpacity={0.6} onPress={() => setF(toForm(x.goal, u))} accessibilityHint="Fills the form below">
                <Text style={font.bodyStrong}>{nameOf(x.goal, u)}</Text>
                <Text style={font.caption}>{x.why}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.ideaAdd} onPress={() => { if (tid) send(x.goal); else { add(x.goal); router.back() } }} accessibilityRole="button" accessibilityLabel={`Set target: ${nameOf(x.goal, u)}`}>
                <Icon name="plus" size={17} color={palette.runningStrong} weight="semibold" />
              </TouchableOpacity>
            </View>
          ))}
        </Group>
      )}

      <Text style={s.label}>{ideas.length ? 'Or build your own' : 'Kind'}</Text>
      <Choice items={[['Distance', 'km'], ['Runs', 'runs'], ['One run', 'run']] as const} value={f.kind} onPick={kind => put({ kind })} />

      {f.kind === 'runs' ? (
        <>
          <Text style={s.label}>Number of runs</Text>
          <TextInput style={s.input} value={f.runs} onChangeText={runs => put({ runs })} keyboardType="number-pad" placeholder="4" placeholderTextColor={palette.inkTertiary} />
        </>
      ) : (
        <>
          <Text style={s.label}>{f.kind === 'run' ? 'Distance (optional with a time)' : 'Distance'}</Text>
          {f.kind === 'run' && (
            <Pills items={RACES.map(([label]) => [label, label] as const)} value={RACES.find(([, km]) => f.exact?.km === km && f.exact.text === f.dist)?.[0] ?? null}
              onPick={label => put(distField(RACES.find(r => r[0] === label)![1], u))} />
          )}
          <View style={s.inputRow}>
            <TextInput style={s.field} value={f.dist} onChangeText={dist => put({ dist })} keyboardType="decimal-pad"
              placeholder={f.kind === 'run' ? '18' : '100'} placeholderTextColor={palette.inkTertiary} />
            <Text style={s.unit}>{u}</Text>
          </View>
        </>
      )}

      {f.kind === 'run' ? (
        <>
          <Text style={s.label}>Time (optional with a distance)</Text>
          <TextInput style={s.input} value={f.time} onChangeText={time => put({ time })} keyboardType="numbers-and-punctuation"
            placeholder="25:00, or 90 for minutes" placeholderTextColor={palette.inkTertiary} />
          <Text style={s.label}>By (optional)</Text>
          <View style={s.inputRow}>
            <TouchableOpacity style={s.date} onPress={() => { if (!f.due) put({ due: today }); setShowDate(v => !v) }}>
              <Text style={[font.body, !f.due && { color: palette.inkTertiary }]}>{f.due ? fmtDateFull(f.due) : 'No date'}</Text>
            </TouchableOpacity>
            {f.due && (
              <TouchableOpacity hitSlop={16} onPress={() => { put({ due: null }); setShowDate(false) }} accessibilityLabel="Remove the date">
                <Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" />
              </TouchableOpacity>
            )}
          </View>
          {showDate && f.due && (
            <DateTimePicker mode="date" display="inline" themeVariant="light" accentColor={palette.running} minimumDate={new Date()}
              value={new Date(`${f.due < today ? today : f.due}T12:00:00`)} onChange={(_, d) => { if (d) put({ due: isoDate(d) }) }} />
          )}
        </>
      ) : (
        <>
          <Text style={s.label}>Period</Text>
          <Choice items={[['Week', 'week'], ['Month', 'month'], ['Year', 'year']] as const} value={f.period} onPick={period => put({ period })} />
          <Text style={s.label}>How often</Text>
          <Choice items={[[`Once, this ${f.period}`, 'once'], [`Repeat every ${f.period}`, 'repeat']] as const} value={f.repeats ? 'repeat' : 'once'}
            onPick={v => put({ repeats: v === 'repeat' })} />
        </>
      )}

      {!!line && <Text style={[font.support, { marginTop: 16 }]}>{line}</Text>}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content:  { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 60 },
  label:    { ...font.caption, marginTop: 16, marginBottom: 6, marginLeft: 4 },
  idea:     { flexDirection: 'row', alignItems: 'stretch' },
  ideaText: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 10, paddingLeft: 16 },
  ideaAdd:  { width: 56, alignItems: 'center', justifyContent: 'center' },
  pills:    { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  pill:     { backgroundColor: palette.fill, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn:   { backgroundColor: palette.runningStrong },
  pillText: { ...font.support, fontWeight: '600', color: palette.ink },
  input:    { ...shape.field, minHeight: 44 },
  inputRow: { ...shape.field, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 0 },
  field:    { ...font.body, flex: 1, minHeight: 42 },
  date:     { flex: 1, minHeight: 44, justifyContent: 'center' },
  unit:     { ...font.body, color: palette.inkSecondary },
})
