// RA-67 / RA-68: one calendar with the runs I did and the races ahead. ?day= opens a day (from the countdown on Home).
import { useCallback, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { DayCard, itemOf, RaceRow, type Item } from '../../src/components/RaceCard'
import { InviteCard } from '../../src/components/RaceInvite'
import { RollingNumber } from '../../src/components/Rolling'
import { RunCard } from '../../src/components/RunCard'
import { Segmented } from '../../src/components/Segmented'
import { WallCalendar, type Look } from '../../src/components/WallCalendar'
import { inWords, month, monthOf, top, type Cell, type Shown } from '../../src/races/races'
import { names } from '../../src/friends/friends'
import { useUnits } from '../../src/store/useProfileStore'
import { useInvited, useMine, useRaceStore } from '../../src/store/useRaceStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useRunTypeStore } from '../../src/store/useRunTypeStore'
import { fmtDateFull, fmtDistance, MONTHS } from '../../src/utils/format'
import { isoDate } from '../../src/utils/profile'
import { font, palette, runTypeColor, runTypeInk, shape } from '../../src/utils/tokens'
import { distIn, regionOf } from '../../src/utils/units'

const REGION = (() => { try { return regionOf(Intl.DateTimeFormat().resolvedOptions().locale) } catch { return null } })()
type Filter = 'all' | 'here' | 'mine'
const NONE: never[] = []

export default function Calendar() {
  const router = useRouter()
  const { day } = useLocalSearchParams<{ day?: string }>()
  const runs = useRunStore(s => s.runs), typeMap = useRunTypeStore(s => s.typeMap)
  const races = useRaceStore(s => s.races), own = useMine(), added = useInvited()
  useFocusEffect(useCallback(() => { useRaceStore.getState().loadHome() }, []))
  const { dist: unit, weekStart } = useUnits()
  const today = isoDate(new Date())
  const first = day && /^\d{4}-\d\d-\d\d$/.test(day) ? day : null
  const [ym, setYm] = useState(monthOf(first ?? today))
  const [turns, setTurns] = useState(0)          // the number on top rolls when the month changes
  const [picked, setPicked] = useState<string | null>(first)
  const [filter, setFilter] = useState<Filter>('all')

  const here = races.find(r => r.country === REGION)?.country_name   // no race there: no such choice
  const others = useMemo(() => (filter === 'mine' ? NONE : filter === 'here' ? races.filter(r => r.country === REGION) : races), [races, filter])
  const shown = useMemo<Shown>(() => ({ races: others, mine: own, invited: added, runs, today, now: Date.now() }), [others, own, added, runs, today])
  const cells = useCallback((m: string) => month(m, shown, weekStart), [shown, weekStart])
  const [min, max] = useMemo(() => {   // from every race, not only those shown, so the switch never leaves a month out of reach
    const all = [today, ...runs.map(r => r.date), ...races.map(r => r.date), ...own.map(m => m.date), ...added.map(i => i.date)].map(monthOf).sort()
    return [all[0], all[all.length - 1]]
  }, [runs, races, own, added, today])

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

  const to = (m: string) => { setYm(m); setTurns(n => n + 1); setPicked(null) }
  const open = (i: Item) => router.push(`/race/${i.race?.id ?? i.key}`)
  const onPick = useCallback((d: string) => setPicked(p => (p === d ? null : d)), [])
  const head = top(ym, shown), monthName = MONTHS[Number(ym.slice(5)) - 1]
  const [big, line] = head.kind === 'km' ? [fmtDistance(head.km, unit), `${head.runs} ${head.runs === 1 ? 'run' : 'runs'} in ${monthName}`]
    : head.kind === 'left' ? [inWords(head.left).split(' ')[0], `${inWords(head.left).split(' ')[1]} to ${head.name}`]
    : [String(head.n), `${head.n === 1 ? 'race' : 'races'} in ${monthName}`]

  const inView = (d: string) => (picked ? d === picked : monthOf(d) === ym)
  const asked = added.filter(i => inView(i.date)), list = items(inView), ran = runs.filter(r => inView(r.date))
  const results = filter === 'mine' && !picked ? own.filter(m => m.row.run_id && runs.some(r => r.id === m.row.run_id)).reverse() : NONE

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button onPress={() => { if (ym !== monthOf(today)) to(monthOf(today)); else setPicked(null) }}>Today</Stack.Toolbar.Button>
        <Stack.Toolbar.Button icon="plus" accessibilityLabel="Add a race" onPress={() => router.push({ pathname: '/calendar/race', params: picked ? { date: picked } : {} })} />
      </Stack.Toolbar>
      <ScrollView style={shape.screen} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={shape.content}>
        <View style={s.top}>
          <RollingNumber roll={turns} style={s.big} text={big} />
          <Text style={[font.support, s.middle]}>{line}</Text>
        </View>

        <WallCalendar ym={ym} min={min} max={max} onMonth={to} cells={cells} look={look} say={say} weekStart={weekStart} today={today} picked={picked} onPick={onPick} />

        <Segmented options={[{ key: 'all', label: 'All races' }, ...(here ? [{ key: 'here' as const, label: here }] : []), { key: 'mine', label: 'Mine' }]} value={filter} onChange={setFilter} />

        <View style={s.title}>
          <Text style={font.section} accessibilityRole="header">{picked ? fmtDateFull(picked) : `Races and runs in ${monthName}`}</Text>
          {picked && <TouchableOpacity hitSlop={12} onPress={() => setPicked(null)} accessibilityRole="button"><Text style={font.link}>Whole month</Text></TouchableOpacity>}
        </View>
        {asked.map(i => <InviteCard key={i.entry} item={i} />)}
        {list.map(i => { const Card = picked ? DayCard : RaceRow; return <Card key={i.race?.id ?? i.key} item={i} onPress={() => open(i)} /> })}
        {ran.map(r => <RunCard key={r.id} run={r} unit={unit} />)}
        {asked.length + list.length + ran.length === 0 && <Text style={font.support}>{picked ? 'Nothing on this day.' : filter === 'mine' ? 'None of your races or runs are in this month.' : 'No races or runs this month.'}</Text>}

        {results.length > 0 && <Text style={[font.section, { marginTop: 12 }]} accessibilityRole="header">Results</Text>}
        {results.map(m => <RaceRow key={m.row.id} item={itemOf(m.race, m)} onPress={() => open(itemOf(m.race, m))} />)}
      </ScrollView>
    </>
  )
}

const s = StyleSheet.create({
  top:    { alignItems: 'center', gap: 2, paddingTop: 8 },
  big:    { ...font.hero, fontSize: 44 },
  middle: { textAlign: 'center' },
  title:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 4 },
})
