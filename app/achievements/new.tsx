// RA-37 + RA-23: the full-screen moment. Reached targets first, one screen each; then the badges: 1–2 = one screen each,
// more = one summary. Opened by app/(tabs)/_layout.tsx.
import { useEffect, useState } from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { badgeOf } from '../../src/achievements/badges'
import type { Moment, NewsItem, TargetNews } from '../../src/achievements/news'
import { useAchievements, useNews } from '../../src/achievements/useAchievements'
import { momentText } from '../../src/achievements/words'
import { Badge } from '../../src/components/Badge'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useTargetStore } from '../../src/store/useTargetStore'
import { nameOf } from '../../src/targets/words'
import { fmtDate, fmtDistance } from '../../src/utils/format'
import { buttons, colors, fonts } from '../../src/utils/tokens'

type Step = { target: TargetNews } | { item: NewsItem } | { sum: Extract<Moment, { kind: 'sum' }> }
const stepsOf = (targets: TargetNews[], moment: Moment | null): Step[] => [
  ...targets.map(target => ({ target })),
  ...(moment?.kind === 'items' ? moment.items.map(item => ({ item })) : moment ? [{ sum: moment }] : []),
]

export default function NewAchievements() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const win = useWindowDimensions()
  const units = useUnits()
  const runs = useRunStore(s => s.runs)
  const targets = useTargetStore(s => s.targets)
  const { byKey } = useAchievements()
  const [steps] = useState(() => { const n = useNews.getState(); return stepsOf(n.targets, n.moment) })
  const [i, setI] = useState(0)
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'))
  // saved as seen once it is on screen, so a killed app doesn't show it twice
  useEffect(() => { if (steps.length) useNews.getState().opened(); else close() }, [])
  const step = steps[i]
  if (!step) return null

  const target = 'target' in step ? step.target : null, item = 'item' in step ? step.item : null, sum = 'sum' in step ? step.sum : null
  const goal = target && targets.find(t => t.id === target.id)
  const run = runs.find(r => r.id === (target ?? item ?? sum)?.runId)
  const badges = (item ? [item.key] : sum ? sum.keys.slice(0, 3) : []).flatMap(k => badgeOf(k) ?? [])
  const size = Math.min(win.width, win.height) * 0.5

  // replace, not push: a page opened above a full-screen modal stays hidden behind it
  const see = () => {
    const rest = steps.slice(i + 1)   // shown when the user is back on the tabs
    const items = rest.flatMap(x => ('item' in x ? [x.item] : [])), sums = rest.flatMap(x => ('sum' in x ? [x.sum] : []))
    if (rest.length) useNews.setState({
      targets: rest.flatMap(x => ('target' in x ? [x.target] : [])),
      moment: items.length ? { kind: 'items', items } : sums[0] ?? null,
    })
    if (target) router.replace('/targets')
    else if (item) router.replace(`/achievements/${item.key}`)
    else if (run) router.replace({ pathname: '/run/[id]', params: { id: run.id, to: 'achievements' } })
    else router.replace('/achievements')
  }
  const next = () => (i + 1 < steps.length ? setI(i + 1) : close())

  const title = target ? 'Target reached' : item ? `New ${item.kind === 'new' ? 'badge' : 'best'}: ${badges[0]?.name}` : `You earned ${sum?.count ?? 0} achievements`
  const button = target ? 'See your targets' : item ? (badges[0]?.family === 'total' ? 'See the badge' : 'See the podium') : run ? 'See them on the run' : 'See all achievements'

  return (
    <View style={[s.screen, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 }]}>
      <View style={s.mid}>
        <View style={s.fan}>
          {target && <Image source={require('../../assets/medal.png')} style={{ width: size, height: size }} />}
          {badges.map(b => <Badge key={b.key} badge={b} size={item ? size : size * 0.55} />)}
        </View>
        <Text style={s.title}>{title}</Text>
        {target && goal && <Text style={s.value}>{nameOf(goal, units.dist, goal.kind === 'run' ? undefined : target.from)}</Text>}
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
