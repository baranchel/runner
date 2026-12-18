// RA-23: every target. Running (main first) · Date passed · Reached with its medals. Spec: 2026-12-15-personal-targets-design.md
// Shared by the Targets page and the Progress side of the Runs tab; the screen around it scrolls.
import { ActionSheetIOS, Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useUnits } from '../store/useProfileStore'
import { useTargets, useTargetStore } from '../store/useTargetStore'
import type { Standing } from '../targets/targets'
import { leftText, medalText, progressOf, titleOf } from '../targets/words'
import { fmtDate } from '../utils/format'
import { buttons, colors, fonts } from '../utils/tokens'
import { TargetRow } from './TargetCard'

export function TargetsList() {
  const router = useRouter()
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
  // iOS action sheet; Stop is red and still asks first
  const menu = (x: Standing, main: boolean) => {
    const items = [
      { label: 'Edit', run: () => edit(x.target.id) },
      ...(main ? [] : [{ label: 'Make main', run: () => makeMain(x.target.id) }]),
      { label: 'Stop', run: () => confirmStop(x) },
    ]
    ActionSheetIOS.showActionSheetWithOptions({
      title: titleOf(x, u),
      options: [...items.map(i => i.label), 'Cancel'],
      cancelButtonIndex: items.length,
      destructiveButtonIndex: items.length - 1,
    }, i => items[i]?.run())
  }
  const openMedal = (x: Standing) => {
    const m = last(x)
    if (x.target.kind === 'run') router.push(`/run/${m.runId}`)
    else router.push({ pathname: '/achievements/runs', params: { from: m.from, to: m.to } })
  }

  return (
    <View style={s.list}>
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
    </View>
  )
}

const s = StyleSheet.create({
  list:     { gap: 10 },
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
