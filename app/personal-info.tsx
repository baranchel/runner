import { useEffect, useState, type ReactNode } from 'react'
import {
  Alert, Keyboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native'
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import DateTimePicker from '@react-native-community/datetimepicker'
import { MenuView } from '@expo/ui/community/menu'
import { signInInfo } from '../src/api/auth'
import { claimUsername } from '../src/api/friends'
import { cleanUsername, validUsername } from '../src/friends/friends'
import { readBodyData } from '../src/healthkit/bodyData'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore, useUnits } from '../src/store/useProfileStore'
import { useRunStore } from '../src/store/useRunStore'
import { autoHrMax, estimateHrMax, isoDate, parseNum, type Sex } from '../src/utils/profile'
import { buttons, font, palette, shape } from '../src/utils/tokens'
import { Group } from '../src/components/ui'
import { Icon } from '../src/components/Icon'
import { cmToFtIn, ftInToCm, kgToLb, lbToKg } from '../src/utils/units'

// RA-11 onboarding (after Health) and RA-10 edit from Settings (?mode=edit). RA-6: height / weight are typed in the user's units, saved as cm / kg.
const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'undisclosed', label: 'Prefer not to say' },
]
const str = (n: number | null | undefined) => (n == null ? '' : String(n))
// RA-6: the boxes show the stored cm / kg in the user's unit; a box nobody touched never rewrites the stored value (180 cm → 5′11″ → 180.34 cm)
const ftText = (cm: number | null | undefined) => (cm == null ? '' : String(cmToFtIn(cm).ft))
const inText = (cm: number | null | undefined) => (cm == null ? '' : String(cmToFtIn(cm).in))
const lbText = (kg: number | null | undefined) => (kg == null ? '' : String(+kgToLb(kg).toFixed(1)))
const toDate = (iso: string) => new Date(`${iso}T00:00:00`)  // local midnight

export default function PersonalInfo() {
  const router = useRouter()
  const navigation = useNavigation()
  const editing = useLocalSearchParams<{ mode?: string }>().mode === 'edit'
  const session = useAuthStore(s => s.session)
  const runs = useRunStore(s => s.runs)
  const saved = useProfileStore.getState().profile  // initial values only
  const info = session ? signInInfo(session) : null
  const units = useUnits()
  const ftin = units.height === 'ftin', lb = units.weight === 'lb'

  const [first,  setFirst]  = useState(saved?.first_name ?? info?.firstName ?? '')
  const [last,   setLast]   = useState(saved?.last_name ?? info?.lastName ?? '')
  const [username, setUsername] = useState(saved?.username ?? '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [dob,    setDob]    = useState<string | null>(saved?.dob ?? null)
  const [sex,    setSex]    = useState<Sex | null>(saved?.sex ?? null)
  const [height, setHeight] = useState(ftin ? ftText(saved?.height_cm) : str(saved?.height_cm))  // cm, or feet
  const [heightIn, setHeightIn] = useState(ftin ? inText(saved?.height_cm) : '')
  const [weight, setWeight] = useState(lb ? lbText(saved?.weight_kg) : str(saved?.weight_kg))
  const [start] = useState({ height, heightIn, weight })  // what the boxes showed on open
  const [restHr, setRestHr] = useState(str(saved?.resting_hr))
  const [vo2,    setVo2]    = useState(str(saved?.vo2max))
  const [hrText, setHrText] = useState(saved?.hr_max_manual ? str(saved.hr_max) : '')  // '' = auto
  const [dobOpen, setDobOpen] = useState(false)

  // Fill what is still empty from Apple Health; saved values and anything already typed win.
  useEffect(() => {
    let alive = true
    readBodyData().then(h => {
      if (!alive) return
      setDob(v => v ?? h.dob)
      setSex(v => v ?? (h.sex === 'other' ? null : h.sex))
      if (ftin) { setHeight(v => v || ftText(h.heightCm)); setHeightIn(v => v || inText(h.heightCm)) }
      else setHeight(v => v || str(h.heightCm))
      setWeight(v => v || (lb ? lbText(h.weightKg) : str(h.weightKg)))
      setRestHr(v => v || str(h.restingHr))
      setVo2(v => v || str(h.vo2max))
    })
    return () => { alive = false }
  }, [])

  const fromRuns = autoHrMax(runs)
  const autoHr = fromRuns ?? estimateHrMax(dob, new Date())
  const hrNote = hrText ? null : fromRuns != null ? 'From your runs' : autoHr != null ? 'Estimated: 220 − age' : null

  // ft + in → cm: empty both = none, empty one = 0, anything else not a number ≥ 0 (or all zero) = invalid
  const heightCm = (): number | null | undefined => {
    if (!ftin) return parseNum(height)
    if (height === start.height && heightIn === start.heightIn) return saved?.height_cm ?? null
    if (height.trim() === '' && heightIn.trim() === '') return null
    const ft = height.trim() === '' ? 0 : Number(height.replace(',', '.')), inch = heightIn.trim() === '' ? 0 : Number(heightIn.replace(',', '.'))
    return Number.isFinite(ft) && Number.isFinite(inch) && ft >= 0 && inch >= 0 && ft * 12 + inch > 0 ? Math.round(ftInToCm(ft, inch)) : undefined
  }
  const weightKg = (): number | null | undefined => {
    const n = parseNum(weight)
    if (!lb || !n) return n
    return weight === start.weight ? saved?.weight_kg ?? lbToKg(n) : Math.round(lbToKg(n) * 10) / 10
  }
  const nums = {
    height_cm: heightCm(), weight_kg: weightKg(), resting_hr: parseNum(restHr),
    vo2max: parseNum(vo2), hr_max: parseNum(hrText),
  }
  const numsValid = Object.values(nums).every(v => v !== undefined)
  const canSave = !!session && first.trim() !== '' && last.trim() !== '' && validUsername(username) && dob != null && numsValid

  const save = async () => {
    if (!canSave || !session || saving) return
    // RA-48: the server has to accept the name first; a taken one in the outbox would fail with the whole form
    const renamed = username !== saved?.username
    if (renamed) {
      Keyboard.dismiss()
      setSaving(true); setNameError(null)
      const res = await claimUsername(session.user.id, username)
      setSaving(false)
      if (!navigation.isFocused()) return  // left while checking: nothing else of the form is saved
      if (res !== 'ok') {
        const msg = res === 'taken' ? 'That username is taken. Try another.'
          : "Couldn't check the username. You need internet to choose one."
        setNameError(msg)
        return Alert.alert(msg)  // the header Save is out of sight of the field's own error text
      }
    }
    useProfileStore.getState().save(session.user.id, {
      first_name: first.trim(), last_name: last.trim(), dob, sex,
      ...(renamed ? { username } : {}),  // unchanged: an old name from this phone must not undo a rename made on another
      height_cm: nums.height_cm ?? null, weight_kg: nums.weight_kg ?? null,
      resting_hr: nums.resting_hr ?? null, vo2max: nums.vo2max ?? null,
      // typed → the user's value; empty → highest HR from runs (the estimate is never saved)
      hr_max: nums.hr_max ?? fromRuns, hr_max_manual: nums.hr_max != null,
    })
    if (editing) router.back()
    else router.replace('/')  // index: complete profile → HR zones (if not chosen yet) → dashboard
  }

  return (
    <View style={s.screen}>
      {/* Only the edit use has a header (set in _layout from ?mode=edit); onboarding stays full screen. */}
      {editing && <Stack.Screen options={{ title: saving ? 'Checking…' : 'Personal info' }} />}
      {editing && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      {editing && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button variant="done" disabled={!canSave || saving} onPress={save}>Save</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      <ScrollView contentContainerStyle={[s.container, editing && s.containerEdit]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets pointerEvents={saving ? 'none' : 'auto'}>
        {!editing && <Text style={s.title}>About you</Text>}
        {!editing && (
          <Text style={font.support}>We filled in what Apple Health knows. Check it and fill in the rest.</Text>
        )}

        {info && (
          <View style={shape.card}>
            <Text style={font.caption}>Signed in with {info.method}</Text>
            <Text style={font.bodyStrong}>{info.email}</Text>
          </View>
        )}

        <Group title="Name" note={nameError ? undefined : '3–20 letters, numbers or _. Friends find you with it.'}>
          <Field label="First name" required>
            <TextInput style={s.input} value={first} onChangeText={setFirst} autoCapitalize="words"
              textContentType="givenName" placeholder="John" placeholderTextColor={palette.inkTertiary} />
          </Field>
          <Field label="Last name" required>
            <TextInput style={s.input} value={last} onChangeText={setLast} autoCapitalize="words"
              textContentType="familyName" placeholder="Doe" placeholderTextColor={palette.inkTertiary} />
          </Field>
          <Field label="Username" required>
            <TextInput style={s.input} value={username} onChangeText={t => { setUsername(cleanUsername(t)); setNameError(null) }}
              autoCapitalize="none" autoCorrect={false} textContentType="username" placeholder="john_doe" placeholderTextColor={palette.inkTertiary} />
          </Field>
        </Group>
        {nameError && <Text style={s.error}>{nameError}</Text>}

        <Group title="About you">
          <Field label="Date of birth" required>
            <TouchableOpacity style={s.select} onPress={() => setDobOpen(v => !v)} activeOpacity={0.6}>
              <Text style={[font.body, !dob && s.placeholder]}>
                {dob ? toDate(dob).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Select date'}
              </Text>
              <Icon name="calendar" size={17} color={palette.inkSecondary} />
            </TouchableOpacity>
          </Field>
          {dobOpen && (  // opens at 1990 for scrolling; dob stays empty until the user picks
            <DateTimePicker mode="date" display="spinner" themeVariant="light" accentColor={palette.running} maximumDate={new Date()}
              value={dob ? toDate(dob) : new Date(1990, 0, 1)} onChange={(_, d) => { if (d) setDob(isoDate(d)) }} />
          )}
          <Field label="Sex">
            <View style={s.select}>
              <MenuView
                actions={SEX_OPTIONS.map(o => ({ id: o.value, title: o.label, state: o.value === sex ? 'on' : 'off' }))}
                onPressAction={e => setSex(e.nativeEvent.event as Sex)}>
                <View style={s.selectTrigger}>
                  <Text style={[font.body, !sex && s.placeholder]}>{SEX_OPTIONS.find(o => o.value === sex)?.label ?? 'Select'}</Text>
                  <Icon name="chevron.up.chevron.down" size={14} color={palette.inkSecondary} />
                </View>
              </MenuView>
            </View>
          </Field>
        </Group>

        <Group title="Heart and fitness" note={hrNote ?? undefined}>
          <NumField label="Height" unit={ftin ? 'ft' : 'cm'} value={height} onChange={setHeight}
            second={ftin ? { value: heightIn, onChange: setHeightIn, unit: 'in' } : undefined} />
          <NumField label="Weight" unit={units.weight} value={weight} onChange={setWeight} decimal />
          <NumField label="Resting HR" unit="bpm" value={restHr} onChange={setRestHr} />
          <NumField label="VO2max (if known)" unit="ml/kg/min" value={vo2} onChange={setVo2} decimal />
          <NumField label="HRmax" unit="bpm" value={hrText} onChange={setHrText} placeholder={str(autoHr)} />
        </Group>

        {!numsValid && <Text style={s.error}>Numbers must be above 0.</Text>}

        {!editing && (
          <TouchableOpacity style={[buttons.primary, s.cta, (!canSave || saving) && { opacity: 0.5 }]}
            onPress={save} disabled={!canSave || saving} activeOpacity={0.82}>
            <Text style={buttons.primaryText}>{saving ? 'Checking…' : 'Continue'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  )
}

// One row: label left (red star when required), input or value right-aligned.
function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return (
    <View style={s.field}>
      <Text style={[font.body, { flexShrink: 1 }]}>
        {label}
        {required && <Text style={s.star}> *</Text>}
      </Text>
      {children}
    </View>
  )
}

function NumField({ label, unit, value, onChange, decimal, placeholder, second }: {
  label: string; unit: string; value: string; onChange: (t: string) => void
  decimal?: boolean; placeholder?: string
  second?: { value: string; onChange: (t: string) => void; unit: string }  // ft + in: two boxes in one row
}) {
  return (
    <Field label={label}>
      {[{ value, onChange, unit }, ...(second ? [second] : [])].map(f => (
        <View key={f.unit} style={[s.numBox, !second && { minWidth: 120 }]}>
          <TextInput style={s.input} value={f.value} onChangeText={f.onChange}
            keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
            placeholder={placeholder} placeholderTextColor={palette.inkTertiary} />
          <Text style={s.unit}>{f.unit}</Text>
        </View>
      ))}
    </Field>
  )
}

const s = StyleSheet.create({
  screen:    shape.screen,
  container: { ...shape.content, paddingTop: 70, paddingBottom: 40 },
  containerEdit: { paddingTop: 14 },  // the native header takes the top
  title:     font.number,

  field:     { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 16 },
  star:      { color: palette.danger },
  input:     { ...font.body, flex: 1, minHeight: 44, textAlign: 'right' },
  numBox:    { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  unit:      font.support,
  placeholder: { color: palette.inkTertiary },
  select:    { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  selectTrigger: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },

  error:     { ...font.caption, color: palette.danger, marginHorizontal: 16 },
  cta:       { marginTop: 8, height: 50, alignSelf: 'stretch' },
})
