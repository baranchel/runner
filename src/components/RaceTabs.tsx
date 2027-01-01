// The race page's four tabs: tiles with a dark marker that slides to the chosen one, and what Info and Sign-up say.
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { priceLines, regText, shortDay, type Details } from '../races/facts'
import { distName } from '../races/races'
import { useUnits } from '../store/useProfileStore'
import { fmtDateFull } from '../utils/format'
import { font, palette, shape } from '../utils/tokens'
import { Icon, type IconName } from './Icon'
import { Primary } from './RaceCard'

export type Tab = 'distances' | 'info' | 'signup' | 'friends'
const TABS: readonly { key: Tab; label: string; icon: IconName }[] = [
  { key: 'distances', label: 'Distances', icon: 'figure.run' }, { key: 'info', label: 'Info', icon: 'info.circle' },
  { key: 'signup', label: 'Sign-up', icon: 'ticket' }, { key: 'friends', label: 'Friends', icon: 'person.2' },
]
const GAP = 8

export function RaceTabs({ value, onChange }: { value: Tab; onChange: (t: Tab) => void }) {
  const [width, setWidth] = useState(0)
  const at = TABS.findIndex(t => t.key === value), one = (width - GAP * (TABS.length - 1)) / TABS.length
  const x = useSharedValue(at)
  useEffect(() => { x.value = withSpring(at, { damping: 20, stiffness: 220 }) }, [at])
  const marker = useAnimatedStyle(() => ({ width: one, transform: [{ translateX: x.value * (one + GAP) }] }), [one])
  return (
    <View style={s.tabs} accessibilityRole="tablist" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {TABS.map(t => <View key={t.key} style={s.ground} />)}
      {width > 0 && <Animated.View style={[s.marker, marker]} />}
      <View style={[StyleSheet.absoluteFill, s.over]}>
        {TABS.map(t => {
          const on = t.key === value, ink = on ? palette.onRunning : palette.ink
          return (
            <TouchableOpacity key={t.key} style={s.tab} activeOpacity={0.7} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
              <Icon name={t.icon} size={19} color={ink} weight="medium" />
              <Text style={[s.label, { color: ink }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{t.label}</Text>
            </TouchableOpacity>
          )
        })}
      </View>
    </View>
  )
}

/** What a tab shows comes up one after the other. Give it key={tab}. */
export const Rise = ({ n, children }: { n: number; children: ReactNode }) => <Animated.View entering={FadeInDown.duration(260).delay(Math.min(n, 6) * 40)}>{children}</Animated.View>

const Mark = ({ icon }: { icon: IconName }) => <View style={s.mark}><Icon name={icon} size={17} color={palette.runningStrong} weight="medium" /></View>

const Fact = ({ icon, label, value, onPress }: { icon: IconName; label: string; value: string; onPress?: () => void }) => (
  <TouchableOpacity style={s.fact} disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'link' : 'text'}>
    <Mark icon={icon} />
    <Text style={font.body}>{label}</Text><Text style={[onPress ? font.link : font.support, s.value]}>{value}</Text>
  </TouchableOpacity>
)
const list = (rows: (ReactNode | false | null | undefined)[]) => rows.filter(Boolean).map((r, i) => <Rise key={i} n={i}>{r}</Rise>)
const open = (url: string) => { Linking.openURL(url).catch(() => {}) }
const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/[/?#].*$/, '')

export function InfoTab({ place, surface, site, d }: { place: string; surface: string | null; site: string | null; d?: Details }) {
  return <>{list([
    place && <Fact icon="mappin.and.ellipse" label="Place" value={place} />,
    d?.start_place && <Fact icon="flag" label="Start" value={d.start_place} />,
    d?.finish_place && <Fact icon="flag.checkered" label="Finish" value={d.finish_place} />,
    d?.gates && <Fact icon="clock" label="Area opens" value={d.gates} />,
    surface && <Fact icon={surface === 'Trail' ? 'mountain.2' : 'road.lanes'} label="Surface" value={surface} />,
    site && <Fact icon="globe" label="Website" value={host(site)} onPress={() => open(site)} />,
    !place && !surface && !site && !d && <Text style={s.none}>Nothing more is known about this race yet.</Text>,
  ])}</>
}

/** over = the race day has passed: nothing to register for. */
export function SignUpTab({ d, site, today, over }: { d?: Details; site: string | null; today: string; over: boolean }) {
  const { dist } = useUnits()
  const state = d && !over ? regText(d, today) : null, prices = d ? priceLines(d, today) : [], kit = d?.kit ?? []
  const url = d?.register_url ?? site, shut = state === 'Closed' || state === 'Sold out'
  const known = state || prices.length || kit.length
  return <>{list([
    state && <Fact icon="calendar" label="Registration" value={state} />,
    ...prices.map(p => <Fact icon="creditcard" label={distName(p.km, dist)} value={p.text} />),
    ...kit.map(k => <View style={s.kit}><Mark icon="bag" /><View style={s.kitText}><Text style={font.support}>Race kit</Text><Text style={font.bodyStrong}>{k.place}</Text><Text style={font.support}>{k.when}</Text></View></View>),
    !known && <Text style={s.none}>{url ? "We don't have the registration details of this race yet. Its website has them." : 'Nothing is known about the registration yet.'}</Text>,
    known && <Text style={s.small}>Read on the race's website on {shortDay(d!.checked_on, today)}. Prices and dates can change.</Text>,
    url && !over && <View style={s.go}><Primary label={d?.register_url && !shut ? "Register on the race's website" : "Open the race's website"} onPress={() => open(shut ? site ?? url : url)} /></View>,
  ])}</>
}

/** Its start in the tile, its time limit under the name. mine = the distance I run. */
export function DistanceRow({ name, start, limit, date, mine, on, onPress }: { name: string; start: string | null; limit?: string; date?: string; mine: boolean; on: boolean; onPress: () => void }) {
  const sub = [mine && 'Your distance', date && fmtDateFull(date), !start && 'Start time not known yet'].filter(Boolean).join(' · ')
  return (
    <TouchableOpacity style={s.line} activeOpacity={0.7} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={[name, start && `starts at ${start}`, sub, limit && `time limit ${limit} hours`].filter(Boolean).join(', ')}>
      <View style={[s.time, mine && { backgroundColor: palette.runningStrong }]}><Text style={[font.bodyStrong, mine && { color: palette.onRunning }]} maxFontSizeMultiplier={1.15}>{start ?? '–'}</Text></View>
      <View style={[s.what, on && { borderColor: palette.ink }]}>
        <Text style={font.bodyStrong}>{name}</Text>
        {!!sub && <Text style={font.support}>{sub}</Text>}
        {limit && <View style={s.limit}><Icon name="stopwatch" size={14} color={palette.inkSecondary} /><Text style={font.support}>Time limit {limit} h</Text></View>}
      </View>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  tabs:   { flexDirection: 'row', gap: GAP, height: 64, marginBottom: 4 },
  ground: { flex: 1, borderRadius: 16, backgroundColor: palette.card },
  marker: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 16, backgroundColor: palette.ink },
  over:   { flexDirection: 'row', gap: GAP },
  tab:    { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label:  { ...font.caption, fontWeight: '600' },
  fact:   { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12 },
  mark:   { width: 34, height: 34, borderRadius: 10, backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center' },
  value:  { flex: 1, textAlign: 'right' },
  kit:    { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12 },
  kitText:{ flex: 1, gap: 2 },
  limit:  { flexDirection: 'row', alignItems: 'center', gap: 4 },
  none:   { ...font.support, paddingHorizontal: 4, paddingVertical: 8 },
  small:  { ...font.caption, paddingHorizontal: 4 },
  go:     { alignItems: 'flex-start', marginTop: 4 },
  line:   { flexDirection: 'row', gap: 10 },
  time:   { width: 64, borderRadius: 14, backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center' },
  what:   { ...shape.card, flex: 1, gap: 2, paddingVertical: 11, borderWidth: 1.5, borderColor: palette.card },
})
