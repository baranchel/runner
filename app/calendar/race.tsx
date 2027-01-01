// RA-67: add a race by hand, or change one of mine: a short sheet over the calendar that grows with "More details". For a race from the list only status, distance and target time are the user's.
import { useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import DateTimePicker from '@react-native-community/datetimepicker'
import { Icon } from '../../src/components/Icon'
import { DistancePick } from '../../src/components/RaceCard'
import { FieldError, wrongField } from '../../src/components/ui'
import { Segmented } from '../../src/components/Segmented'
import { parseSite, parseTarget, type Status } from '../../src/races/races'
import { useUnits } from '../../src/store/useProfileStore'
import { useMine, useRaceStore } from '../../src/store/useRaceStore'
import { fmtMMSS } from '../../src/utils/format'
import { isoDate } from '../../src/utils/profile'
import { font, palette, shape } from '../../src/utils/tokens'
import { distIn, parseDist } from '../../src/utils/units'

const STATUS = [{ key: 'interested', label: 'Interested' }, { key: 'signed', label: 'Signed up' }] as const
const two = (n: number) => String(n).padStart(2, '0')
const Label = ({ children }: { children: ReactNode }) => <Text style={s.label}>{children}</Text>

export default function EditRace() {
  const router = useRouter()
  const { id, date: day } = useLocalSearchParams<{ id?: string; date?: string }>()
  const { dist: u } = useUnits()
  const m = useMine().find(x => x.row.id === id), race = m?.race ?? null, old = m?.row
  const { addOwn, update } = useRaceStore.getState()

  const [status, setStatus] = useState<Status>(old?.status ?? 'signed')
  const [km, setKm] = useState(old?.distance_km ?? (race?.distances.length === 1 ? race.distances[0].km : null))                 // from the list: one of the race's
  const shownKm = old?.distance_km ? String(Number(distIn(old.distance_km, u).toFixed(2))) : ''
  const [typed, setTyped] = useState(shownKm)                            // by hand
  const [target, setTarget] = useState(old?.target_sec ? fmtMMSS(old.target_sec) : '')
  const [name, setName] = useState(old?.name ?? '')
  const [city, setCity] = useState(old?.city ?? '')
  const [date, setDate] = useState(old?.date ?? day ?? isoDate(new Date()))
  const [start, setStart] = useState(old?.start_time ?? null)
  const [site, setSite] = useState(old?.website ?? '')
  const [more, setMore] = useState(!!(old?.start_time || old?.target_sec || old?.city || old?.website))   // by hand: what is rarely needed

  const [wrong, setWrong] = useState<{ at: 'name' | 'distance' | 'target' | 'site'; text: string } | null>(null)
  const error = (at: NonNullable<typeof wrong>['at']) => wrong?.at === at && <FieldError text={wrong.text} />
  const bad = (at: NonNullable<typeof wrong>['at']) => wrong?.at === at && wrongField
  const scroll = useRef<ScrollViewInstance>(null), targetY = useRef(0)
  const fail = (at: NonNullable<typeof wrong>['at'], text: string) => {
    setWrong({ at, text })
    AccessibilityInfo.announceForAccessibility(text)
    if (at === 'site') setTimeout(() => scroll.current?.scrollToEnd(), 50)   // after the error has made the page longer
    else scroll.current?.scrollTo({ y: at === 'target' ? targetY.current : 0 })
  }
  /** A change in a field takes its error away. */
  const typing = <T,>(at: NonNullable<typeof wrong>['at'], set: (v: T) => void) => (v: T) => { set(v); if (wrong?.at === at) setWrong(null) }

  const save = () => {
    const distance_km = race ? km : typed.trim() === '' ? null : typed === shownKm ? old!.distance_km : parseDist(typed, u)
    if (!race && typed.trim() && distance_km == null) return fail('distance', `Type it in ${u}, like 10`)
    if (race && status === 'signed' && race.distances.length && km == null) return fail('distance', 'Choose the distance you run')
    const time = parseTarget(target, distance_km)
    if (time === null) return fail('target', 'Type it as h:mm:ss, like 3:45:00')
    const target_sec = time === '' ? null : time
    if (race) { update(old!.id, { status, distance_km, target_sec }); return router.back() }
    if (!name.trim()) return fail('name', 'Give the race a name')
    const website = parseSite(site)
    if (website === null) return fail('site', 'Type a web address, like race.com')
    const own = { name: name.trim(), date, status, distance_km, target_sec, city: city.trim() || null, start_time: start, website: website || null }
    // another day: the run of the old one is not its result any more
    if (old) update(old.id, { ...own, ...(date !== old.date ? { run_id: null, no_run: false } : {}) })
    else addOwn(own)
    router.back()
  }
  if (id && !m) return null   // removed meanwhile

  const at = new Date(`${date}T${start ?? '07:00'}:00`)
  const targetField = (
    <View onLayout={e => { targetY.current = e.nativeEvent.layout.y }}>
      <Label>Target time (optional)</Label>
      <TextInput style={[s.input, bad('target')]} value={target} onChangeText={typing('target', setTarget)} keyboardType="numbers-and-punctuation" placeholder="3:45:00" placeholderTextColor={palette.inkTertiary} />
      {error('target')}
    </View>
  )
  return (
    <ScrollView ref={scroll} style={shape.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Stack.Screen options={{ title: race ? race.name : id ? 'Edit race' : 'Add a race', sheetAllowedDetents: more ? [1] : [0.62, 1] }} />
      <Stack.Toolbar placement="left"><Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button></Stack.Toolbar>
      <Stack.Toolbar placement="right"><Stack.Toolbar.Button variant="done" onPress={save}>Save</Stack.Toolbar.Button></Stack.Toolbar>

      {!race && (
        <>
          <Label>Name</Label>
          <TextInput style={[s.input, bad('name')]} value={name} onChangeText={typing('name', setName)} maxLength={80} placeholder="Park run" placeholderTextColor={palette.inkTertiary} />
          {error('name')}
          <View style={s.pickers}>
            <Text style={[font.body, { flex: 1 }]}>Date</Text>
            <DateTimePicker mode="date" display="compact" themeVariant="light" accentColor={palette.running} value={at} onChange={(_, d) => { if (d) setDate(isoDate(d)) }} />
          </View>
        </>
      )}

      {race ? race.distances.length > 0 && (
        <>
          <Label>Distance</Label>
          <DistancePick list={race.distances} value={km} onPick={typing('distance', setKm)} />
          {error('distance')}
        </>
      ) : (
        <>
          <Label>Distance</Label>
          <View style={[s.inputRow, bad('distance')]}>
            <TextInput style={s.field} value={typed} onChangeText={typing('distance', setTyped)} keyboardType="decimal-pad" placeholder="10" placeholderTextColor={palette.inkTertiary} />
            <Text style={s.unit}>{u}</Text>
          </View>
          {error('distance')}
        </>
      )}

      <Label>Status</Label>
      <Segmented options={STATUS} value={status} onChange={race ? typing('distance', setStatus) : setStatus} />

      {race && targetField}

      {!race && (more ? (
        <>
          <View style={s.pickers}>
            <Text style={[font.body, { flex: 1 }]}>Start time</Text>
            {start ? (
              <>
                <DateTimePicker mode="time" display="compact" themeVariant="light" accentColor={palette.running} value={at} onChange={(_, d) => { if (d) setStart(`${two(d.getHours())}:${two(d.getMinutes())}`) }} />
                <TouchableOpacity hitSlop={14} onPress={() => setStart(null)} accessibilityRole="button" accessibilityLabel="Remove the start time"><Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" /></TouchableOpacity>
              </>
            ) : <TouchableOpacity hitSlop={12} onPress={() => setStart('07:00')} accessibilityRole="button"><Text style={font.link}>Add</Text></TouchableOpacity>}
          </View>
          {targetField}
          <Label>City (optional)</Label>
          <TextInput style={s.input} value={city} onChangeText={setCity} maxLength={80} placeholder="Tel Aviv" placeholderTextColor={palette.inkTertiary} />
          <Label>Website (optional)</Label>
          <TextInput style={[s.input, bad('site')]} value={site} onChangeText={typing('site', setSite)} maxLength={300} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="race.com" placeholderTextColor={palette.inkTertiary} />
          {error('site')}
        </>
      ) : (
        <TouchableOpacity style={s.more} onPress={() => setMore(true)} accessibilityRole="button" accessibilityHint="Start time, target time, city and website">
          <Text style={[font.body, { flex: 1 }]}>More details</Text>
          <Icon name="chevron.down" size={13} color={palette.inkTertiary} weight="semibold" />
        </TouchableOpacity>
      ))}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content:  { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 60 },
  label:    { ...font.caption, marginTop: 16, marginBottom: 6, marginLeft: 4 },
  input:    { ...shape.field, minHeight: 44 },
  inputRow: { ...shape.field, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 0 },
  field:    { ...font.body, flex: 1, minHeight: 42 },
  unit:     { ...font.body, color: palette.inkSecondary },
  pickers:  { ...shape.field, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 6, marginTop: 10 },
  more:     { ...shape.field, flexDirection: 'row', alignItems: 'center', minHeight: 50, marginTop: 16 },
})
