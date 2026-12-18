import { useEffect, useState } from 'react'
import {
  Alert, Image, Keyboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native'
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import DateTimePicker from '@react-native-community/datetimepicker'
import { signInInfo } from '../src/api/auth'
import { claimUsername } from '../src/api/friends'
import { cleanUsername, validUsername } from '../src/friends/friends'
import { readBodyData } from '../src/healthkit/bodyData'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore, useUnits } from '../src/store/useProfileStore'
import { useRunStore } from '../src/store/useRunStore'
import { autoHrMax, estimateHrMax, isoDate, parseNum, type Sex } from '../src/utils/profile'
import { buttons, colors, fonts, palette } from '../src/utils/tokens'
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
  const [sexOpen, setSexOpen] = useState(false)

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
          <Text style={s.body}>We filled in what Apple Health knows. Check it and fill in the rest.</Text>
        )}

        {info && (
          <View style={s.card}>
            <Text style={s.cardLabel}>Signed in with {info.method}</Text>
            <Text style={s.cardValue}>{info.email}</Text>
          </View>
        )}

        <View style={s.nameRow}>
          <View style={[s.field, s.flex]}>
            <Label text="First name" required />
            <TextInput style={s.input} value={first} onChangeText={setFirst} autoCapitalize="words"
              textContentType="givenName" placeholder="John" placeholderTextColor={colors.textGhost} />
          </View>
          <View style={[s.field, s.flex]}>
            <Label text="Last name" required />
            <TextInput style={s.input} value={last} onChangeText={setLast} autoCapitalize="words"
              textContentType="familyName" placeholder="Doe" placeholderTextColor={colors.textGhost} />
          </View>
        </View>

        <View style={s.field}>
          <Label text="Username" required />
          <TextInput style={s.input} value={username} onChangeText={t => { setUsername(cleanUsername(t)); setNameError(null) }}
            autoCapitalize="none" autoCorrect={false} textContentType="username" placeholder="john_doe" placeholderTextColor={colors.textGhost} />
          {nameError ? <Text style={s.error}>{nameError}</Text>
            : <Text style={s.note}>3–20 letters, numbers or _. Friends find you with it.</Text>}
        </View>

        <View style={s.field}>
          <Label text="Date of birth" required />
          <TouchableOpacity style={s.select} onPress={() => setDobOpen(v => !v)} activeOpacity={0.8}>
            <Text style={dob ? s.selectText : s.placeholder}>
              {dob ? toDate(dob).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Select date'}
            </Text>
            <Image source={require('../assets/calendar.png')} style={s.icon} resizeMode="contain" />
          </TouchableOpacity>
          {dobOpen && (  // opens at 1990 for scrolling; dob stays empty until the user picks
            <DateTimePicker mode="date" display="spinner" themeVariant="light" accentColor={palette.running} maximumDate={new Date()}
              value={dob ? toDate(dob) : new Date(1990, 0, 1)} onChange={(_, d) => { if (d) setDob(isoDate(d)) }} />
          )}
        </View>

        <View style={s.field}>
          <Label text="Sex" />
          <TouchableOpacity style={s.select} onPress={() => setSexOpen(v => !v)} activeOpacity={0.8}>
            <Text style={sex ? s.selectText : s.placeholder}>
              {SEX_OPTIONS.find(o => o.value === sex)?.label ?? 'Select'}
            </Text>
            <Image source={require('../assets/down-arrow.png')} style={s.icon} resizeMode="contain" />
          </TouchableOpacity>
          {sexOpen && (
            <View style={s.options}>
              {SEX_OPTIONS.map(o => (
                <TouchableOpacity key={o.value} style={s.option} activeOpacity={0.7}
                  onPress={() => { setSex(o.value); setSexOpen(false) }}>
                  <Text style={[s.selectText, o.value === sex && { color: colors.accent }]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <NumField label="Height" unit={ftin ? 'ft' : 'cm'} value={height} onChange={setHeight}
          second={ftin ? { value: heightIn, onChange: setHeightIn, unit: 'in' } : undefined} />
        <NumField label="Weight" unit={units.weight} value={weight} onChange={setWeight} decimal />
        <NumField label="Resting HR" unit="bpm" value={restHr} onChange={setRestHr} />
        <NumField label="VO2max (if known)" unit="ml/kg/min" value={vo2} onChange={setVo2} decimal />
        <NumField label="HRmax" unit="bpm" value={hrText} onChange={setHrText}
          placeholder={str(autoHr)} note={hrNote} />

        {nameError && <Text style={s.error}>{nameError}</Text>}
        {!numsValid && <Text style={s.error}>Numbers must be above 0.</Text>}

        {!editing && (
          <TouchableOpacity style={[buttons.primary, s.cta, (!canSave || saving) && { opacity: 0.5 }]}
            onPress={save} disabled={!canSave || saving} activeOpacity={0.82}>
            <Text style={[buttons.primaryText, s.ctaText]}>{saving ? 'Checking…' : 'Continue'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  )
}

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <Text style={s.label}>
      {text}
      {required && <Text style={s.star}> *</Text>}
    </Text>
  )
}

function NumField({ label, unit, value, onChange, decimal, placeholder, note, second }: {
  label: string; unit: string; value: string; onChange: (t: string) => void
  decimal?: boolean; placeholder?: string; note?: string | null
  second?: { value: string; onChange: (t: string) => void; unit: string }  // ft + in: two boxes side by side
}) {
  return (
    <View style={s.field}>
      <Label text={label} />
      <View style={second ? s.nameRow : undefined}>
        {[{ value, onChange, unit }, ...(second ? [second] : [])].map(f => (
          <View key={f.unit} style={[s.inputWrap, second && s.flex]}>
            <TextInput style={s.inputFlex} value={f.value} onChangeText={f.onChange}
              keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
              placeholder={placeholder} placeholderTextColor={colors.textGhost} />
            <Text style={s.unit}>{f.unit}</Text>
          </View>
        ))}
      </View>
      {note && <Text style={s.note}>{note}</Text>}
    </View>
  )
}

const s = StyleSheet.create({
  screen:    { flex: 1, backgroundColor: colors.bgApp },
  container: { paddingHorizontal: 24, paddingTop: 70, paddingBottom: 40, gap: 14 },
  containerEdit: { paddingTop: 14 },  // the native header takes the top
  title:     { color: colors.textPrimary, fontFamily: fonts.body, fontSize: 25, fontWeight: '600' },
  body:      { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },

  card:      { backgroundColor: colors.bgCard, borderRadius: 12, padding: 14, gap: 4 },
  cardLabel: { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 12 },
  cardValue: { color: colors.textPrimary, fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },

  nameRow:   { flexDirection: 'row', gap: 10 },
  flex:      { flex: 1 },
  field:     { gap: 4 },
  label:     { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 12, fontWeight: '500' },
  star:      { color: colors.danger },

  input:     { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderFocus, borderRadius: 10,
               paddingVertical: 11, paddingHorizontal: 14, color: colors.textPrimary, fontFamily: fonts.body, fontSize: 14 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgSurface, borderWidth: 1,
               borderColor: colors.borderFocus, borderRadius: 10 },
  inputFlex: { flex: 1, paddingVertical: 11, paddingHorizontal: 14, color: colors.textPrimary, fontFamily: fonts.body, fontSize: 14 },
  unit:      { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, paddingHorizontal: 12 },
  note:      { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11 },

  select:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bgSurface,
               borderWidth: 1, borderColor: colors.borderFocus, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 14 },
  selectText:{ color: colors.textPrimary, fontFamily: fonts.body, fontSize: 14 },
  placeholder:{ color: colors.textGhost, fontFamily: fonts.body, fontSize: 14 },
  icon:      { width: 16, height: 16, tintColor: colors.textMuted },
  options:   { backgroundColor: colors.bgCard, borderRadius: 10, borderWidth: 1, borderColor: colors.borderDefault, overflow: 'hidden' },
  option:    { paddingVertical: 12, paddingHorizontal: 14 },

  error:     { color: colors.danger, fontFamily: fonts.body, fontSize: 12 },
  cta:       { marginTop: 8, paddingVertical: 15, alignSelf: 'stretch' },
  ctaText:   { fontSize: 15 },
})
