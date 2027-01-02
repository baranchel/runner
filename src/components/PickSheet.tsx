// RA-53: the sheet where a run to compare with is chosen: one of my own (children), or People → one of their runs.
import { useEffect, useState, type ReactNode } from 'react'
import { FlatList, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Theirs } from '../compare/theirs'
import { feedKey, inFeed, type FeedItem, type Person } from '../friends/friends'
import { useRunsOf } from '../friends/useRunsOf'
import { theirPicture } from '../routes/picture'
import { asLine } from '../routes/timed'
import { RunSourceProvider, useTraineeSource } from '../run/RunSource'
import { useCoachStore } from '../store/useCoachStore'
import { useFriendsStore } from '../store/useFriendsStore'
import { useUnits } from '../store/useProfileStore'
import { firstName } from '../utils/compare'
import { fmtDate, fmtDistance, fmtMMSS, fmtPace } from '../utils/format'
import { font, palette, runTypeColor, shape } from '../utils/tokens'
import { Icon } from './Icon'
import { Face, PeopleBones } from './Person'
import { RouteMap } from './RouteMap'
import { ROW_LIST, RunCardBones } from './RunCard'
import { RunPickerList } from './RunPickerList'
import { Segmented } from './Segmented'
import { Skeleton } from './Skeleton'
import { Treadmill } from './Treadmill'
import { Group, Row } from './ui'

type Side = 'mine' | 'people'
/** Only who they are: a full reload would also set the Friends feed back to its first page. */
const loadPeople = () => { useFriendsStore.getState().loadHome(); useCoachStore.getState().loadHome() }
type Who = { person: Person; from: Theirs['from'] }
const SIDES = [{ key: 'mine', label: 'My runs' }, { key: 'people', label: 'People' }] as const

/** children = my runs. onTheirs left out = only my runs. near = the distance to find close runs for. */
export const PickSheet = ({ visible, ...rest }: SheetProps & { visible: boolean }) => (
  <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={rest.onClose}><Sheet {...rest} /></Modal>
)

interface SheetProps { title: string; start?: Side; near?: number; onTheirs?: (x: Theirs) => void; onClose: () => void; children: ReactNode }
// inside the Modal, which drops it after closing: every opening starts fresh
function Sheet({ title, start = 'mine', near, onTheirs, onClose, children }: SheetProps) {
  const [side, setSide] = useState<Side>(start)
  const [who, setWho] = useState<Who | null>(null)
  // both lists are here and empty: nobody to choose
  const noFriends = useFriendsStore(s => s.home?.friends.length === 0), noTrainees = useCoachStore(s => s.home?.trainees.length === 0)
  const nobody = noFriends && noTrainees
  const people = !!onTheirs && !nobody && side === 'people'   // nobody: no switch either, so never stuck on People

  return (
    <View style={shape.screen}>
      <View style={s.header}>
        {people && who && (
          <TouchableOpacity style={s.back} onPress={() => setWho(null)} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back to people">
            <Icon name="chevron.left" size={17} color={palette.runningStrong} weight="semibold" />
          </TouchableOpacity>
        )}
        <Text style={s.title} numberOfLines={1} accessibilityRole="header">{people && who ? `${firstName(who.person)}'s runs` : title}</Text>
        <TouchableOpacity onPress={onClose} hitSlop={14} accessibilityRole="button" accessibilityLabel="Close">
          <Icon name="xmark" size={17} color={palette.inkSecondary} weight="semibold" />
        </TouchableOpacity>
      </View>
      {onTheirs && !nobody && !(people && who) && <View style={s.switch}><Segmented options={SIDES} value={side} onChange={setSide} /></View>}
      {!people ? children
        : !who ? <People onPick={setWho} />
        : who.from === 'friend' ? <FriendRuns person={who.person} onPick={id => onTheirs({ owner: who.person.id, from: 'friend', id })} />
        : <TraineeRuns person={who.person} near={near} onPick={id => onTheirs({ owner: who.person.id, from: 'trainee', id })} />}
    </View>
  )
}

/** From someone else's run: pick one of mine, then the comparison opens. */
export function PickMine({ visible, theirs, km, onClose }: { visible: boolean; theirs: Theirs; km: number; onClose: () => void }) {
  const router = useRouter()
  return (
    <PickSheet visible={visible} title="Pick your run" onClose={onClose}>
      <MyRuns near={km} onPick={id => {
        onClose()
        router.push({ pathname: '/compare/result', params: { a: id, b: theirs.id, owner: theirs.owner, from: theirs.from } })
      }} />
    </PickSheet>
  )
}

/** Always my own runs: a trainee's run screen has their runs as its source. */
export const MyRuns = ({ near, disabledIds, onPick }: { near?: number; disabledIds?: string[]; onPick: (id: string) => void }) => (
  <RunSourceProvider value={null}><RunPickerList near={near} disabledIds={disabledIds} onPressRun={r => onPick(r.id)} /></RunSourceProvider>
)

function People({ onPick }: { onPick: (w: Who) => void }) {
  const home = useFriendsStore(s => s.home), homeFailed = useFriendsStore(s => s.homeFailed)
  const coach = useCoachStore(s => s.home), coachFailed = useCoachStore(s => s.failed)
  useEffect(loadPeople, [])
  const friends = inFeed(home?.friends ?? []).map(l => l.person), trainees = coach?.trainees ?? []   // who is both is only under Trainees
  const waiting = (!home && !homeFailed) || (!coach && !coachFailed)
  const group = (title: string, list: readonly Person[], from: Theirs['from']) => list.length > 0 && (
    <Group title={title} inset={68}>
      {list.map(p => <Row key={p.id} label={p.name} left={<Face name={p.name} photo={p.photo} />} chevron onPress={() => onPick({ person: p, from })} />)}
    </Group>
  )
  return (
    <ScrollView contentContainerStyle={s.people}>
      {group('Friends', friends, 'friend')}
      {group('Trainees', trainees, 'trainee')}
      {waiting && !friends.length && !trainees.length ? <Skeleton><PeopleBones n={3} title inset={68} row={s.person} /></Skeleton>
        : homeFailed || coachFailed ? <Retry text="Couldn't load everyone. Check your connection, then tap to try again." onPress={loadPeople} />
        : !waiting && !friends.length && !trainees.length && <Text style={s.note}>No friends or trainees yet.</Text>}
    </ScrollView>
  )
}

function FriendRuns({ person, onPick }: { person: Person; onPick: (id: string) => void }) {
  const { runs, failed, load, more } = useRunsOf(person.id)
  useEffect(() => { load() }, [person.id])
  if (!runs) return failed ? <Failed person={person} onPress={() => load()} /> : <RowBones />
  return (
    <FlatList
      {...ROW_LIST}
      data={runs}
      keyExtractor={feedKey}
      contentContainerStyle={s.list}
      ItemSeparatorComponent={Gap}
      onEndReached={more}
      onEndReachedThreshold={0.5}
      renderItem={({ item }) => <FriendRow item={item} onPress={() => onPick(item.id)} />}
      ListEmptyComponent={<Text style={s.note}>No runs from {firstName(person)} to show yet.</Text>}
    />
  )
}

/** A friend's run as a row: what the feed sends, so no name and no workout. */
function FriendRow({ item, onPress }: { item: FeedItem; onPress: () => void }) {
  const { dist } = useUnits()
  const color = item.typeHue != null ? runTypeColor(item.typeHue) : palette.inkQuaternary
  const route = asLine(item.route)
  const stats = [fmtMMSS(item.timeSec), ...(item.distanceKm > 0 ? [fmtPace(item.timeSec / item.distanceKm, dist)] : [])]
  return (
    <TouchableOpacity style={s.row} activeOpacity={0.7} onPress={onPress} accessibilityRole="button">
      {route ? <RouteMap runId={theirPicture(item.owner, item.id)} route={route} color={item.typeHue != null ? color : palette.running} width={84} height={84} />
        : item.indoor && <Treadmill width={84} height={84} />}
      <View style={s.rowText}>
        <View style={s.line}>
          {item.typeName && <><View style={[s.dot, { backgroundColor: color }]} /><Text style={[font.caption, s.type]} numberOfLines={1}>{item.typeName}</Text></>}
          <Text style={font.caption}>{fmtDate(item.date)}</Text>
        </View>
        <Text style={font.bodyStrong}>{fmtDistance(item.distanceKm, dist)}</Text>
        <Text style={[font.support, { color: palette.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{stats.join('   ')}</Text>
      </View>
    </TouchableOpacity>
  )
}

function TraineeRuns({ person, near, onPick }: { person: Person; near?: number; onPick: (id: string) => void }) {
  const source = useTraineeSource(person.id)
  const gone = useCoachStore(s => s.trainees[person.id] === 'gone')
  const [failed, setFailed] = useState(false)
  const load = async () => { setFailed(false); setFailed(!(await useCoachStore.getState().loadTrainee(person.id))) }
  useEffect(() => { load() }, [person.id])
  if (gone) return <Text style={s.note}>{firstName(person)} isn't your trainee any more.</Text>
  if (!source) return failed ? <Failed person={person} onPress={load} /> : <RowBones />
  if (!source.runs.length) return <Text style={s.note}>No runs from {firstName(person)} to show yet.</Text>
  return <RunSourceProvider value={source}><RunPickerList near={near} filter={false} onPressRun={r => onPick(r.id)} /></RunSourceProvider>
}

const Gap = () => <View style={{ height: 10 }} />
const RowBones = () => <Skeleton style={s.bones}>{[0, 1, 2, 3, 4].map(i => <RunCardBones key={i} />)}</Skeleton>
const Retry = ({ text, onPress }: { text: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button"><Text style={s.note}>{text}</Text></TouchableOpacity>
)
const Failed = ({ person, onPress }: { person: Person; onPress: () => void }) => <Retry text={`Couldn't load ${firstName(person)}'s runs. Check your connection, then tap to try again.`} onPress={onPress} />

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 16 },
  back:   { paddingRight: 4 },
  title:  { ...font.bodyStrong, flex: 1 },
  switch: { paddingHorizontal: 16, paddingBottom: 12 },
  people: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32, gap: 20 },
  person: { paddingVertical: 10, paddingHorizontal: 16 },
  list:   { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  bones:  { paddingHorizontal: 16, paddingTop: 4, gap: 10 },
  note:   { ...font.support, textAlign: 'center', marginTop: 40, paddingHorizontal: 32 },
  row:    { ...shape.card, flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 },
  rowText: { flex: 1, gap: 4 },
  line:   { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot:    { width: 10, height: 10, borderRadius: 5 },
  type:   { flex: 1, color: palette.ink },
})
