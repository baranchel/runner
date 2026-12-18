import { useState } from 'react'
import {
  Keyboard, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore } from '../src/store/useProfileStore'
import { useRunStore } from '../src/store/useRunStore'
import { effectiveHrMax, parseNum, type ZoneMethod } from '../src/utils/profile'
import { methodStarts, validStarts, zoneRangeLabel, ZONE_NAMES, type Starts } from '../src/utils/zones'
import { Check, Group, Row } from '../src/components/ui'
import { buttons, font, palette, shape, zoneColor } from '../src/utils/tokens'

// RA-9: pick how the 5 HR zones are calculated. Onboarding (after personal info) and Settings (?mode=edit).
// Nothing is saved until the user confirms in the pop-up.
const METHODS: { key: ZoneMethod; label: string; title: string }[] = [
  { key: 'hrmax',  label: '% Max',   title: '% of max heart rate' },
  { key: 'hrr',    label: 'Reserve', title: 'Heart-rate reserve' },
  { key: 'lthr',   label: 'LTHR',    title: 'Lactate threshold' },
  { key: 'manual', label: 'Manual',  title: 'Set your own zones' },
]
const str = (n: number | null | undefined) => (n == null ? '' : String(Math.round(n)))
const numOrNull = (t: string) => parseNum(t) ?? null  // empty or invalid → missing
const badBpm = (n: number) => !(Number.isFinite(n) && n >= 40 && n <= 230)

function describe(m: ZoneMethod, hrMax: number): string {
  switch (m) {
    case 'hrmax': return `The simplest way. Zones start at 60, 70, 80 and 90% of your max heart rate (${hrMax} bpm).`
    case 'hrr':   return `Adds your resting heart rate: zones start at 60–90% of the gap between resting and max (${hrMax} bpm). Usually fits fitter runners better.`
    case 'lthr':  return 'The most accurate. Zones around your threshold heart rate, the HR you can hold for 30–60 min flat out. Your watch may show it, or run a 30-min all-out test and use your average HR over the last 20 min.'
    case 'manual': return "You decide where each zone starts. Use your coach's numbers or a lab test."
  }
}

export default function HrZones() {
  const router = useRouter()
  const editing = useLocalSearchParams<{ mode?: string }>().mode === 'edit'
  const session = useAuthStore(s => s.session)
  const profile = useProfileStore(s => s.profile)
  const runs = useRunStore(s => s.runs)
  const hrMax = effectiveHrMax(profile, runs, new Date())

  const [sel, setSel] = useState<ZoneMethod>(profile?.zone_method ?? 'hrmax')
  const [restText, setRestText] = useState(str(profile?.resting_hr))
  const [lthrText, setLthrText] = useState(str(profile?.lthr))
  const [manualText, setManualText] = useState<string[]>(() =>
    (validStarts(profile?.zone_bounds) ? profile!.zone_bounds! : methodStarts('hrmax', { hrMax, restingHr: null, lthr: null, manual: null })!)
      .map(String))
  const [confirming, setConfirming] = useState(false)

  const manual = manualText.map(t => Number(t.trim() === '' ? NaN : t))
  const inputs = { hrMax, restingHr: numOrNull(restText), lthr: numOrNull(lthrText), manual }
  const starts = Object.fromEntries(METHODS.map(m => [m.key, methodStarts(m.key, inputs)])) as Record<ZoneMethod, Starts | null>
  const current = starts[sel]

  // Shared bpm axis for all columns (% Max always exists, so this is never empty).
  const drawn = Object.values(starts).filter((s): s is Starts => s != null)
  const lo = Math.min(...drawn.map(s => s[0])) - 20
  const hi = Math.max(...drawn.map(s => s[3])) + 20

  const bump = (i: number, d: number) =>
    setManualText(t => t.map((v, j) => (j === i ? String((Number(v) || 0) + d) : v)))
  const setManual = (i: number, v: string) => setManualText(t => t.map((x, j) => (j === i ? v.replace(/[^0-9]/g, '') : x)))
  const copyFrom = (m: ZoneMethod) => { const s = starts[m]; if (s) setManualText(s.map(String)) }
  const manualBad = (i: number) => badBpm(manual[i]) || (i > 0 && !(manual[i] > manual[i - 1]))

  const title = METHODS.find(m => m.key === sel)!.title
  const cta = sel === 'manual' ? 'Use my zones' : `Use ${METHODS.find(m => m.key === sel)!.label}`

  const confirm = () => {
    if (!session || !current) return
    useProfileStore.getState().save(session.user.id, {
      zone_method: sel,
      ...(sel === 'hrr' ? { resting_hr: inputs.restingHr } : {}),
      ...(sel === 'lthr' ? { lthr: inputs.lthr } : {}),
      ...(sel === 'manual' ? { zone_bounds: current } : {}),
    })
    setConfirming(false)
    if (editing) router.back()
    else router.replace('/')  // index → dashboard
  }

  return (
    <View style={st.screen}>
      {/* Only the edit use has a header (set in _layout from ?mode=edit); onboarding stays full screen. */}
      {editing && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      <ScrollView contentContainerStyle={[st.container, editing && st.containerEdit]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {!editing && <Text style={font.number}>Your heart-rate zones</Text>}
        <Text style={font.support}>Same heart, four ways to split it into 5 zones. Tap one to compare.</Text>

        <View style={st.cols}>
          {METHODS.map(m => (
            <Column key={m.key} s={starts[m.key]} lo={lo} hi={hi} on={m.key === sel} onPress={() => setSel(m.key)} />
          ))}
        </View>
        <Group inset={50}>
          {METHODS.map(m => (
            <Row key={m.key} label={m.label} selected={m.key === sel} left={<Check on={m.key === sel} />} value={m.key === 'hrmax' ? 'Default' : undefined}
              onPress={() => setSel(m.key)} />
          ))}
        </Group>

        <View style={[shape.card, { gap: 6 }]}>
          <Text style={font.bodyStrong}>{title}</Text>
          <Text style={st.desc}>{describe(sel, hrMax)}</Text>

          {sel === 'hrr' && <BpmField label="Resting heart rate" value={restText} onChange={setRestText} />}
          {sel === 'lthr' && <BpmField label="Your LTHR" value={lthrText} onChange={setLthrText} />}

          {sel === 'manual' ? (
            <View>
              <Text style={st.hint}>Set the heart rate (bpm) where each zone starts.</Text>
              <View style={st.chips}>
                <Text style={font.support}>Start from:</Text>
                {METHODS.filter(m => m.key !== 'manual' && starts[m.key]).map(m => (
                  <TouchableOpacity key={m.key} style={[buttons.link, st.chip]} onPress={() => copyFrom(m.key)} activeOpacity={0.7}>
                    <Text style={buttons.linkText}>{m.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={st.row}>
                <View style={[st.sw, { backgroundColor: zoneColor(0) }]} />
                <Text style={st.rowText}>Z1 {ZONE_NAMES[0]}</Text>
                <Text style={st.range}>{badBpm(manual[0]) ? '—' : `below ${manual[0]}`}</Text>
              </View>
              {[0, 1, 2, 3].map(i => (
                <View key={i} style={[st.row, st.rowDivider]}>
                  <View style={[st.sw, { backgroundColor: zoneColor(i + 1) }]} />
                  <Text style={st.rowText}>Z{i + 2} starts at</Text>
                  <View style={st.stepper}>
                    <TouchableOpacity style={st.stepBtn} onPress={() => bump(i, -1)} activeOpacity={0.7}><Text style={st.stepTxt}>−</Text></TouchableOpacity>
                    <TextInput style={[st.stepInput, manualBad(i) && st.inputBad]} value={manualText[i]}
                      onChangeText={v => setManual(i, v)} keyboardType="number-pad" maxLength={3} />
                    <TouchableOpacity style={st.stepBtn} onPress={() => bump(i, 1)} activeOpacity={0.7}><Text style={st.stepTxt}>+</Text></TouchableOpacity>
                  </View>
                  <Text style={st.end}>{i < 3 ? (badBpm(manual[i + 1]) ? '' : `–${manual[i + 1] - 1}`) : 'and up'}</Text>
                </View>
              ))}
              {!current && <Text style={st.error}>Each zone must start higher than the one before it (40–230 bpm).</Text>}
            </View>
          ) : current ? (
            <RangeTable s={current} />
          ) : null}
        </View>

        <TouchableOpacity style={[buttons.primary, st.cta, !current && { opacity: 0.5 }]}
          onPress={() => { Keyboard.dismiss(); setConfirming(true) }} disabled={!current} activeOpacity={0.82}>
          <Text style={buttons.primaryText}>{cta}</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
        <View style={st.veil}>
          <View style={st.modal}>
            <Text style={font.bodyStrong}>{sel === 'manual' ? 'Use your own zones?' : `Use ${title}?`}</Text>
            <Text style={st.desc}>Your zones will be:</Text>
            {current && <RangeTable s={current} />}
            <Text style={[st.desc, { marginTop: 8 }]}>
              All your past runs will be updated to these zones. You can change this anytime in Settings.
            </Text>
            <TouchableOpacity style={[buttons.primary, st.cta]} onPress={confirm} activeOpacity={0.82}>
              <Text style={buttons.primaryText}>Yes, use these zones</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[buttons.link, st.back]} onPress={() => setConfirming(false)} activeOpacity={0.7}>
              <Text style={buttons.linkText}>Go back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  )
}

/** One method as a stack of the 5 zone colours, Z1 at the bottom, on the shared lo–hi bpm axis. */
function Column({ s, lo, hi, on, onPress }: { s: Starts | null; lo: number; hi: number; on: boolean; onPress: () => void }) {
  if (!s) {
    return (
      <TouchableOpacity style={[st.col, st.colEmpty, on ? st.colOn : st.colDim]} onPress={onPress} activeOpacity={0.8}>
        <Text style={font.section}>?</Text>
      </TouchableOpacity>
    )
  }
  const edges = [lo, ...s, hi]
  return (
    <TouchableOpacity style={[st.col, on ? st.colOn : st.colDim]} onPress={onPress} activeOpacity={0.8}>
      {[0, 1, 2, 3, 4].map(i => (
        <View key={i} style={{ flex: Math.max(0, edges[i + 1] - edges[i]), backgroundColor: zoneColor(i) }} />
      ))}
    </TouchableOpacity>
  )
}

function RangeTable({ s }: { s: Starts }) {
  return (
    <View>
      {ZONE_NAMES.map((name, i) => (
        <View key={name} style={[st.row, i > 0 && st.rowDivider]}>
          <View style={[st.sw, { backgroundColor: zoneColor(i) }]} />
          <Text style={st.rowText}>Z{i + 1} {name}</Text>
          <Text style={st.range}>{zoneRangeLabel(i, s)}</Text>
        </View>
      ))}
    </View>
  )
}

function BpmField({ label, value, onChange }: { label: string; value: string; onChange: (t: string) => void }) {
  return (
    <View style={st.field}>
      <Text style={font.support}>{label}</Text>
      <View style={st.inputWrap}>
        <TextInput style={st.inputFlex} value={value} onChangeText={onChange} keyboardType="number-pad"
          maxLength={3} placeholder="—" placeholderTextColor={palette.inkTertiary} />
        <Text style={font.support}>bpm</Text>
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  screen:    shape.screen,
  container: { ...shape.content, paddingTop: 70, paddingBottom: 40 },
  containerEdit: { paddingTop: 14 },  // the native header takes the top

  cols:      { flexDirection: 'row', gap: 8, height: 180, marginTop: 4 },
  col:       { flex: 1, flexDirection: 'column-reverse', borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  colOn:     { borderColor: palette.runningStrong },
  colDim:    { opacity: 0.55 },
  colEmpty:  { backgroundColor: palette.card, borderStyle: 'dashed', borderColor: palette.inkQuaternary, alignItems: 'center', justifyContent: 'center' },

  desc:      font.support,
  hint:      { ...font.support, backgroundColor: palette.fillSoft, borderRadius: 10, padding: 10, color: palette.runningStrong, marginVertical: 6 },
  chips:     { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 6 },
  chip:      { minHeight: 44 },

  row:       { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  rowDivider:{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separatorStrong },
  sw:        { width: 11, height: 11, borderRadius: 3 },
  rowText:   { ...font.support, color: palette.ink, flex: 1 },
  range:     font.body,
  stepper:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn:   { width: 44, height: 44, borderRadius: 10, backgroundColor: palette.fillSoft, alignItems: 'center', justifyContent: 'center' },
  stepTxt:   { ...font.section, color: palette.runningStrong },
  stepInput: { ...font.body, width: 48, height: 44, borderRadius: 10, borderWidth: 1, borderColor: palette.runningStrong,
               textAlign: 'center', padding: 0 },
  inputBad:  { borderColor: palette.danger },
  end:       { ...font.caption, width: 44, textAlign: 'right' },
  error:     { ...font.caption, color: palette.danger, marginTop: 4 },

  field:     { gap: 4, marginTop: 4 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.fillSoft, borderRadius: 10, paddingRight: 12 },
  inputFlex: { ...font.body, flex: 1, paddingVertical: 10, paddingHorizontal: 12 },

  cta:       { marginTop: 8, height: 50, alignSelf: 'stretch' },
  back:      { minHeight: 44 },

  veil:      { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  modal:     { ...shape.card, gap: 4 },
})
