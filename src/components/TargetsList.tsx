// RA-23: every target. Active (main first) · Date passed · Reached, one entry per time (RA-58). Specs: 2026-12-15-personal-targets-design.md, 2026-12-19-target-reached-design.md
// A coach's target (RA-54): Make main and Remove only.
// Shared by the Targets page and the Progress side of the Runs tab; the screen around it scrolls.
import { useState } from 'react'
import { ActionSheetIOS, Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useUnits } from '../store/useProfileStore'
import { useTargets, useTargetStore } from '../store/useTargetStore'
import { isActive, reachedList, type Reached, type Standing } from '../targets/targets'
import { leftText, medalName, medalText, progressOf, titleOf } from '../targets/words'
import { buttons, font, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { SwipeToRemove } from './SwipeToRemove'
import { TargetRow } from './TargetCard'
import { Section } from './ui'

const RADIUS = shape.card.borderRadius
const SHOWN = 5   // reached entries before "Show all"

export function TargetsList() {
  const router = useRouter()
  const { dist: u } = useUnits()
  const list = useTargets()
  const { stop, remove, retry, makeMain } = useTargetStore.getState()

  const [all, setAll] = useState(false)

  const active = list.filter(isActive), passed = list.filter(x => x.state === 'passed'), reached = reachedList(list)

  const edit = (id?: string) => router.push({ pathname: '/targets/edit', params: id ? { id } : {} })
  const confirmStop = (x: Standing) => Alert.alert('Stop this target?',
    x.medals.length ? 'Its medals stay in the Reached list.' : 'It was not reached yet, so it will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop', style: 'destructive', onPress: () => stop(x.target.id) },
    ])
  // close slides a swiped row back. A running target with medals can also just stop, so they aren't lost by accident.
  const confirmDelete = (x: Standing, close?: () => void) => {
    const n = x.medals.length, medals = n === 1 ? 'its medal' : `its ${n} medals`
    const keep = n > 0 && x.state === 'running'
    const coached = !!x.target.set_by, verb = coached ? 'Remove' : 'Delete'
    const text = [coached && 'Your coach will see that you removed it.', keep ? (coached ? `You can keep ${medals} in the Reached list.` : `Stop it to keep ${medals} in the Reached list.`) : n > 0 && `This deletes ${medals} too.`].filter(Boolean).join(' ')
    Alert.alert(`${verb} "${titleOf(x, u)}"?`, text || undefined, [
      ...(keep ? [{ text: coached ? `Remove, keep ${medals}` : `Stop, keep ${medals}`, onPress: () => { close?.(); stop(x.target.id) } }] : []),
      { text: keep ? `Delete with ${medals}` : verb, style: 'destructive', onPress: () => remove(x.target.id) },
      { text: 'Cancel', style: 'cancel', onPress: close },
    ])
  }
  // iOS action sheet; Stop is red and still asks first
  const menu = (x: Standing, main: boolean) => {
    const items = [
      ...(x.target.set_by ? [] : [{ label: 'Edit', run: () => edit(x.target.id) }]),
      ...(main || x.now ? [] : [{ label: 'Make main', run: () => makeMain(x.target.id) }]),
      x.target.set_by ? { label: 'Remove', run: () => confirmDelete(x) } : { label: 'Stop', run: () => confirmStop(x) },
    ]
    ActionSheetIOS.showActionSheetWithOptions({
      title: titleOf(x, u),
      options: [...items.map(i => i.label), 'Cancel'],
      cancelButtonIndex: items.length,
      destructiveButtonIndex: items.length - 1,
    }, i => items[i]?.run())
  }
  const openMedal = ({ s: x, medal: m }: Reached) => {
    if (x.target.kind === 'run') router.push(`/run/${m.runId}`)
    else router.push({ pathname: '/achievements/runs', params: { from: m.from, to: m.to } })
  }

  return (
    <View style={s.list}>
      {list.length === 0 && <Text style={[font.support, s.empty]}>Set a target and your runs fill it in by themselves.</Text>}

      {active.map((x, i) => {
        const rest = [x.target.repeats ? 'Repeats' : '', leftText(x)].filter(Boolean).join(' · ')
        return (
          <SwipeToRemove key={x.target.id} label={x.target.set_by ? 'Remove' : 'Delete'} radius={RADIUS} edit={x.target.set_by ? undefined : () => edit(x.target.id)} ask={close => confirmDelete(x, close)}>
            <TouchableOpacity style={s.card} activeOpacity={0.8} onPress={() => menu(x, i === 0)}>
              <TargetRow s={x} unit={u} />
              <View style={s.between}>
                <Text style={[font.caption, s.flex]}>{progressOf(x, u).rest}</Text>
                <Text style={font.caption}>
                  {i === 0 && <Text style={s.main}>Main</Text>}
                  {i === 0 && rest ? ' · ' : ''}{rest}
                </Text>
              </View>
            </TouchableOpacity>
          </SwipeToRemove>
        )
      })}

      {passed.length > 0 && <Section title="Date passed" />}
      {passed.map(x => (
        <SwipeToRemove key={x.target.id} label={x.target.set_by ? 'Remove' : 'Delete'} radius={RADIUS} edit={x.target.set_by ? undefined : () => edit(x.target.id)} ask={close => confirmDelete(x, close)}>
          <View style={s.card}>
            <TargetRow s={x} unit={u} />
            <View style={s.actions}>
              {!x.target.set_by && (
                <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => (x.target.kind === 'run' ? edit(x.target.id) : retry(x.target.id))}>
                  <Text style={buttons.linkText}>{x.target.kind === 'run' ? 'New date' : 'Try again'}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity hitSlop={13} onPress={() => confirmDelete(x)}><Text style={[font.support, { color: palette.danger }]}>{x.target.set_by ? 'Remove' : 'Delete'}</Text></TouchableOpacity>
            </View>
          </View>
        </SwipeToRemove>
      ))}

      {reached.length > 0 && <Section title="Reached" />}
      {(all ? reached : reached.slice(0, SHOWN)).map(x => {
        const key = x.s.target.id + x.medal.from, done = x.last && x.s.state === 'done'
        const row = (
          <TouchableOpacity key={key} style={[s.card, s.medalRow]} activeOpacity={0.8} onPress={() => openMedal(x)}>
            <Image source={require('../../assets/medal.png')} style={s.medal} />
            <View style={{ flex: 1 }}>
              <Text style={font.bodyStrong} numberOfLines={1}>{medalName(x.s.target, x.medal, u)}</Text>
              <Text style={font.caption}>{medalText(x)}</Text>
            </View>
            {/* waiting for its next period: still edited or stopped from here */}
            {x.back && (
              <TouchableOpacity hitSlop={14} onPress={() => menu(x.s, false)} accessibilityRole="button" accessibilityLabel={`Options for ${titleOf(x.s, u)}`}>
                <Icon name="ellipsis" size={17} color={palette.inkSecondary} weight="semibold" />
              </TouchableOpacity>
            )}
            {/* removes the target with all its medals, so only once per target; an active one is stopped first, from its card above */}
            {done && (
              <TouchableOpacity hitSlop={16} onPress={() => confirmDelete(x.s)} accessibilityRole="button" accessibilityLabel={`Delete ${titleOf(x.s, u)}`}>
                <Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" />
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        )
        // only where the target itself is handled: ⋯ (Edit + Delete) or ✕ (Delete)
        return !x.back && !done ? row : (
          <SwipeToRemove key={key} label={x.s.target.set_by ? 'Remove' : 'Delete'} radius={RADIUS} edit={x.back && !x.s.target.set_by ? () => edit(x.s.target.id) : undefined} ask={close => confirmDelete(x.s, close)}>{row}</SwipeToRemove>
        )
      })}
      {!all && reached.length > SHOWN && (
        <TouchableOpacity style={buttons.link} hitSlop={8} onPress={() => setAll(true)}>
          <Text style={buttons.linkText}>Show all ({reached.length})</Text>
        </TouchableOpacity>
      )}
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
