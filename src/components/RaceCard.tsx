// RA-67: a race in the calendar. RaceRow = in the list of a month, its day in a circle on a line; DayCard = on its day. Both open the race page (app/race/[id].tsx), which shares the small parts here.
import { ActionSheetIOS, Alert, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg'
import { left, moment } from '../races/countdown'
import { creditOf, distName, groupOf, guessRun, inWords, skyOf, type Dist, type Group, type Mine, type Race, type Status } from '../races/races'
import { useUnits } from '../store/useProfileStore'
import { useRaceStore } from '../store/useRaceStore'
import { useRunStore } from '../store/useRunStore'
import { fmtDateFull, fmtDistance, fmtMMSS, MONTHS } from '../utils/format'
import { tapFeel } from '../utils/haptics'
import { buttons, font, listDigits, palette, shape, skies } from '../utils/tokens'
import { Answers, Big } from './Answers'
import { RacePicture } from './RacePicture'

/** race: from the list; mine: set when it is one of mine (race is null when added by hand). */
export interface Item { key: string; race: Race | null; mine: Mine | null; name: string; date: string }
export const itemOf = (race: Race | null, mine: Mine | null): Item => ({ key: mine?.row.id ?? race!.id, race, mine, name: mine?.name ?? race!.name, date: mine?.date ?? race!.date })

export const placeOf = ({ race, mine }: Item) => [race?.city ?? mine?.city, race?.country_name].filter(Boolean).join(', ')
const kms = ({ race, mine }: Item) => race ? race.distances.map(d => d.km) : mine?.row.distance_km ? [mine.row.distance_km] : []

function Tag({ mine }: { mine: Mine }) {
  const { dist } = useUnits()
  const signed = mine.row.status === 'signed', km = mine.row.distance_km
  return (
    <View style={[s.tag, signed && s.tagOn]}>
      <Text style={[s.tagText, signed && { color: palette.onRunning }]}>{[signed ? 'Signed up' : 'Interested', signed && km && distName(km, dist)].filter(Boolean).join(' · ')}</Text>
    </View>
  )
}

/** What is not as usual with this race. */
export const note = ({ race }: Item) => (race?.cancelled ? 'Cancelled' : race && !race.confirmed ? 'Date not confirmed yet' : null)

/** first / last: the line between the circles starts and ends there. full = the list goes over years, so the whole date is written. only = the filter: just those distances, with their start. */
export function RaceRow({ item, first, last, full, only, onPress }: { item: Item; first: boolean; last: boolean; full?: boolean; only?: Group | null; onPress: () => void }) {
  const { dist } = useUnits(), extra = note(item), row = item.mine?.row
  const signed = row?.status === 'signed', ink = signed ? palette.onRunning : item.mine ? palette.runningStrong : palette.ink
  const some = only && item.race?.distances.filter(d => groupOf(d.km) === only).map(d => [distName(d.km, dist), d.start].filter(Boolean).join(' at ')).join(' · ')
  const run = useRunStore(x => (row?.run_id ? x.runs.find(r => r.id === row.run_id) : undefined))
  return (
    <TouchableOpacity style={s.line} activeOpacity={0.7} onPress={onPress} accessibilityRole="button">
      <View style={s.when}>
        <View style={[s.thread, first && { top: '50%' }, last && { bottom: '50%' }]} />
        <View style={[s.circle, signed ? s.circleOn : item.mine && s.circleMine]}>
          <Text style={[s.month, { color: ink }]} maxFontSizeMultiplier={1.1}>{MONTHS[Number(item.date.slice(5, 7)) - 1].slice(0, 3)}</Text>
          <Text style={[s.dayNo, { color: ink }]} maxFontSizeMultiplier={1.1}>{Number(item.date.slice(8))}</Text>
        </View>
      </View>
      <View style={s.row}>
      <View style={s.fill}>
        <Text style={font.bodyStrong} numberOfLines={2}>{item.name}</Text>
        {(full || !!placeOf(item)) && <Text style={font.support}>{[full && fmtDateFull(item.date), placeOf(item)].filter(Boolean).join(' · ')}</Text>}
        {some ? <Text style={[font.caption, listDigits]}>{some}</Text> : null}
        {item.mine ? <Tag mine={item.mine} /> : !only && kms(item).length > 0 && <Text style={[font.caption, listDigits]} numberOfLines={1}>{kms(item).map(k => distName(k, dist)).join(' · ')}</Text>}
        {run && <Text style={font.bodyStrong}>{fmtMMSS(run.timeSec)}{row?.target_sec ? <Text style={font.caption}>  Target {fmtMMSS(row.target_sec)}</Text> : null}</Text>}
        {extra && <Text style={font.caption}>{extra}</Text>}
      </View>
      <RacePicture race={item.race} code={item.mine?.code ?? item.race!.code} width={64} height={64} />
      </View>
    </TouchableOpacity>
  )
}

/** On its day in the calendar: the city, the name, and how long until then. */
export function DayCard({ item, onPress }: { item: Item; onPress: () => void }) {
  const { race, mine } = item, extra = note(item)
  const start = mine ? mine.start : race!.distances[0]?.start ?? null
  const l = left(moment(item.date, start, race?.tz ?? null), Date.now()), [n, unit] = l ? inWords(l).split(' ') : []
  const { ground } = skies[skyOf(start)]
  return (
    <TouchableOpacity style={s.day} activeOpacity={0.85} onPress={onPress} accessibilityRole="button" accessibilityLabel={[item.name, placeOf(item), l && inWords(l), extra].filter(Boolean).join(', ')}>
      <View style={StyleSheet.absoluteFill}><RacePicture race={race} code={mine?.code ?? race!.code} height={DAY_H} /></View>
      <Shade id={`day-${item.key}`} color={ground} from={1} to={0} across />
      <View style={s.dayText}>
        <Text style={[font.section, s.white]} numberOfLines={2}>{item.name}</Text>
        <Text style={[font.support, s.white]} numberOfLines={1}>{placeOf(item)}</Text>
        {(mine || extra) && <Text style={[font.caption, s.white, { fontWeight: '600' }]}>{extra ?? (mine!.row.status === 'signed' ? 'Signed up' : 'Interested')}</Text>}
        <View style={{ flex: 1 }} />
        {l && <Text style={[font.hero, s.white]}>{n} <Text style={[font.support, s.white]}>{unit}</Text></Text>}
      </View>
    </TouchableOpacity>
  )
}
const DAY_H = 156

/** One colour fading over a picture: downwards, or across from the left. The first quarter keeps its strength when across, for the text. end = where (0–1) it reaches `to` on the way down. */
export const Shade = ({ id, color, from, to, across, end = 1, height }: { id: string; color: string; from: number; to: number; across?: boolean; end?: number; height?: number }) => (
  <Svg style={StyleSheet.absoluteFill} width="100%" height={height ?? '100%'}>
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2={across ? '1' : '0'} y2={across ? '0' : '1'}>
        <Stop offset={across ? 0.3 : 0} stopColor={color} stopOpacity={from} /><Stop offset={across ? 0.9 : end} stopColor={color} stopOpacity={to} />
      </LinearGradient>
    </Defs>
    <Rect width="100%" height="100%" fill={`url(#${id})`} />
  </Svg>
)

export function Credit({ credit }: { credit: string }) {
  const { text, url } = creditOf(credit)
  return <Text style={s.credit} accessibilityRole={url ? 'link' : undefined} onPress={url ? () => Linking.openURL(url).catch(() => {}) : undefined}>Photo: {text} (cropped)</Text>
}

/** After the race: its run and time, "is this it?", or a run to choose. */
export function Result({ item, mine }: { item: Pick<Item, 'date'>; mine: Mine }) {
  const router = useRouter()
  const runs = useRunStore(s => s.runs)
  const { dist } = useUnits()
  const { update } = useRaceStore.getState()
  const id = mine.row.id, run = runs.find(r => r.id === mine.row.run_id), guess = guessRun(mine, runs, Date.now())
  if (mine.row.status !== 'signed') return null
  if (run) return (
    <TouchableOpacity style={s.result} onPress={() => router.push(`/run/${run.id}`)} accessibilityRole="button">
      <Text style={font.number}>{fmtMMSS(run.timeSec)}</Text>
      <Text style={font.link}>See run</Text>
    </TouchableOpacity>
  )
  if (guess) return (
    <>
      <Text style={[font.support, { marginTop: 6 }]}>Is this your race? {guess.name}, {fmtDistance(guess.distanceKm, dist)} in {fmtMMSS(guess.timeSec)}</Text>
      <View style={s.actions}>
        <Primary label="Yes, this one" onPress={() => { update(id, { run_id: guess.id }); tapFeel() }} />
        <Link label="Not this one" onPress={() => update(id, { no_run: true })} />
      </View>
    </>
  )
  const pick = () => {
    const day = runs.filter(r => r.date === item.date)
    if (!day.length) return Alert.alert('No run on this day', 'Runs from Apple Health on the day of the race show up here.')
    ActionSheetIOS.showActionSheetWithOptions({ options: [...day.map(r => `${r.name} · ${fmtDistance(r.distanceKm, dist)}`), 'Cancel'], cancelButtonIndex: day.length, title: 'Which run was the race?' },
      i => { if (day[i]) update(id, { run_id: day[i].id }) })
  }
  return <View style={s.links}><Link label="Choose run" onPress={pick} /></View>
}

/** Interested | Signed up. The page decides what a tap on the chosen one does: it takes the race off. */
export function StatusPair({ status, onTap }: { status: Status | undefined; onTap: (s: Status) => void }) {
  const on = (x: Status) => status === x
  return (
    <Answers>
      <Big look={on('interested') ? 'tint' : 'card'} icon={on('interested') ? 'star.fill' : 'star'} label="Interested" selected={on('interested')}
        hint={on('interested') ? 'Takes it off my races' : undefined} onPress={() => onTap('interested')} />
      <Big look={on('signed') ? 'main' : 'card'} icon="checkmark" label="Signed up" selected={on('signed')}
        hint={on('signed') ? 'Takes it off my races' : undefined} onPress={() => onTap('signed')} />
    </Answers>
  )
}

/** One button per distance of a race. */
export function DistancePick({ list, value, onPick }: { list: readonly Dist[]; value: number | null; onPick: (km: number) => void }) {
  const { dist } = useUnits()
  return (
    <View style={s.pills}>
      {list.map(d => (
        <TouchableOpacity key={d.km} style={[s.pill, d.km === value && s.pillOn]} hitSlop={2} onPress={() => onPick(d.km)} accessibilityRole="button" accessibilityState={{ selected: d.km === value }}>
          <Text style={[s.pillText, d.km === value && { color: palette.onRunning }]}>{distName(d.km, dist)}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

export const Primary = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <TouchableOpacity style={buttons.primary} hitSlop={4} onPress={onPress} accessibilityRole="button"><Text style={buttons.primaryText}>{label}</Text></TouchableOpacity>
)
export const Link = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <TouchableOpacity style={buttons.link} hitSlop={8} onPress={onPress} accessibilityRole="button"><Text style={buttons.linkText}>{label}</Text></TouchableOpacity>
)

const s = StyleSheet.create({
  fill:    { flex: 1, gap: 2 },
  line:    { flexDirection: 'row', gap: 10 },
  when:    { width: 46, justifyContent: 'center' },
  thread:  { position: 'absolute', left: 22, width: 2, top: -6, bottom: -6, backgroundColor: palette.fill },   // 6 = half the gap of the list
  circle:  { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.fill },
  circleOn:   { backgroundColor: palette.runningStrong },
  circleMine: { backgroundColor: palette.card, borderWidth: 1.5, borderColor: palette.runningStrong },
  month:   { ...font.chart, fontWeight: '600', lineHeight: 13 },
  dayNo:   { ...font.bodyStrong, lineHeight: 20 },
  row:     { ...shape.card, flex: 1, padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' },
  tag:     { alignSelf: 'flex-start', marginTop: 4, borderRadius: 8, borderWidth: 1.5, borderColor: palette.runningStrong, paddingHorizontal: 8, paddingVertical: 2 },
  tagOn:   { backgroundColor: palette.runningStrong },
  tagText: { ...font.caption, fontWeight: '600', color: palette.runningStrong },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 10 },
  links:   { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginTop: 6 },
  pills:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill:    { backgroundColor: palette.fill, borderRadius: 20, paddingHorizontal: 16, minHeight: 40, justifyContent: 'center' },
  pillOn:  { backgroundColor: palette.runningStrong },
  pillText:{ ...font.support, fontWeight: '600', color: palette.ink },
  result:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  day:     { height: DAY_H, borderRadius: 24, overflow: 'hidden' },
  dayText: { flex: 1, padding: 16, paddingRight: 110 },
  white:   { color: palette.onRunning },
  credit:  { ...font.chart, marginTop: 6 },
})
