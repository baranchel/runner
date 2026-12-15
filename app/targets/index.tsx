// RA-23: every target. Running (main first) · Date passed · Reached with its medals. Spec: 2026-12-15-personal-targets-design.md
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TargetRow } from '../../src/components/TargetCard'
import { useUnits } from '../../src/store/useProfileStore'
import { useTargets, useTargetStore } from '../../src/store/useTargetStore'
import type { Standing } from '../../src/targets/targets'
import { leftText, medalText, progressOf, titleOf } from '../../src/targets/words'
import { fmtDate } from '../../src/utils/format'
import { buttons, colors, fonts } from '../../src/utils/tokens'

export default function Targets() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { dist: u } = useUnits()
  const list = useTargets()
  const { stop, remove, retry, makeMain } = useTargetStore.getState()

  const running = list.filter(x => x.state === 'running'), passed = list.filter(x => x.state === 'passed')
  const last = (x: Standing) => x.medals[x.medals.length - 1]
  const reached = list.filter(x => x.medals.length > 0).sort((a, b) => last(b).date.localeCompare(last(a).date))

  const edit = (id?: string) => router.push({ pathname: '/targets/edit', params: id ? { id } : {} })
  const confirmStop = (x: Standing) => Alert.alert('Stop this target?',
    x.medals.length ? 'Its medals stay in the Reached list.' : 'It was not reached yet, so it will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop', style: 'destructive', onPress: () => stop(x.target.id) },
    ])
  const confirmRemove = (x: Standing) => Alert.alert(`Remove "${titleOf(x, u)}"?`, x.medals.length ? 'Its medals are removed too.' : undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => remove(x.target.id) },
  ])
  const menu = (x: Standing, main: boolean) => Alert.alert(titleOf(x, u), undefined, [
    { text: 'Edit', onPress: () => edit(x.target.id) },
    ...(main ? [] : [{ text: 'Make main', onPress: () => makeMain(x.target.id) }]),
    { text: 'Stop', style: 'destructive' as const, onPress: () => confirmStop(x) },
    { text: 'Cancel', style: 'cancel' as const },
  ])
  const openMedal = (x: Standing) => {
    const m = last(x)
    if (x.target.kind === 'run') router.push(`/run/${m.runId}`)
    else router.push({ pathname: '/achievements/runs', params: { from: m.from, to: m.to } })
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      <TouchableOpacity style={s.iconBtn} onPress={() => router.back()} activeOpacity={0.7} accessibilityLabel="Back">
        <Text style={s.iconText}>‹</Text>
      </TouchableOpacity>
      <View style={s.head}>
        <Text style={s.title}>Targets</Text>
        <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => edit()}>
          <Text style={buttons.primaryText}>New target</Text>
        </TouchableOpacity>
      </View>

      {list.length === 0 && <Text style={s.empty}>Set a target and your runs fill it in by themselves.</Text>}

      {running.map((x, i) => (
        <TouchableOpacity key={x.target.id} style={[s.card, i === 0 && { borderColor: colors.lime }]} activeOpacity={0.8} onPress={() => menu(x, i === 0)}>
          <TargetRow s={x} unit={u} />
          <View style={s.between}>
            <Text style={s.small}>{x.now ? `Reached on ${fmtDate(x.now.date)}` : progressOf(x, u).rest}</Text>
            <Text style={s.small}>{[i === 0 ? 'Main' : '', x.target.repeats ? 'Repeats' : '', leftText(x)].filter(Boolean).join(' · ')}</Text>
          </View>
        </TouchableOpacity>
      ))}

      {passed.length > 0 && <Text style={s.section}>Date passed</Text>}
      {passed.map(x => (
        <View key={x.target.id} style={s.card}>
          <TargetRow s={x} unit={u} />
          <View style={s.actions}>
            <TouchableOpacity style={buttons.outline} onPress={() => (x.target.kind === 'run' ? edit(x.target.id) : retry(x.target.id))}>
              <Text style={buttons.outlineText}>{x.target.kind === 'run' ? 'New date' : 'Try again'}</Text>
            </TouchableOpacity>
            <TouchableOpacity hitSlop={10} onPress={() => confirmRemove(x)}><Text style={s.remove}>Remove</Text></TouchableOpacity>
          </View>
        </View>
      ))}

      {reached.length > 0 && <Text style={s.section}>Reached</Text>}
      {reached.map(x => (
        <TouchableOpacity key={x.target.id} style={[s.card, s.medalRow]} activeOpacity={0.8} onPress={() => openMedal(x)}>
          <Image source={require('../../assets/medal.png')} style={s.medal} />
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{titleOf(x, u)}</Text>
            <Text style={s.small}>{medalText(x)}</Text>
          </View>
          {x.target.repeats && <Text style={s.times}>{x.medals.length}×</Text>}
          {/* a running one is stopped first, from its card above */}
          {x.state === 'done' && (
            <TouchableOpacity hitSlop={10} onPress={() => confirmRemove(x)} accessibilityLabel={`Remove ${titleOf(x, u)}`}>
              <Text style={s.x}>✕</Text>
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      ))}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp },
  content:  { paddingHorizontal: 18, gap: 10 },
  iconBtn:  { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.bgSurface, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 22, lineHeight: 24, color: colors.textPrimary },
  head:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 4 },
  title:    { fontFamily: fonts.body, fontSize: 25, fontWeight: '600', color: colors.textPrimary },
  empty:    { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary, textAlign: 'center', paddingVertical: 24 },
  section:  { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginTop: 14 },
  card:     { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.borderDefault, borderRadius: 18, padding: 14, gap: 8 },
  between:  { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  small:    { fontFamily: fonts.body, fontSize: 11, color: colors.textDim },
  actions:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  remove:   { fontFamily: fonts.body, fontSize: 13, color: colors.danger },
  medalRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  medal:    { width: 34, height: 34 },
  name:     { fontFamily: fonts.body, fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  times:    { fontFamily: fonts.mono, fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  x:        { fontSize: 14, color: colors.textGhost },
})
