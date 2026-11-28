// RA-42: pick or build a run's sub-type. Opens on the effective one (saved or detected).
// Reps and Single are quick forms; Builder edits blocks of steps. All three save the same SubType.
import { useState, type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRunStore } from '../../../src/store/useRunStore'
import { useEffectiveSubTypes } from '../../../src/subtypes/useSubTypes'
import {
  EFFORTS, EFFORT_LABEL, NONE, PRESETS, inUse, key, label, repsSub, roundKm, singleSub, subProblem, tabFor,
  type Amount, type Tab,
} from '../../../src/subtypes/subtypes'
import type { Effort, SubStep, SubType } from '../../../src/types'
import { fmtMMSS, parseMMSS } from '../../../src/utils/format'
import { buttons, colors, fonts } from '../../../src/utils/tokens'

type Unit = 'm' | 'km' | 'time'
interface AmtField { text: string; unit: Unit }
interface FStep { amt: AmtField; effort: Effort; pace: string }
interface FBlock { reps: string; steps: FStep[] }

const toField = (s: { km?: number; sec?: number }): AmtField =>
  s.sec != null ? { text: fmtMMSS(s.sec), unit: 'time' }
    : s.km != null && s.km < 1 ? { text: String(Math.round(s.km * 1000)), unit: 'm' }
    : { text: s.km != null ? String(s.km) : '', unit: 'km' }
const parseAmt = (f: AmtField): Amount | null => {
  if (f.unit === 'time') { const sec = parseMMSS(f.text); return sec ? { sec } : null }
  const n = Number(f.text.replace(',', '.'))
  return n > 0 ? { km: f.unit === 'm' ? n / 1000 : n } : null
}
// '' = no target; unparsable → -1 so subProblem() shows "Pace must be m:ss"
const parseOpt = (t: string) => (t.trim() ? parseMMSS(t) ?? -1 : undefined)
// recovery: bare seconds ("90") or m:ss; '' = none, unparsable → null
const parseRec = (t: string) => (t.trim() ? (/^d+$/.test(t.trim()) ? Number(t) : parseMMSS(t)) : undefined)
const paceText = (s?: SubStep) => (s?.paceSec ? fmtMMSS(s.paceSec) : '')
const toFStep = (s: SubStep): FStep => ({ amt: toField(s), effort: s.effort, pace: paceText(s) })

function formsFrom(sub: SubType | null, runKm: number) {
  const tab = tabFor(sub)
  const b = sub?.blocks[0]
  return {
    tab,
    reps: tab === 'reps' && b
      ? { reps: String(b.reps), amt: toField(b.steps[0]), pace: paceText(b.steps[0]), rec: b.steps[1]?.sec ? fmtMMSS(b.steps[1].sec) : '' }
      : { reps: '6', amt: { text: '800', unit: 'm' as Unit }, pace: '', rec: '1:30' },
    single: tab === 'single' && b
      ? { amt: toField(b.steps[0]), pace: paceText(b.steps[0]) }
      : { amt: toField({ km: roundKm(runKm) }), pace: '' },
    builder: sub?.blocks.length
      ? sub.blocks.map(x => ({ reps: String(x.reps), steps: x.steps.map(toFStep) }))
      : [{ reps: '1', steps: [toFStep({ km: 1, effort: 'fast' })] }],
  }
}

function fromBuilder(bs: FBlock[]): SubType | null {
  const blocks: SubType['blocks'] = []
  for (const b of bs) {
    const steps: SubStep[] = []
    for (const s of b.steps) {
      const a = parseAmt(s.amt)
      if (!a) return null
      const p = parseOpt(s.pace)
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
  const runs = useRunStore(s => s.runs)
  const setSubType = useRunStore(s => s.setSubType)
  const eff = useEffectiveSubTypes()
  const run = runs.find(r => r.id === id)
  const [forms, setForms] = useState(() => formsFrom(run ? eff[run.id] ?? null : null, run?.distanceKm ?? 1))

  if (!run || !run.typeId) {
    return (
      <View style={[s.screen, s.center]}>
        <TouchableOpacity style={{ position: 'absolute', top: 18, left: 20 }} onPress={() => router.back()} hitSlop={8}><Text style={s.close}>✕</Text></TouchableOpacity>
        <Text style={s.dim}>Set a run type first</Text>
      </View>
    )
  }

  const { tab, reps, single, builder } = forms
  const set = (patch: Partial<typeof forms>) => setForms(f => ({ ...f, ...patch }))
  const recent = inUse(runs, eff, run.typeId).slice(0, 6)
  const presets = PRESETS.filter(p => !recent.some(r => key(r) === key(p)))

  const result: SubType | null = (() => {
    if (tab === 'single') { const a = parseAmt(single.amt); return a ? singleSub(a, parseOpt(single.pace)) : null }
    if (tab === 'reps') { const a = parseAmt(reps.amt); return a ? repsSub(Number(reps.reps), a, parseOpt(reps.pace), parseRec(reps.rec) ?? undefined) : null }
    return fromBuilder(builder)
  })()
  const recBad = tab === 'reps' && parseRec(reps.rec) === null
  const problem = recBad ? 'Recovery must be seconds or m:ss' : result ? subProblem(result) : 'Fill in a distance or a time'
  const save = (sub: SubType) => { setSubType(run.id, sub); router.back() }

  const editStep = (bi: number, si: number, patch: Partial<FStep>) =>
    set({ builder: builder.map((b, i) => (i !== bi ? b : { ...b, steps: b.steps.map((st, j) => (j === si ? { ...st, ...patch } : st)) })) })

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={8}><Text style={s.close}>✕</Text></TouchableOpacity>
        <Text style={s.title}>Sub-type</Text>
        <TouchableOpacity onPress={() => save(NONE)} hitSlop={8}><Text style={s.none}>None</Text></TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {recent.length > 0 && <Chips title="Recent" subs={recent} onPick={sub => setForms(formsFrom(sub, run.distanceKm))} />}
        <Chips title="Presets" subs={presets} onPick={sub => setForms(formsFrom(sub, run.distanceKm))} />

        <View style={s.seg}>
          {(['reps', 'single', 'builder'] as Tab[]).map(t => (
            <TouchableOpacity key={t} style={[s.segItem, tab === t && s.segOn]} onPress={() => set({ tab: t })}>
              <Text style={[s.segText, tab === t && s.segTextOn]}>{t === 'reps' ? 'Reps' : t === 'single' ? 'Single' : 'Builder'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'reps' && (
          <View style={s.card}>
            <Field label="Reps"><Input value={reps.reps} onChange={v => set({ reps: { ...reps, reps: v } })} placeholder="6" /></Field>
            <Field label="Each"><AmtInput f={reps.amt} onChange={amt => set({ reps: { ...reps, amt } })} /></Field>
            <Field label="Pace" hint="optional"><Input value={reps.pace} onChange={v => set({ reps: { ...reps, pace: v } })} placeholder="3:45" suffix="/km" /></Field>
            <Field label="Recovery"><Input value={reps.rec} onChange={v => set({ reps: { ...reps, rec: v } })} placeholder="1:30" /></Field>
          </View>
        )}

        {tab === 'single' && (
          <View style={s.card}>
            <Field label="Distance / time"><AmtInput f={single.amt} onChange={amt => set({ single: { ...single, amt } })} /></Field>
            <Field label="Pace" hint="optional"><Input value={single.pace} onChange={v => set({ single: { ...single, pace: v } })} placeholder="4:30" suffix="/km" /></Field>
          </View>
        )}

        {tab === 'builder' && builder.map((b, bi) => (
          <View key={bi} style={s.card}>
            <View style={s.blockHead}>
              <Text style={s.blockTitle}>Block {bi + 1}</Text>
              <Input value={b.reps} onChange={v => set({ builder: builder.map((x, i) => (i === bi ? { ...x, reps: v } : x)) })} placeholder="1" suffix="×" />
              {builder.length > 1 && (
                <TouchableOpacity hitSlop={8} onPress={() => set({ builder: builder.filter((_, i) => i !== bi) })}><Text style={s.remove}>Remove</Text></TouchableOpacity>
              )}
            </View>
            {b.steps.map((st, si) => (
              <View key={si} style={s.step}>
                <View style={s.stepRow}>
                  <AmtInput f={st.amt} onChange={amt => editStep(bi, si, { amt })} />
                  {b.steps.length > 1 && (
                    <TouchableOpacity hitSlop={8} onPress={() => set({ builder: builder.map((x, i) => (i === bi ? { ...x, steps: x.steps.filter((_, j) => j !== si) } : x)) })}>
                      <Text style={s.remove}>✕</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={s.stepRow}>
                  {EFFORTS.map(e => (
                    <TouchableOpacity key={e} style={[s.effort, st.effort === e && s.effortOn]} onPress={() => editStep(bi, si, { effort: e })}>
                      <Text style={[s.effortText, st.effort === e && s.effortTextOn]}>{EFFORT_LABEL[e]}</Text>
                    </TouchableOpacity>
                  ))}
                  {st.effort !== 'rest' && <Input value={st.pace} onChange={v => editStep(bi, si, { pace: v })} placeholder="pace" />}
                </View>
              </View>
            ))}
            <TouchableOpacity onPress={() => set({ builder: builder.map((x, i) => (i === bi ? { ...x, steps: [...x.steps, toFStep({ sec: 90, effort: 'rest' })] } : x)) })}>
              <Text style={s.add}>+ Step</Text>
            </TouchableOpacity>
          </View>
        ))}
        {tab === 'builder' && (
          <TouchableOpacity onPress={() => set({ builder: [...builder, { reps: '1', steps: [toFStep({ km: 1, effort: 'fast' })] }] })}>
            <Text style={s.add}>+ Block</Text>
          </TouchableOpacity>
        )}

        <Text style={s.dim}>Label</Text>
        <Text style={s.preview}>{(!problem && label(result)) || '—'}</Text>
        {problem && <Text style={s.problem}>{problem}</Text>}

        <TouchableOpacity style={[buttons.primary, problem && { opacity: 0.4 }]} disabled={!!problem} onPress={() => result && save(result)}>
          <Text style={buttons.primaryText}>Save</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function Chips({ title, subs, onPick }: { title: string; subs: SubType[]; onPick: (sub: SubType) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.dim}>{title}</Text>
      <View style={s.chips}>
        {subs.map(sub => (
          <TouchableOpacity key={key(sub)} style={s.chip} onPress={() => onPick(sub)}>
            <Text style={s.chipText}>{label(sub)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  )
}

function Field({ label: l, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{l}{hint ? <Text style={s.dim}>  {hint}</Text> : null}</Text>
      {children}
    </View>
  )
}

function Input({ value, onChange, placeholder, suffix }: { value: string; onChange: (v: string) => void; placeholder: string; suffix?: string }) {
  return (
    <View style={s.inputWrap}>
      <TextInput
        style={s.input} value={value} onChangeText={onChange} placeholder={placeholder}
        placeholderTextColor={colors.textGhost} keyboardType="numbers-and-punctuation"
      />
      {suffix && <Text style={s.dim}>{suffix}</Text>}
    </View>
  )
}

// m ↔ km converts the number; to/from time clears it
function switchUnit(f: AmtField, u: Unit): AmtField {
  if (u === f.unit) return f
  const n = Number(f.text.replace(',', '.'))
  if (f.unit === 'time' || u === 'time' || !f.text.trim() || !(n > 0)) return { text: '', unit: u }
  return { text: String(u === 'km' ? n / 1000 : Math.round(n * 1000)), unit: u }
}

function AmtInput({ f, onChange }: { f: AmtField; onChange: (f: AmtField) => void }) {
  return (
    <View style={s.inputWrap}>
      <TextInput
        style={s.input} value={f.text} onChangeText={text => onChange({ ...f, text })}
        placeholder={f.unit === 'time' ? '2:00' : f.unit === 'm' ? '800' : '10'}
        placeholderTextColor={colors.textGhost} keyboardType="numbers-and-punctuation"
      />
      {(['m', 'km', 'time'] as Unit[]).map(u => (
        <TouchableOpacity key={u} onPress={() => onChange(switchUnit(f, u))} hitSlop={4}>
          <Text style={[s.unit, f.unit === u && s.unitOn]}>{u === 'time' ? 'm:ss' : u}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgApp },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 },
  close:  { fontFamily: fonts.body, fontSize: 18, color: colors.textPrimary },
  title:  { fontFamily: fonts.body, fontSize: 17, fontWeight: '600', color: colors.textPrimary },
  none:   { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  body:   { paddingHorizontal: 20, gap: 14 },
  dim:    { fontFamily: fonts.body, fontSize: 12, color: colors.textDim },
  chips:  { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip:   { backgroundColor: colors.bgElevated, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontFamily: fonts.mono, fontSize: 12, color: colors.textPrimary },
  seg:    { flexDirection: 'row', backgroundColor: colors.bgSurface, borderRadius: 12, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 9 },
  segOn:  { backgroundColor: colors.accent },
  segText: { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },
  segTextOn: { color: colors.ink, fontWeight: '600' },
  card:   { backgroundColor: colors.bgSurface, borderRadius: 16, padding: 12, gap: 10 },
  field:  { gap: 6 },
  fieldLabel: { fontFamily: fonts.body, fontSize: 13, color: colors.textPrimary },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input:  { minWidth: 70, backgroundColor: colors.bgElevated, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, fontFamily: fonts.mono, fontSize: 14, color: colors.textPrimary },
  unit:   { fontFamily: fonts.body, fontSize: 12, color: colors.textGhost },
  unitOn: { color: colors.lime, fontWeight: '700' },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  blockTitle: { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  step:   { gap: 6, borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: 8 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  effort: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.bgElevated },
  effortOn: { backgroundColor: colors.accent },
  effortText: { fontFamily: fonts.body, fontSize: 11, color: colors.textSecondary },
  effortTextOn: { color: colors.ink, fontWeight: '600' },
  remove: { fontFamily: fonts.body, fontSize: 12, color: colors.textGhost },
  add:    { fontFamily: fonts.body, fontSize: 13, fontWeight: '600', color: colors.lime },
  preview: { fontFamily: fonts.mono, fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  problem: { fontFamily: fonts.body, fontSize: 12, color: colors.danger },
})
