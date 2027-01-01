// RA-67 / RA-68: one calendar with the runs I did and the races ahead. ?day= opens a day (from the countdown on Home).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated'
import { DayCard, itemOf, RaceRow, type Item } from '../../src/components/RaceCard'
import { InviteCard } from '../../src/components/RaceInvite'
import { RollingNumber } from '../../src/components/Rolling'
import { RunCard } from '../../src/components/RunCard'
import { Segmented } from '../../src/components/Segmented'
import { WallCalendar, type Look } from '../../src/components/WallCalendar'
import { groupName, groupOf, GROUPS, inGroup, inWords, month, monthList, monthOf, top, type Cell, type Group, type Shown } from '../../src/races/races'
import { names } from '../../src/friends/friends'
import { useUnits } from '../../src/store/useProfileStore'
import { useInvited, useMine, useRaceStore } from '../../src/store/useRaceStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore } from '../../src/store/useRunTypeStore'
import { fmtDateFull, fmtDistance, MONTHS } from '../../src/utils/format'
import { TURN_MS } from '../../src/utils/motion'
import { isoDate } from '../../src/utils/profile'
import { font, palette, runTypeColor, runTypeInk, shape } from '../../src/utils/tokens'
import { distIn, regionOf } from '../../src/utils/units'

const REGION = (() => { try { return regionOf(Intl.DateTimeFormat().resolvedOptions().locale) } catch { return null } })()
type Filter = 'all' | 'here' | 'mine'
const NONE: never[] = []
const SHEET_OUT = 380                                    // the sheet has gone down
const MOVE = LinearTransition.duration(320)              // a row makes room for a new one
const arrive = FadeInDown.springify().damping(17).stiffness(170)

export default function Calendar() {
  const router = useRouter()
  const { day } = useLocalSearchParams<{ day?: string }>()
  const runs = useRunStore(s => s.runs), typeMap = useRunTypeStore(s => s.typeMap)
  const races = useRaceStore(s => s.races), all = useMine(), everyInvite = useInvited(), fresh = useRaceStore(s => s.fresh)
  const [group, setGroup] = useState<Group | null>(null)   // the distance filter: for every race here, mine too; never for runs
  const own = useMemo(() => all.filter(m => m.row.id !== fresh && inGroup(group, m.race, m.row.distance_km)), [all, fresh, group])   // one just added waits until its month is there
  const added = useMemo(() => everyInvite.filter(i => inGroup(group, i.race, i.km)), [everyInvite, group])
  useFocusEffect(useCallback(() => { useRaceStore.getState().loadHome() }, []))
  const { dist: unit, weekStart } = useUnits()
  const today = isoDate(new Date())
  const first = day && /^\d{4}-\d\d-\d\d$/.test(day) ? day : null
  const [ym, setYm] = useState(monthOf(first ?? today))
  const [turns, setTurns] = useState(0)          // the number on top rolls when the month changes
  const [picked, setPicked] = useState<string | null>(first)
  const [filter, setFilter] = useState<Filter>('all')

  const here = races.find(r => r.country === REGION)?.country_name   // no race there: no such choice
  const others = useMemo(() => (filter === 'mine' ? NONE : races.filter(r => (filter !== 'here' || r.country === REGION) && inGroup(group, r, null))), [races, filter, group])
  const shown = useMemo<Shown>(() => ({ races: others, mine: own, invited: added, runs, today, now: Date.now() }), [others, own, added, runs, today])
  const cells = useCallback((m: string) => month(m, shown, weekStart), [shown, weekStart])
  const [min, max] = useMemo(() => {   // from every race, not only those shown, so the switch never leaves a month out of reach
    const months = [today, ...runs.map(r => r.date), ...races.map(r => r.date), ...all.map(m => m.date), ...everyInvite.map(i => i.date)].map(monthOf).sort()
    return [months[0], months[months.length - 1]]
  }, [runs, races, all, everyInvite, today])

  /** The races of a day or month: mine always, the others from today on. Those friends added me to have their own card. */
  const items = useCallback((at: (date: string) => boolean) => {
    const taken = new Set([...own.map(m => m.race?.id), ...added.map(i => i.race?.id)])
    return [...own.filter(m => at(m.date)).map(m => itemOf(m.race, m)), ...others.filter(r => at(r.date) && r.date >= today && !r.cancelled && !taken.has(r.id)).map(r => itemOf(r, null))]
      .sort((a, b) => a.date.localeCompare(b.date) || Number(!!b.mine) - Number(!!a.mine))
  }, [own, others, added, today])

  const look = useCallback((c: Cell): Look | null => {
    const t = c.tile
    if (!t) return null
    if (t.kind === 'run') {
      const type = t.typeId ? typeMap[t.typeId] : undefined, km = distIn(t.km, unit)
      return { text: km < 9.95 ? km.toFixed(1).replace(/\.0$/, '') : String(Math.round(km)), fill: type ? runTypeColor(type.hue) : palette.inkQuaternary, ink: type ? runTypeInk(type.hue) : palette.ink }
    }
    if (t.kind === 'race') return { text: t.code, fill: palette.fill, ink: palette.ink }
    if (t.kind === 'mine' && t.signed) return { text: t.code, fill: palette.runningStrong, ink: palette.onRunning }
    return { text: t.code, fill: null, ink: palette.runningStrong, line: palette.runningStrong, dot: t.kind === 'invited' }
  }, [typeMap, unit])
  const say = useCallback((c: Cell) => {
    const what = items(d => d === c.date).map(i => [i.name, i.mine && (i.mine.row.status === 'signed' ? 'signed up' : 'interested')].filter(Boolean).join(', '))
    const asked = added.filter(i => i.date === c.date).map(i => `${names(i.people)} added you to ${i.name}`)
    return [fmtDateFull(c.date), c.date === today && 'today', c.tile?.kind === 'run' && `ran ${fmtDistance(c.tile.km, unit)}`, ...asked, ...what].filter(Boolean).join(', ')
  }, [items, added, unit, today])

  const [landed, setLanded] = useState<{ id: string; date: string } | null>(null)   // the one that springs in
  const to = (m: string) => { setYm(m); setTurns(n => n + 1); setPicked(null); setLanded(null) }

  // A race was added in the sheet: the sheet goes down, its month turns up, then its tile and its row appear.
  const freshDate = all.find(m => m.row.id === fresh)?.date
  useEffect(() => {
    if (!fresh || !freshDate) return
    const m = monthOf(freshDate), turns = m !== ym
    setGroup(null)   // it must not be filtered away
    const first = setTimeout(() => { if (turns) to(m); else setPicked(null) }, SHEET_OUT)
    const then = setTimeout(() => { setLanded({ id: fresh, date: freshDate }); useRaceStore.setState({ fresh: null }) }, SHEET_OUT + (turns ? TURN_MS + 100 : 60))
    return () => { clearTimeout(first); clearTimeout(then); useRaceStore.setState({ fresh: null }) }   // also when the calendar is left meanwhile
  }, [fresh, freshDate])
  const open = (i: Item) => {
    const km = group && i.race?.distances.find(d => groupOf(d.km) === group)?.km
    router.push({ pathname: '/race/[id]', params: { id: i.race?.id ?? i.key, ...(km ? { km: String(km) } : {}) } })   // opens on the distance looked for
  }
  const onPick = useCallback((d: string) => { setLanded(null); setPicked(p => (p === d ? null : d)) }, [])
  const head = top(ym, { ...shown, mine: all, now: Date.now() }), monthName = MONTHS[Number(ym.slice(5)) - 1]
  const [big, line] = head.kind === 'km' ? [fmtDistance(head.km, unit), `${head.runs} ${head.runs === 1 ? 'run' : 'runs'} in ${monthName}`]
    : head.kind === 'left' ? [inWords(head.left).split(' ')[0], `${inWords(head.left).split(' ')[1]} to ${head.name}`]
    : [String(head.n), `${head.n === 1 ? 'race' : 'races'} in ${monthName}`]

  const inView = (d: string) => (picked ? d === picked : monthOf(d) === ym)
  const asked = added.filter(i => inView(i.date)), list = items(inView), ran = runs.filter(r => inView(r.date))
  const results = filter === 'mine' && !picked ? own.filter(m => m.row.run_id && runs.some(r => r.id === m.row.run_id)).reverse() : NONE

  const months = useMemo(() => monthList(min, max, monthOf(today)), [min, max, today])
  const goTo = (m: string) => (   // one page turns, however far it is
    <Stack.Toolbar.MenuAction key={m} isOn={m === ym} onPress={() => { if (m !== ym) to(m) }}>{`${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`}</Stack.Toolbar.MenuAction>
  )
  const label = group && groupName(group, unit)
  const after = group && !picked ? [...own, ...others.filter(r => !r.cancelled)].map(r => r.date).filter(d => d >= today && monthOf(d) > ym).sort()[0] : undefined

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button onPress={() => { if (ym !== monthOf(today)) to(monthOf(today)); else setPicked(null) }}>Today</Stack.Toolbar.Button>
        <Stack.Toolbar.Menu icon="calendar" accessibilityLabel="Go to month">
          {months.ahead.map(goTo)}
          {months.past.map(y => <Stack.Toolbar.Menu key={y.year} title={`Past months of ${y.year}`}>{y.months.map(goTo)}</Stack.Toolbar.Menu>)}
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Button icon="plus" accessibilityLabel="Add a race" onPress={() => router.push({ pathname: '/calendar/race', params: picked ? { date: picked } : {} })} />
      </Stack.Toolbar>
      <ScrollView style={shape.screen} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={shape.content}>
        <View style={s.top}>
          <RollingNumber roll={turns} style={s.big} text={big} />
          <Text style={[font.support, s.middle]}>{line}</Text>
          {head.kind !== 'km' && head.ran && <Text style={[font.caption, s.middle]}>{fmtDistance(head.ran.km, unit)} in {head.ran.runs} {head.ran.runs === 1 ? 'run' : 'runs'} so far this month</Text>}
        </View>

        <WallCalendar ym={ym} min={min} max={max} onMonth={to} cells={cells} look={look} say={say} weekStart={weekStart} today={today} picked={picked} pop={landed?.date ?? null} onPick={onPick} />

        <Segmented options={[{ key: 'all', label: 'All races' }, ...(here ? [{ key: 'here' as const, label: here }] : []), { key: 'mine', label: 'Mine' }]} value={filter} onChange={setFilter} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bleed} contentContainerStyle={s.pills}>
          {[null, ...GROUPS].map(g => (
            <TouchableOpacity key={g ?? 'all'} style={[s.pill, g === group && s.pillOn]} hitSlop={4} onPress={() => { setGroup(g); setLanded(null) }} accessibilityRole="button" accessibilityState={{ selected: g === group }}>
              <Text style={[s.pillText, g === group && { color: palette.onRunning }]}>{g ? groupName(g, unit) : 'Any distance'}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={s.title}>
          <Text style={font.section} accessibilityRole="header">{picked ? fmtDateFull(picked) : `Races and runs in ${monthName}`}</Text>
          {picked && <TouchableOpacity hitSlop={12} onPress={() => setPicked(null)} accessibilityRole="button"><Text style={font.link}>Whole month</Text></TouchableOpacity>}
        </View>
        {asked.map(i => <InviteCard key={i.entry} item={i} />)}
        {list.map((i, n) => (
          <Animated.View key={i.race?.id ?? i.key} layout={MOVE} entering={i.key === landed?.id ? arrive : undefined}>
            {picked ? <DayCard item={i} onPress={() => open(i)} /> : <RaceRow item={i} first={n === 0} last={n === list.length - 1} only={group} onPress={() => open(i)} />}
          </Animated.View>
        ))}
        {ran.map(r => <Animated.View key={r.id} layout={MOVE}><RunCard run={r} unit={unit} /></Animated.View>)}
        {asked.length + list.length + ran.length === 0 && <Text style={font.support}>{label ? `No race for "${label}" ${picked ? 'on this day' : 'this month'}.` : picked ? 'Nothing on this day.' : filter === 'mine' ? 'None of your races or runs are in this month.' : 'No races or runs this month.'}</Text>}
        {after && list.length + asked.length === 0 && <TouchableOpacity hitSlop={12} onPress={() => to(monthOf(after))} accessibilityRole="button"><Text style={font.link}>Next one: {fmtDateFull(after)}</Text></TouchableOpacity>}

        {results.length > 0 && <Text style={[font.section, { marginTop: 12 }]} accessibilityRole="header">Results</Text>}
        {results.map((m, n) => <RaceRow key={m.row.id} item={itemOf(m.race, m)} first={n === 0} last={n === results.length - 1} full onPress={() => open(itemOf(m.race, m))} />)}
      </ScrollView>
    </>
  )
}

const s = StyleSheet.create({
  top:    { alignItems: 'center', gap: 2, paddingTop: 8 },
  big:    { ...font.hero, fontSize: 44 },
  middle: { textAlign: 'center' },
  bleed:  { marginHorizontal: -16 },
  pills:  { gap: 8, paddingHorizontal: 16 },
  pill:   { backgroundColor: palette.fill, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 },
  pillOn: { backgroundColor: palette.runningStrong },
  pillText: { ...font.support, fontWeight: '600', color: palette.ink },
  title:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 4 },
})
