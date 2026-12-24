// RA-42: pick or build a run's sub-type. Opens on the effective one (saved or detected).
// Reps and Single are quick forms; Builder edits blocks of steps. All three save the same SubType.
import { useState, type ReactNode } from 'react'
import { useUnits } from '../../../src/store/useProfileStore'
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon } from '../../../src/components/Icon'
import { Segmented } from '../../../src/components/Segmented'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import {
  EFFORTS, EFFORT_LABEL, NONE, PRESETS, hasTwins, inUse, key, labelRows, presetGroup, repsSub, reuse, roundKm, singleSub, subProblem, tabFor,
  type Amount, type PresetGroup, type Tab,
} from '../../../src/subtypes/subtypes'
import type { Effort, PlannedDist, SubStep, SubType } from '../../../src/types'
import { fmtMMSS, parseMMSS } from '../../../src/utils/format'
import { font, listDigits, palette, shape } from '../../../src/utils/tokens'
import { kmToMi, miToKm, type DistUnit } from '../../../src/utils/units'

const PRESET_TABS = (Object.keys(PRESETS) as PresetGroup[]).map(g => ({ key: g, label: g }))

type Unit = 'm' | 'km' | 'mi' | 'time'
type Step0 = { km?: number; sec?: number; planned?: PlannedDist }
interface AmtField { text: string; unit: Unit; orig?: { step: Step0; text: string; unit: Unit } }  // orig = the saved step + the field it opened as: unchanged → saved as it was
interface FStep { amt: AmtField; effort: Effort; pace: string }
interface FBlock { reps: string; steps: FStep[] }

// u = the user's distance unit: steps without a planned unit open in it (km mode: m under 1 km, as before)
const toField0 = (s: Step0, u: DistUnit): { text: string; unit: Unit } =>
  s.planned && (s.planned.unit === 'm' || s.planned.unit === 'km' || s.planned.unit === 'mi') ? { text: String(s.planned.value), unit: s.planned.unit }
    : s.sec != null ? { text: fmtMMSS(s.sec), unit: 'time' }
    : s.km != null && u === 'mi' ? { text: String(+kmToMi(s.km).toFixed(2)), unit: 'mi' }
    : s.km != null && s.km < 1 ? { text: String(Math.round(s.km * 1000)), unit: 'm' }
    : { text: s.km != null ? String(s.km) : '', unit: 'km' }
const toField = (s: Step0, u: DistUnit): AmtField => { const f = toField0(s, u); return { ...f, orig: { step: s, ...f } } }
// typed amount → km (what is stored) + the unit it was typed in (what the label shows)
const parseAmt = (f: AmtField): (Amount & { planned?: PlannedDist }) | null => {
  const o = f.orig
  if (o && o.text === f.text && o.unit === f.unit) {
    const { km, sec, planned } = o.step  // untouched: round-trip the saved step exactly
    return { ...(sec != null ? { sec } : { km: km! }), ...(planned ? { planned } : {}) }
  }
  if (f.unit === 'time') { const sec = parseMMSS(f.text); return sec ? { sec } : null }
  const n = Number(f.text.replace(',', '.'))
  // mi → km rounded to 2 decimals (subProblem's limit; same as a Watch mile plan, so the match key agrees)
  return n > 0 ? { km: f.unit === 'm' ? n / 1000 : f.unit === 'mi' ? Math.round(miToKm(n) * 100) / 100 : n, planned: { value: n, unit: f.unit } } : null
}
// recovery: bare seconds ("90") or m:ss; '' = none, unparsable → null
const parseRec = (t: string) => (t.trim() ? (/^\d+$/.test(t.trim()) ? Number(t) : parseMMSS(t)) : undefined)
// block paces are typed per the user's unit, stored per km; '' = none, unparsable → -1 so subProblem() shows "Pace must be min:sec"
const parsePace = (t: string, u: DistUnit) => { if (!t.trim()) return undefined; const p = parseMMSS(t); return p == null ? -1 : u === 'mi' ? Math.round(kmToMi(p)) : p }
const paceText = (p: number | undefined, u: DistUnit) => (p ? fmtMMSS(u === 'mi' ? miToKm(p) : p) : '')
const toFStep = (s: SubStep, u: DistUnit): FStep => ({ amt: toField(s, u), effort: s.effort, pace: paceText(s.paceSec, u) })
const newStep = (u: DistUnit) => toFStep({ km: u === 'mi' ? 1.61 : 1, effort: 'work' }, u)  // 1 km / 1 mi (2 decimals, like a typed mile)

function formsFrom(sub: SubType | null, runKm: number, u: DistUnit) {
  const tab = tabFor(sub)
  const b = sub?.blocks[0]
  return {
    tab,
    reps: tab === 'reps' && b
      ? { reps: String(b.reps), amt: toField(b.steps[0], u), rec: b.steps[1]?.sec ? fmtMMSS(b.steps[1].sec) : '' }
      : { reps: '6', amt: { text: '800', unit: 'm' as Unit }, rec: '1:30' },
    single: tab === 'single' && b
      ? { amt: toField(b.steps[0], u) }
      : { amt: toField({ km: roundKm(runKm) }, u) },
    builder: sub?.blocks.length
      ? sub.blocks.map(x => ({ reps: String(x.reps), steps: x.steps.map(st => toFStep(st, u)) }))
      : [{ reps: '1', steps: [newStep(u)] }],
  }
}

function fromBuilder(bs: FBlock[], u: DistUnit): SubType | null {
  const blocks: SubType['blocks'] = []
  for (const b of bs) {
    const steps: SubStep[] = []
    for (const s of b.steps) {
      const a = parseAmt(s.amt)
      if (!a) return null
      const p = s.effort === 'rest' ? undefined : parsePace(s.pace, u)
      steps.push({ ...a, effort: s.effort, ...(p !== undefined ? { paceSec: p } : {}) })
    }
    blocks.push({ reps: Number(b.reps), steps })
  }
  return { blocks }
}

export default function SubTypeSheet() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const units = useUnits()
  const u = units.dist
  const runs = useRunStore(s => s.runs)
  const setSubType = useRunStore(s => s.setSubType)
  const eff = useEffectiveSubTypes()
  const typeMap = useTypeMap()
  const [otherGroup, setOtherGroup] = useState<PresetGroup | null>(null)  // null = the run type's own group
  const run = runs.find(r => r.id === id)
  const [forms, setForms] = useState(() => formsFrom(run ? eff[run.id] ?? null : null, run?.distanceKm ?? 1, u))

  if (!run || !run.typeId) {
    return (
      <View style={[s.screen, s.center]}>
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
        </Stack.Toolbar>
        <Text style={s.dim}>Set a run type first</Text>
      </View>
    )
  }

  const { tab, reps, single, builder } = forms
  const set = (patch: Partial<typeof forms>) => setForms(f => ({ ...f, ...patch }))
  const recent = inUse(runs, eff, run.typeId).slice(0, 6)
  const group = otherGroup ?? presetGroup(typeMap[run.typeId]?.name)
  const presets = group ? (PRESETS[group] as SubType[]).filter(p => !recent.some(r => key(r) === key(p))) : []

  const result: SubType | null = (() => {
    if (tab === 'single') { const a = parseAmt(single.amt); return a ? singleSub(a) : null }
    if (tab === 'reps') { const a = parseAmt(reps.amt); return a ? repsSub(Number(reps.reps), a, parseRec(reps.rec) ?? undefined) : null }
    return fromBuilder(builder, u)
  })()
  const recBad = tab === 'reps' && parseRec(reps.rec) === null
  const problem = recBad ? 'Recovery must be seconds or min:sec' : result ? subProblem(result) : 'Fill in a distance or a time'
  const save = (sub: SubType) => { setSubType(run.id, sub); router.back() }

  const editStep = (bi: number, si: number, patch: Partial<FStep>) =>
    set({ builder: builder.map((b, i) => (i !== bi ? b : { ...b, steps: b.steps.map((st, j) => (j === si ? { ...st, ...patch } : st)) })) })

  return (
    <View style={s.screen}>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button onPress={() => save(NONE)}>None</Stack.Toolbar.Button>
        <Stack.Toolbar.Button variant="done" disabled={!!problem} onPress={() => result && save(result)}>Save</Stack.Toolbar.Button>
      </Stack.Toolbar>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {recent.length > 0 && <Chips title="Recent" subs={recent} u={u} onPick={sub => setForms(formsFrom(reuse(sub), run.distanceKm, u))} />}
        {/* opens on the run type's own presets; the switch shows the others and never changes the run's type */}
        <View style={{ gap: 8 }}>
          <Text style={s.dim}>Presets</Text>
          <Segmented options={PRESET_TABS} value={group} onChange={setOtherGroup} />
          {presets.length > 0 && <Chips subs={presets} u={u} onPick={sub => setForms(formsFrom(sub, run.distanceKm, u))} />}
          {group && presets.length === 0 && <Text style={s.dim}>You have used all of these: see Recent.</Text>}
        </View>

        <Segmented<Tab>
          options={[{ key: 'reps', label: 'Reps' }, { key: 'single', label: 'Single' }, { key: 'builder', label: 'Builder' }]}
          value={tab} onChange={t => set({ tab: t })}
        />
        {problem && <Text style={s.problem}>{problem}</Text>}  {/* why Save is off, where it can be seen */}

        {tab === 'reps' && (
          <View style={s.card}>
            <Field label="Reps"><Input value={reps.reps} onChange={v => set({ reps: { ...reps, reps: v } })} placeholder="6" /></Field>
            <Field label="Each"><AmtInput f={reps.amt} onChange={amt => set({ reps: { ...reps, amt } })} /></Field>
            <Field label="Recovery"><Input value={reps.rec} onChange={v => set({ reps: { ...reps, rec: v } })} placeholder="1:30" /></Field>
          </View>
        )}

        {tab === 'single' && (
          <View style={s.card}>
            <Field label="Distance / time"><AmtInput f={single.amt} onChange={amt => set({ single: { amt } })} /></Field>
          </View>
        )}

        {tab === 'builder' && builder.map((b, bi) => (
          <View key={bi} style={s.card}>
            <View style={s.blockHead}>
              <Text style={s.blockTitle}>Block {bi + 1}</Text>
              <Input value={b.reps} onChange={v => set({ builder: builder.map((x, i) => (i === bi ? { ...x, reps: v } : x)) })} placeholder="1" suffix="×" />
              {builder.length > 1 && (
                <TouchableOpacity hitSlop={13} onPress={() => set({ builder: builder.filter((_, i) => i !== bi) })}><Text style={s.remove}>Remove</Text></TouchableOpacity>
              )}
            </View>
            {b.steps.map((st, si) => (
              <View key={si} style={s.step}>
                <View style={s.stepRow}>
                  <AmtInput f={st.amt} onChange={amt => editStep(bi, si, { amt })} />
                  {b.steps.length > 1 && (
                    <TouchableOpacity style={{ marginLeft: 'auto' }} hitSlop={14} accessibilityLabel="Remove step" onPress={() => set({ builder: builder.map((x, i) => (i === bi ? { ...x, steps: x.steps.filter((_, j) => j !== si) } : x)) })}>
                      <Icon name="xmark" size={13} color={palette.inkSecondary} weight="semibold" />
                    </TouchableOpacity>
                  )}
                </View>
                <View style={s.stepRow}>
                  {EFFORTS.map(e => (
                    <TouchableOpacity key={e} style={[s.effort, st.effort === e && s.effortOn]} hitSlop={{ top: 6, bottom: 6 }} onPress={() => editStep(bi, si, { effort: e })}>
                      <Text style={[s.effortText, st.effort === e && s.effortTextOn]}>{EFFORT_LABEL[e]}</Text>
                    </TouchableOpacity>
                  ))}
                  {st.effort !== 'rest' && <Input value={st.pace} onChange={v => editStep(bi, si, { pace: v })} placeholder={`pace/${u}`} />}
                </View>
              </View>
            ))}
            <TouchableOpacity hitSlop={13} onPress={() => set({ builder: builder.map((x, i) => (i === bi ? { ...x, steps: [...x.steps, toFStep({ sec: 90, effort: 'rest' }, u)] } : x)) })}>
              <Text style={s.add}>+ Step</Text>
            </TouchableOpacity>
          </View>
        ))}
        {tab === 'builder' && (
          <TouchableOpacity hitSlop={13} onPress={() => set({ builder: [...builder, { reps: '1', steps: [newStep(u)] }] })}>
            <Text style={s.add}>+ Block</Text>
          </TouchableOpacity>
        )}
        {tab === 'builder' && !problem && result && hasTwins(result) && (
          <Text style={s.dim}>Equal blocks in a row count as one. Fill in a different pace for each to keep them apart.</Text>
        )}

        <Text style={s.dim}>Label</Text>
        <Text style={[s.preview, listDigits]}>{(!problem && labelRows(result, u)) || '—'}</Text>
      </ScrollView>
    </View>
  )
}

function Chips({ title, subs, u, onPick }: { title?: string; subs: SubType[]; u: DistUnit; onPick: (sub: SubType) => void }) {
  return (
    <View style={{ gap: 6 }}>
      {title && <Text style={s.dim}>{title}</Text>}
      <View style={s.chips}>
        {subs.map(sub => (
          <TouchableOpacity key={key(sub)} style={s.chip} hitSlop={{ top: 6, bottom: 6 }} onPress={() => onPick(sub)}>
            <Text style={[s.chipText, listDigits]}>{labelRows(sub, u)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  )
}

function Field({ label: l, children }: { label: string; children: ReactNode }) {
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{l}</Text>
      {children}
    </View>
  )
}

function Input({ value, onChange, placeholder, suffix }: { value: string; onChange: (v: string) => void; placeholder: string; suffix?: string }) {
  return (
    <View style={s.inputWrap}>
      <TextInput
        style={s.input} value={value} onChangeText={onChange} placeholder={placeholder}
        placeholderTextColor={palette.inkTertiary} keyboardType="numbers-and-punctuation"
      />
      {suffix && <Text style={s.dim}>{suffix}</Text>}
    </View>
  )
}

// m ↔ km ↔ mi converts the number (via km); to/from time clears it
function switchUnit(f: AmtField, u: Unit): AmtField {
  if (u === f.unit) return f
  const n = Number(f.text.replace(',', '.'))
  if (f.unit === 'time' || u === 'time' || !f.text.trim() || !(n > 0)) return { text: '', unit: u }
  const km = f.unit === 'm' ? n / 1000 : f.unit === 'mi' ? miToKm(n) : n
  return { text: String(u === 'm' ? Math.round(km * 1000) : u === 'mi' ? +kmToMi(km).toFixed(2) : +km.toFixed(3)), unit: u }
}

function AmtInput({ f, onChange }: { f: AmtField; onChange: (f: AmtField) => void }) {
  return (
    <View style={s.inputWrap}>
      <TextInput
        style={s.input} value={f.text} onChangeText={text => onChange({ ...f, text })}
        placeholder={f.unit === 'time' ? '2:00' : f.unit === 'm' ? '800' : f.unit === 'mi' ? '1' : '10'}
        placeholderTextColor={palette.inkTertiary} keyboardType="numbers-and-punctuation"
      />
      {(['m', 'km', 'mi', 'time'] as Unit[]).map(u => (
        <TouchableOpacity key={u} onPress={() => onChange(switchUnit(f, u))} hitSlop={{ top: 14, bottom: 14, left: 4, right: 4 }}>
          <Text style={[s.unit, f.unit === u && s.unitOn]}>{u === 'time' ? 'min:sec' : u}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  screen: shape.screen,
  center: { alignItems: 'center', justifyContent: 'center' },
  body:   { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
  dim:    font.caption,
  chips:  { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip:   { minHeight: 32, paddingVertical: 6, justifyContent: 'center', backgroundColor: palette.fill, borderRadius: 16, paddingHorizontal: 12 },
  chipText: { ...font.caption, color: palette.ink },
  card:   { ...shape.card, gap: 12 },
  field:  { gap: 6 },
  fieldLabel: { ...font.support, color: palette.ink },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input:  { ...font.body, ...shape.fieldInCard, minWidth: 84 },
  unit:   font.caption,
  unitOn: { color: palette.runningStrong, fontWeight: '700' },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  blockTitle: font.bodyStrong,
  step:   { gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.separatorStrong, paddingTop: 8 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  effort: { minHeight: 32, justifyContent: 'center', borderRadius: 16, paddingHorizontal: 12, backgroundColor: palette.fill },
  effortOn: { backgroundColor: palette.runningStrong },
  effortText: { ...font.caption, color: palette.ink },
  effortTextOn: { color: palette.onRunning, fontWeight: '600' },
  remove: font.support,
  add:    font.link,
  preview: font.bodyStrong,
  problem: { ...font.caption, color: palette.danger },
})
