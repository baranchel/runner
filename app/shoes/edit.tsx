// RA-8 Add / Edit shoe. Brand → model from the catalogue (each list ends with "Other…" → typed),
// colour, name, in use from, limit (prefilled, editable), default-for run types (existing shoe). A new shoe goes on to "default for which
// runs?", then (past "in use from" with runs to offer) the past-runs step. Edit can retire or delete.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Alert, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import DateTimePicker from '@react-native-community/datetimepicker'
import { fetchCatalogue, type CatalogueBrand } from '../../src/api/shoes'
import { ListPicker } from '../../src/components/ListPicker'
import { FieldError, Group, Row, wrongField } from '../../src/components/ui'
import { ColorDot, ShoeLogo } from '../../src/components/ShoeLogo'
import { confirmDeleteShoe, editShoe } from '../../src/shoes/alerts'
import { COLOR_KEYS, GENERIC_KM, pastRunCandidates, type ColorKey } from '../../src/shoes/shoes'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore } from '../../src/store/useRunTypeStore'
import { useShoeStore } from '../../src/store/useShoeStore'
import { fmtDate } from '../../src/utils/format'
import { isoDate } from '../../src/utils/profile'
import { buttons, font, palette, runText, shape } from '../../src/utils/tokens'
import { distIn, miToKm } from '../../src/utils/units'

const today = () => isoDate(new Date())

export default function EditShoe() {
  const router = useRouter()
  const u = useUnits().dist
  const { id } = useLocalSearchParams<{ id?: string }>()
  const existing = useShoeStore(s => s.shoes.find(x => x.id === id))
  const { add, retire, unretire } = useShoeStore.getState()
  const defaultFor = useRunTypeStore(s => s.types).filter(t => existing && t.defaultShoeId === existing.id).map(t => t.name)

  const [catalogue, setCatalogue] = useState<CatalogueBrand[] | null | 'loading'>('loading')
  const [brand, setBrand] = useState(existing?.brand ?? '')
  const [model, setModel] = useState(existing?.model ?? '')
  const [typedBrand, setTypedBrand] = useState(false)   // "Other…" chosen → text field
  const [typedModel, setTypedModel] = useState(false)
  const [color, setColor] = useState<ColorKey | null>(existing?.color ?? null)
  const [name, setName] = useState(existing?.name ?? '')
  const [from, setFrom] = useState(existing?.in_use_from ?? today())
  const [showDate, setShowDate] = useState(false)
  const [limit, setLimit] = useState(existing ? String(Math.round(distIn(existing.limit_km, u))) : '')
  const [limit0] = useState(limit)  // as shown on open: unchanged text keeps the stored km exactly (no mi rounding)
  const [limitTouched, setLimitTouched] = useState(!!existing)  // user's own number is never overwritten
  const [hint, setHint] = useState('')
  const [prefilled, setPrefilled] = useState<{ text: string; km: number } | null>(null)  // catalogue limit as shown + its exact km
  const [picker, setPicker] = useState<'brand' | 'model' | null>(null)

  useEffect(() => { fetchCatalogue().then(c => {
    setCatalogue(c)
    if (!existing || !c) return
    const b = c.find(x => x.name === existing.brand)
    if (!b) { setTypedBrand(true); setTypedModel(true) }
    else if (!b.models.some(m => m.name === existing.model)) setTypedModel(true)
  }) }, [])
  const offline = catalogue === null
  const brandEntry = Array.isArray(catalogue) ? catalogue.find(b => b.name === brand) : undefined

  const prefill = (km: number, text: string) => {
    setHint(text)
    if (!limitTouched) { const text = String(Math.round(distIn(km, u))); setLimit(text); setPrefilled({ text, km }) }
  }
  const pickBrand = (b: CatalogueBrand) => { setBrand(b.name); setTypedBrand(false); setModel(''); setTypedModel(false); setHint(''); setPicker(null) }
  const pickModel = (m: { name: string; km: number }) => {
    setModel(m.name); setTypedModel(false); setPicker(null)
    prefill(m.km, `Recommended for ${m.name}: ${Math.round(distIn(m.km, u))} ${u}`)
  }
  const otherModel = () => {
    setModel(''); setTypedModel(true); setPicker(null)
    prefill(GENERIC_KM, `Typical for running shoes: ${Math.round(distIn(GENERIC_KM, u))} ${u}`)
  }

  const scroll = useRef<ScrollViewInstance>(null), limitY = useRef(0), limitText = `Type the limit in ${u}, like 700`
  const show = (text: string, y: number) => { AccessibilityInfo.announceForAccessibility(text); scroll.current?.scrollTo({ y }) }
  const [tried, setTried] = useState(false)   // Save was tapped: show what is missing until it is there
  const save = () => {
    setTried(true)
    const typed = Number(limit.replace(',', '.'))
    const limitKm = existing && limit === limit0 ? existing.limit_km : !existing && prefilled && limit === prefilled.text ? prefilled.km : u === 'mi' ? miToKm(typed) : typed
    if (!brand.trim() || !model.trim()) return show(!brand.trim() ? 'Add the brand' : 'Add the model', 0)
    if (!(limitKm > 0)) return show(limitText, limitY.current)
    const fields = { brand: brand.trim(), model: model.trim(), name: name.trim() || null, color, in_use_from: from, limit_km: limitKm }
    if (existing) {
      editShoe(existing.id, fields)  // lowers remembered alert levels + runs the 90% / 100% check
      return router.back()
    }
    const newId = add(fields)
    const offer = from < today() && pastRunCandidates(from, useRunStore.getState().runs).length > 0
    router.replace({ pathname: '/shoes/defaults', params: { id: newId, ...(offer ? { then: 'past-runs' } : {}) } })
  }

  const confirmDelete = () => { if (existing) confirmDeleteShoe(existing, () => router.back()) }

  const toggleRetire = () => {
    if (!existing) return
    if (existing.retired) { unretire(existing.id); return router.back() }
    Alert.alert(`Retire ${existing.model}?`, 'It keeps its runs and moves to the Retired list.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Retire', style: 'destructive', onPress: () => { retire(existing.id); router.back() } },
    ])
  }

  const noShoe = !tried ? null : !brand.trim() ? 'Add the brand' : !model.trim() ? 'Add the model' : null
  const noLimit = tried && !(Number(limit.replace(',', '.')) > 0)
  const brandField = typedBrand || offline
  const modelField = typedModel || brandField || (brandEntry && brandEntry.models.length === 0)

  return (
    <ScrollView ref={scroll} style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <Stack.Screen options={{ title: existing ? 'Edit shoe' : 'Add shoe' }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button variant="done" onPress={save}>Save</Stack.Toolbar.Button>
      </Stack.Toolbar>
      {offline && <Text style={s.note}>The list of shoes couldn't load. Type the brand and model.</Text>}

      <View style={noShoe && s.wrong}><Group>
        {brandField ? (
          <Field label="Brand"><TextInput style={s.input} value={brand} onChangeText={setBrand} placeholder="Brand" placeholderTextColor={palette.inkTertiary} /></Field>
        ) : (
          <Row label="Brand" chevron onPress={catalogue === 'loading' ? undefined : () => setPicker('brand')}
            left={brand ? <ShoeLogo brand={brand} size={24} /> : undefined}
            value={brand || (catalogue === 'loading' ? 'Loading…' : 'Choose brand')} />
        )}
        {modelField ? (
          <Field label="Model"><TextInput style={s.input} value={model} onChangeText={setModel} placeholder="Model"
            placeholderTextColor={palette.inkTertiary}
            onFocus={() => { if (!hint) prefill(GENERIC_KM, `Typical for running shoes: ${Math.round(distIn(GENERIC_KM, u))} ${u}`) }} /></Field>
        ) : (
          <Row label="Model" chevron onPress={brand ? () => setPicker('model') : undefined} value={model || 'Choose model'} />
        )}
      </Group></View>
      {noShoe && <FieldError text={noShoe} />}

      <View style={shape.card}>
        <Text style={font.support}>Colour (optional)</Text>
        <View style={s.swatches}>
          {COLOR_KEYS.map(c => (
            <TouchableOpacity key={c} hitSlop={4} accessibilityLabel={c} accessibilityState={{ selected: color === c }} onPress={() => setColor(color === c ? null : c)} style={[s.swatch, color === c && s.swatchOn]}>
              <ColorDot color={c} size={24} />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={noLimit && s.wrong} onLayout={e => { limitY.current = e.nativeEvent.layout.y }}><Group note={noLimit ? undefined : hint}>
        <Field label="Name (optional)"><TextInput style={s.input} value={name} onChangeText={setName} placeholder="e.g. Race pair" placeholderTextColor={palette.inkTertiary} /></Field>
        <Row label="In use from" chevron onPress={() => setShowDate(v => !v)} value={from === today() ? 'Today' : fmtDate(from)} />
        {showDate && (
          <DateTimePicker mode="date" display="inline" themeVariant="light" accentColor={palette.running} maximumDate={new Date()}
            value={new Date(from + 'T12:00:00')}
            onChange={(_, d) => { if (d) setFrom(isoDate(d)) }} />
        )}
        <Field label="Limit">
          <TextInput style={s.input} value={limit} keyboardType="number-pad"
            onChangeText={t => { setLimit(t); setLimitTouched(t !== '') }} placeholder="700" placeholderTextColor={palette.inkTertiary} />
          <Text style={font.body}>{u}</Text>
        </Field>
      </Group></View>
      {noLimit && <FieldError text={limitText} />}

      {existing && (
        <Group>
          <Row label="Default for" chevron onPress={() => router.push({ pathname: '/shoes/defaults', params: { id: existing.id } })}
            value={defaultFor.join(', ') || 'No run types'} />
        </Group>
      )}

      {existing && (
        <TouchableOpacity style={[buttons.link, s.action]} onPress={toggleRetire}>
          <Text style={buttons.linkText}>{existing.retired ? 'Un-retire' : 'Retire shoe'}</Text>
        </TouchableOpacity>
      )}
      {existing && (
        <TouchableOpacity style={s.action} onPress={confirmDelete}>
          <Text style={s.deleteText}>Delete shoe</Text>
        </TouchableOpacity>
      )}

      {Array.isArray(catalogue) && (
        <>
          <ListPicker visible={picker === 'brand'} title="Brand" items={catalogue} label={b => b.name}
            left={b => <ShoeLogo brand={b.name} size={28} />} onPick={pickBrand}
            onOther={() => {
              setBrand(''); setTypedBrand(true); setModel(''); setTypedModel(true); setPicker(null)
              prefill(GENERIC_KM, `Typical for running shoes: ${Math.round(distIn(GENERIC_KM, u))} ${u}`)
            }}
            onClose={() => setPicker(null)} />
          <ListPicker visible={picker === 'model'} title={brand} items={brandEntry?.models ?? []} label={m => m.name}
            onPick={pickModel} onOther={otherModel} onClose={() => setPicker(null)} />
        </>
      )}
    </ScrollView>
  )
}

// A typed row: label left, input right-aligned (a unit may follow).
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={s.field}><Text style={font.body}>{label}</Text>{children}</View>
}

const s = StyleSheet.create({
  screen:     shape.screen,
  content:    { ...shape.content, paddingTop: 12, paddingBottom: 60 },
  note:       { ...font.caption, color: runText.warn },
  wrong:      { ...wrongField, borderRadius: 15 },   // around the group, whose corners are 14
  field:      { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 16 },
  input:      { ...font.body, flex: 1, minHeight: 44, textAlign: 'right' },
  swatches:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  swatch:     { padding: 3, borderRadius: 18, borderWidth: 2, borderColor: 'transparent' },
  swatchOn:   { borderColor: palette.runningStrong },
  action:     { alignSelf: 'center', minHeight: 44, justifyContent: 'center' },
  deleteText: { ...font.link, color: palette.danger },
})
