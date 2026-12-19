// RA-54: the targets a coach set, on the trainee's page. Progress is computed here from the trainee's runs, in the trainee's weeks.
import { useMemo, useState } from 'react'
import { ActionSheetIOS, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { TraineeSet } from '../coach/coach'
import { useCoachStore } from '../store/useCoachStore'
import { useUnits } from '../store/useProfileStore'
import { coachCanEdit, coachState, standings, wasReached, type Standing } from '../targets/targets'
import { coachText, titleOf } from '../targets/words'
import { isoDate } from '../utils/profile'
import { font, palette, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { TargetRow } from './TargetCard'
import { Section } from './ui'

export function TraineeTargets({ tid, name, set }: { tid: string; name: string; set: TraineeSet }) {
  const router = useRouter()
  const { dist: u, weekStart } = useUnits()
  const [busy, setBusy] = useState(false)
  const first = name.split(' ')[0], ws = set.weekStart ?? weekStart, today = isoDate(new Date())
  const list = useMemo(() => standings(set.targets, set.runs, ws, today), [set, ws, today])

  const open = (id?: string) => router.push({ pathname: '/targets/edit', params: { tid, name, ...(id ? { id } : {}) } })
  const remove = async (x: Standing) => {
    if (busy) return
    setBusy(true)
    const ok = await useCoachStore.getState().removeTarget(tid, x.target.id)
    setBusy(false)
    if (!ok) Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  const confirm = (x: Standing) => Alert.alert(`Remove "${titleOf(x, u)}"?`, wasReached(x) ? `${first} keeps the medals.` : `${first} won't have it any more either.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => remove(x) },
  ])
  const menu = (x: Standing) => {
    const items = [...(coachCanEdit(x) ? [{ label: 'Edit', run: () => open(x.target.id) }] : []), { label: 'Remove', run: () => confirm(x) }]
    ActionSheetIOS.showActionSheetWithOptions({
      title: titleOf(x, u), options: [...items.map(i => i.label), 'Cancel'], cancelButtonIndex: items.length, destructiveButtonIndex: items.length - 1,
    }, i => items[i]?.run())
  }

  return (
    <View style={s.list}>
      <Section title="Targets" link="Set target" onLink={() => open()} />
      {list.length === 0 && <Text style={font.caption}>No targets from you yet.</Text>}
      {list.map(x => (coachState(x) === 'removed' ? (
        <View key={x.target.id} style={[s.card, s.between]}>
          <View style={s.flex}>
            <Text style={font.bodyStrong} numberOfLines={1}>{titleOf(x, u)}</Text>
            <Text style={font.caption}>{coachText(x, first)}</Text>
          </View>
          <TouchableOpacity hitSlop={16} onPress={() => remove(x)} accessibilityRole="button" accessibilityLabel={`Clear ${titleOf(x, u)}`}>
            <Icon name="xmark" size={13} color={palette.inkTertiary} weight="semibold" />
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity key={x.target.id} style={s.card} activeOpacity={0.8} onPress={() => menu(x)} accessibilityRole="button">
          <TargetRow s={x} unit={u} />
          <Text style={font.caption}>{coachText(x, first)}</Text>
        </TouchableOpacity>
      )))}
    </View>
  )
}

const s = StyleSheet.create({
  list:    { gap: 12 },
  card:    { ...shape.card, gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex:    { flex: 1 },
})
