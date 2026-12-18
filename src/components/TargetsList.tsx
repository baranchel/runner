// RA-23: every target. Running (main first) · Date passed · Reached with its medals. Spec: 2026-12-15-personal-targets-design.md
// Shared by the Targets page and the Progress side of the Runs tab; the screen around it scrolls.
import { ActionSheetIOS, Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useUnits } from '../store/useProfileStore'
import { useTargets, useTargetStore } from '../store/useTargetStore'
import type { Standing } from '../targets/targets'
import { leftText, medalText, progressOf, titleOf } from '../targets/words'
import { fmtDate } from '../utils/format'
import { buttons, font, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { TargetRow } from './TargetCard'
import { Section } from './ui'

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
      {list.length === 0 && <Text style={[font.support, s.empty]}>Set a target and your runs fill it in by themselves.</Text>}

      {running.map((x, i) => {
        const rest = [x.target.repeats ? 'Repeats' : '', leftText(x)].filter(Boolean).join(' · ')
        return (
          <TouchableOpacity key={x.target.id} style={s.card} activeOpacity={0.8} onPress={() => menu(x, i === 0)}>
            <TargetRow s={x} unit={u} />
            <View style={s.between}>
              <Text style={[font.caption, s.flex]}>{x.now ? `Reached on ${fmtDate(x.now.date)}` : progressOf(x, u).rest}</Text>
              <Text style={font.caption}>
                {i === 0 && <Text style={s.main}>Main</Text>}
                {i === 0 && rest ? ' · ' : ''}{rest}
              </Text>
            </View>
          </TouchableOpacity>
        )
      })}

      {passed.length > 0 && <Section title="Date passed" />}
      {passed.map(x => (
        <View key={x.target.id} style={s.card}>
          <TargetRow s={x} unit={u} />
          <View style={s.actions}>
            <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => (x.target.kind === 'run' ? edit(x.target.id) : retry(x.target.id))}>
              <Text style={buttons.linkText}>{x.target.kind === 'run' ? 'New date' : 'Try again'}</Text>
            </TouchableOpacity>
            <TouchableOpacity hitSlop={13} onPress={() => confirmRemove(x)}><Text style={[font.support, { color: palette.danger }]}>Remove</Text></TouchableOpacity>
          </View>
        </View>
      ))}

      {reached.length > 0 && <Section title="Reached" />}
      {reached.map(x => (
        <TouchableOpacity key={x.target.id} style={[s.card, s.medalRow]} activeOpacity={0.8} onPress={() => openMedal(x)}>
          <Image source={require('../../assets/medal.png')} style={s.medal} />
          <View style={{ flex: 1 }}>
            <Text style={font.bodyStrong} numberOfLines={1}>{titleOf(x, u)}</Text>
            <Text style={font.caption}>{medalText(x)}</Text>
          </View>
          {x.target.repeats && <Text style={font.bodyStrong}>{x.medals.length}×</Text>}
          {/* a running one is stopped first, from its card above */}
          {x.state === 'done' && (
            <TouchableOpacity hitSlop={16} onPress={() => confirmRemove(x)} accessibilityLabel={`Remove ${titleOf(x, u)}`}>
              <Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" />
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  list:     { gap: 12 },
  empty:    { textAlign: 'center', paddingVertical: 24 },
  card:     { ...shape.card, gap: 8 },
  between:  { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  flex:     { flex: 1 },
  main:     { color: palette.runningStrong, fontWeight: '600' },
  actions:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  medalRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  medal:    { width: 34, height: 34 },
})
