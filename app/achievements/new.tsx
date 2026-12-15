// RA-37: the full-screen moment. 1–2 achievements = one screen each; more = one summary. Opened by app/(tabs)/_layout.tsx.
import { useEffect, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { badgeOf } from '../../src/achievements/badges'
import { useAchievements, useNews } from '../../src/achievements/useAchievements'
import { momentText } from '../../src/achievements/words'
import { Badge } from '../../src/components/Badge'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { fmtDate, fmtDistance } from '../../src/utils/format'
import { buttons, colors, fonts } from '../../src/utils/tokens'

export default function NewAchievements() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const win = useWindowDimensions()
  const units = useUnits()
  const runs = useRunStore(s => s.runs)
  const { byKey } = useAchievements()
  const [moment] = useState(() => useNews.getState().moment)
  const [i, setI] = useState(0)
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'))
  // saved as seen once it is on screen, so a killed app doesn't show it twice
  useEffect(() => { if (moment) useNews.getState().opened(); else close() }, [])
  if (!moment) return null

  const item = moment.kind === 'items' ? moment.items[i] : null
  const runId = moment.kind === 'items' ? moment.items[i].runId : moment.runId
  const keys = moment.kind === 'items' ? [moment.items[i].key] : moment.keys.slice(0, 3)
  const run = runs.find(r => r.id === runId)
  const badges = keys.flatMap(k => badgeOf(k) ?? [])
  const size = Math.min(win.width, win.height) * 0.5

  // replace, not push: a page opened above a full-screen modal stays hidden behind it
  const see = () => {
    if (moment.kind === 'items') {
      const rest = moment.items.slice(i + 1)
      if (rest.length) useNews.setState({ moment: { kind: 'items', items: rest } })   // shown when the user is back on the tabs
      router.replace(`/achievements/${moment.items[i].key}`)
    } else if (run) router.replace({ pathname: '/run/[id]', params: { id: run.id, to: 'achievements' } })
    else router.replace('/achievements')
  }
  const next = () => (moment.kind === 'items' && i + 1 < moment.items.length ? setI(i + 1) : close())

  const title = item ? `New ${item.kind === 'new' ? 'badge' : 'best'}: ${badges[0]?.name}` : `You earned ${moment.kind === 'sum' ? moment.count : 0} achievements`
  const button = item ? (badges[0]?.family === 'total' ? 'See the badge' : 'See the podium') : run ? 'See them on the run' : 'See all achievements'

  return (
    <View style={[s.screen, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 }]}>
      <View style={s.mid}>
        <View style={s.fan}>{badges.map(b => <Badge key={b.key} badge={b} size={item ? size : size * 0.55} />)}</View>
        <Text style={s.title}>{title}</Text>
        {item && byKey[item.key] && <Text style={s.value}>{momentText(byKey[item.key], units.dist)}</Text>}
        {run && <Text style={s.run}>{run.name} · {fmtDate(run.date)} · {fmtDistance(run.distanceKm, units.dist)}</Text>}
      </View>
      <TouchableOpacity style={[buttons.primary, s.btn]} activeOpacity={0.82} onPress={see}>
        <Text style={[buttons.primaryText, { fontSize: 15 }]}>{button}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={s.skip} activeOpacity={0.7} onPress={next}><Text style={s.skipText}>Continue</Text></TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  screen:   { flex: 1, backgroundColor: colors.bgApp, paddingHorizontal: 24 },
  mid:      { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  fan:      { flexDirection: 'row', alignItems: 'center', marginBottom: 22 },
  title:    { fontFamily: fonts.body, fontSize: 23, fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  value:    { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary, textAlign: 'center' },
  run:      { fontFamily: fonts.body, fontSize: 13, color: colors.textDim, textAlign: 'center' },
  btn:      { paddingVertical: 15, borderRadius: 14 },
  skip:     { alignItems: 'center', paddingVertical: 16 },
  skipText: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
})
