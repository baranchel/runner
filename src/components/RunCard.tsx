import { memo } from 'react'
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { Link, useRouter } from 'expo-router'
import { useAchievements } from '../achievements/useAchievements'
import { useRunSource, useSourceRoute } from '../run/RunSource'
import type { RunAction } from '../run/useRunMenu'
import { useFriendsStore } from '../store/useFriendsStore'
import { labelRows } from '../subtypes/subtypes'
import { clock } from '../targets/words'
import type { Run } from '../types'
import { fmtDate, fmtDistance, fmtDuration, fmtPace } from '../utils/format'
import { font, listDigits, palette, runTypeColor, shape } from '../utils/tokens'
import { Badge, placeColor } from './Badge'
import { Icon } from './Icon'
import { RouteMap } from './RouteMap'
import { RunPhoto } from './RunPhoto'
import { Bone } from './Skeleton'
import { Treadmill } from './Treadmill'
import { Check } from './ui'

const MAP = 84

// The default keeps about 10 screens of rows ready on each side; with a map in every row that made opening slow.
export const ROW_LIST = { initialNumToRender: 7, maxToRenderPerBatch: 6, windowSize: 7 } as const

// Run row (Bar, 2026-12-18): street map · type and date / name / distance, time, pace and the best badge.
// checked: undefined = normal row; true/false = selection mode (a check circle on the map)
// memo: pass a stable onPress (it gets the run) from a list, so typing or ticking only redraws the rows that change.
export const RunCard = memo(function RunCard({ run, unit, checked, onPress, disabled, extra, isNew, menu }: {
  run: Run
  unit: 'km' | 'mi'
  checked?: boolean
  onPress?: (run: Run) => void
  disabled?: boolean
  extra?: string | null   // RA-35: matched metric the row doesn't show, e.g. "avg HR 152"
  isNew?: boolean         // RA-49: a trainee's run the coach hasn't seen (Tartan dot)
  menu?: readonly RunAction[]   // what holding the row offers; the row then opens the run by itself, without onPress
}) {
  const router = useRouter()
  const { typeMap, eff, readOnly, base, maps } = useRunSource()  // RA-49: own run or a trainee's
  const { route, picture, reading } = useSourceRoute(run.id)
  const kudos = useFriendsStore(s => (readOnly ? 0 : s.mine.kudos[run.id] ?? 0)), comments = useFriendsStore(s => (readOnly ? 0 : s.mine.comments[run.id] ?? 0))
  const treadmill = maps && !route && run.indoor === true  // RA-77
  const { fontScale } = useWindowDimensions()
  const type = run.typeId ? typeMap[run.typeId] : null
  const typeColor = type ? runTypeColor(type.hue) : palette.inkQuaternary
  const typeName = type?.name ?? 'Unclassified'
  const sub = labelRows(eff[run.id] ?? null, unit)  // RA-42
  const achievements = useAchievements()
  const won = readOnly ? [] : achievements.byRun[run.id] ?? []  // RA-37: best first; the user's own badges only
  const stats = (time: string) => [fmtDistance(run.distanceKm, unit), time, ...(run.distanceKm > 0 ? [fmtPace(run.timeSec / run.distanceKm, unit)] : [])]
  const quiet = checked ? { color: palette.ink } : null   // grey is too light on the tint of a ticked row

  // the map is the same for every row; the photo only when there can't be one, else a sign says that the run has one
  const photo = run.photo && !route && !treadmill && !reading ? run.photo : null
  const row = (
    <TouchableOpacity
      style={StyleSheet.flatten([s.card, checked && s.cardChecked, disabled && { opacity: 0.35 }])}
      activeOpacity={0.7}
      disabled={disabled}
      accessibilityLabel={[isNew && 'New', run.name, typeName, sub, fmtDate(run.date), treadmill && 'Treadmill', run.photo && 'Photo', ...stats(fmtDuration(run.timeSec)), extra, won.length > 0 && `${won.length} achievement${won.length > 1 ? 's' : ''}`, kudos > 0 && `${kudos} kudos`, comments > 0 && `${comments} comment${comments > 1 ? 's' : ''}`].filter(Boolean).join('. ')}
      accessibilityState={checked === undefined ? undefined : { selected: checked }}
      onPress={menu ? undefined : () => (onPress ? onPress(run) : router.push(`${base}/${run.id}`))}
    >
      {(maps || run.photo) && (   // a trainee who wasn't told yet that a coach sees maps: no empty boxes
        <View>
          {photo ? <RunPhoto path={photo} style={{ width: MAP, height: MAP, borderRadius: 10 }} />
            : treadmill ? <Treadmill width={MAP} height={MAP} />
            : <RouteMap runId={picture} route={route} color={typeColor} width={MAP} height={MAP} />}
          {checked !== undefined ? <View style={s.check}><Check on={checked} /></View>
            : run.photo && !photo && <View style={s.sign}><Icon name="camera.fill" size={13} color={palette.ink} /></View>}
        </View>
      )}
      <View style={s.body}>
        <View style={s.row}>
          <View style={[s.type, { backgroundColor: typeColor + '33' }]}>
            <View style={[s.dot, { backgroundColor: typeColor }]} />
            <Text style={s.typeName} numberOfLines={1}>{typeName}</Text>
          </View>
          <Text style={[font.caption, s.date, quiet]}>{fmtDate(run.date)}</Text>
        </View>
        <Text style={font.bodyStrong} numberOfLines={1}>{isNew && <Text style={{ color: palette.running }}>● </Text>}{run.name}</Text>
        {sub && <Text style={[font.caption, listDigits, quiet]}>{sub}</Text>}
        <View style={[s.row, s.last]}>
          {/* larger text gets a second line, or the pace at the end would be cut off */}
          <Text style={s.stats} numberOfLines={fontScale > 1.15 ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75}>{stats(clock(run.timeSec)).join('   ')}</Text>
          {won.length > 0 && <Badge badge={won[0].badge} size={30} color={won[0].place ? placeColor(won[0].place) : undefined} />}
          {won.length > 1 && <Text style={[font.caption, quiet]}>+{won.length - 1}</Text>}
        </View>
        {kudos + comments > 0 && (
          <View style={s.row}>
            {kudos > 0 && <Count icon="hand.thumbsup" n={kudos} />}
            {comments > 0 && <Count icon="bubble.left" n={comments} />}
          </View>
        )}
        {extra ? <Text style={[font.caption, { color: checked ? palette.ink : palette.runningStrong }]}>{extra}</Text> : null}
      </View>
    </TouchableOpacity>
  )
  if (!menu) return row
  return (
    <Link href={`/run/${run.id}`} push asChild>
      <Link.Trigger>{row}</Link.Trigger>
      <Link.Menu>
        {menu.map(a => <Link.MenuAction key={a.label} icon={a.icon} onPress={() => a.run(run)}>{a.label}</Link.MenuAction>)}
      </Link.Menu>
    </Link>
  )
})

const Count = ({ icon, n }: { icon: 'hand.thumbsup' | 'bubble.left'; n: number }) => (
  <View style={s.count}><Icon name={icon} size={14} color={palette.inkSecondary} /><Text style={font.caption}>{n}</Text></View>
)

/** The row while it loads (RA-87). */
export const RunCardBones = () => (
  <View style={s.card}>
    <Bone w={MAP} h={MAP} r={10} />
    <View style={s.body}>
      <View style={s.row}><Bone w={84} h={22} r={8} /><Bone text={font.caption} w={50} style={s.date} /></View>
      <Bone text={font.bodyStrong} w="70%" />
      <View style={[s.row, s.last]}><Bone text={font.support} w="85%" /></View>
    </View>
  </View>
)

const s = StyleSheet.create({
  card:   { ...shape.card, flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 },
  cardChecked: { backgroundColor: palette.runningTint },
  check:  { position: 'absolute', right: 4, bottom: 4, borderRadius: 13, padding: 2, backgroundColor: palette.card },
  sign:   { position: 'absolute', right: 4, bottom: 4, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.card },
  count:  { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 6 },
  body:   { flex: 1, gap: 4 },
  row:    { flexDirection: 'row', alignItems: 'center', gap: 6 },
  type:   { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingVertical: 3, paddingHorizontal: 8, flexShrink: 1 },
  typeName: { ...font.caption, fontWeight: '600', color: palette.ink, flexShrink: 1 },
  dot:    { width: 10, height: 10, borderRadius: 5 },
  date:   { marginLeft: 'auto' },
  last:   { minHeight: 30 },   // the same height with and without a badge
  stats:  { ...font.support, color: palette.ink, flex: 1 },
})
