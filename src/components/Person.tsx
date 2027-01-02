import { useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { useHeaderHeight } from 'expo-router/react-navigation'
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated'
import { photoUrl } from '../api/photos'
import { initials } from '../friends/friends'
import { font, palette } from '../utils/tokens'
import { PhotoView } from './PhotoView'
import { Bone } from './Skeleton'
import { Group } from './ui'

/** Initials, with the photo on top: without a photo, or one that can't load, the initials stay. */
export function Face({ name, photo, size = 40 }: { name: string; photo: string | null | undefined; size?: number }) {
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[s.initials, { fontSize: Math.round(size * 0.37) }]} maxFontSizeMultiplier={1.3}>{initials(name)}</Text>
      {!!photo && <Image source={photoUrl(photo)} style={s.photo} cachePolicy="disk" />}
    </View>
  )
}

/** A profile photo on the full screen. */
export const FacePhoto = ({ photo, visible, onClose }: { photo: string; visible: boolean; onClose: () => void }) => (
  <PhotoView visible={visible} onClose={onClose}><Image source={photoUrl(photo)} style={s.whole} contentFit="contain" cachePolicy="disk" /></PhotoView>
)

/** Photo or initials circle · name · small line; children sit on the right. */
export function PersonRow({ name, photo, sub, style, children, onPress }: { name: string; photo: string | null | undefined; sub?: ReactNode; style?: StyleProp<ViewStyle>; children?: ReactNode; onPress?: () => void }) {
  const who = (
    <>
      <Face name={name} photo={photo} />
      <View style={s.text}>
        <Text style={font.bodyStrong} numberOfLines={1}>{name}</Text>
        {sub ? <Text style={font.caption} numberOfLines={1}>{sub}</Text> : null}
      </View>
    </>
  )
  return (
    <View style={[s.row, style]}>
      {onPress ? <TouchableOpacity style={s.who} activeOpacity={0.6} onPress={onPress} accessibilityRole="button" accessibilityHint="Opens their profile">{who}</TouchableOpacity> : who}
      {children}
    </View>
  )
}

/** PersonRow while it loads (RA-87). */
export function PersonBones({ sub = true, style, children }: { sub?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <View style={[s.row, style]}>
      <Bone w={40} h={40} r={20} />
      <View style={s.text}>
        <Bone text={font.bodyStrong} w="55%" />
        {sub && <Bone text={font.caption} w="40%" />}
      </View>
      {children}
    </View>
  )
}

/** A group of people while it loads; `title` = the small title above it. */
export function PeopleBones({ n, title, inset, row }: { n: number; title?: boolean; inset?: number; row: StyleProp<ViewStyle> }) {
  return (
    <View>
      {title && <Bone text={font.support} w={70} style={s.boneTitle} />}
      <Group inset={inset}>{Array.from({ length: n }, (_, i) => <PersonBones key={i} style={row} />)}</Group>
    </View>
  )
}

/** How far a page is scrolled (0 = top) and where its big name ends. */
export interface Scrolled { y: SharedValue<number>; nameEnd: SharedValue<number> }

/** For a page with PersonTop: give `onScroll` to its Reanimated list and `scrolled` to PersonTop. `under` = the big name
 *  is under the bar, so the bar shows it. The list needs contentInsetAdjustmentBehavior="automatic" and a see-through bar. */
export function usePersonScroll() {
  const now = useHeaderHeight(), tallest = useRef(0)
  tallest.current = Math.max(tallest.current, now)   // iOS 27 may make the bar smaller while scrolling
  const bar = tallest.current                        // the list rests at minus this
  const y = useSharedValue(0), nameEnd = useSharedValue(Number.MAX_SAFE_INTEGER)   // until it is measured, the name is never under
  const [under, setUnder] = useState(false)
  const onScroll = useAnimatedScrollHandler(e => { y.value = e.contentOffset.y + bar }, [bar])
  useAnimatedReaction(() => y.value > nameEnd.value, (now, was) => { if (now !== (was ?? false)) runOnJS(setUnder)(now) })
  return { onScroll, scrolled: { y, nameEnd } as Scrolled, under }
}

const BIG = 84
/** The top of a person's page and of More: big photo or initials, name, username, and who they are to me. Scrolling up shrinks the circle:
 *  its lower edge goes with the page, so the circle seems to stay below the bar and get smaller. */
export function PersonTop({ name, photo, username, role, scrolled, onCircle, onName, busy }: {
  name: string; photo: string | null | undefined; username?: string; role?: string; scrolled: Scrolled
  onCircle?: () => void; onName?: () => void; busy?: boolean
}) {
  const { y, nameEnd } = scrolled
  const [whole, setWhole] = useState(false)
  const press = onCircle ?? (photo ? () => setWhole(true) : undefined)   // RA-71: everyone can look at a photo
  const still = useReducedMotion()
  const circle = useAnimatedStyle(() => (still ? {} : {
    opacity: interpolate(y.value, [BIG * 0.6, BIG], [1, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(y.value, [0, BIG], [1, 0.1], Extrapolation.CLAMP) }],
  }), [still])
  const fade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [nameEnd.value - 30, nameEnd.value], [1, 0], Extrapolation.CLAMP) }))
  return (
    <View style={s.top}>
      <Animated.View style={[s.circle, circle]}>
        <Pressable onPress={press} disabled={!press || busy} accessible={!!press} accessibilityRole="button" accessibilityLabel="Profile photo" accessibilityHint={onCircle ? undefined : 'Opens the photo'}>
          <Face name={name} photo={photo} size={BIG} />
          {busy && <ActivityIndicator style={StyleSheet.absoluteFill} color={palette.ink} />}
        </Pressable>
      </Animated.View>
      <Animated.Text style={[font.number, s.center, fade]} accessibilityRole={onName ? 'button' : 'header'} accessibilityHint={onName ? 'Opens Personal info' : undefined} onPress={onName}
        onLayout={e => { nameEnd.value = e.nativeEvent.layout.y + e.nativeEvent.layout.height }}>{name || 'Your profile'}</Animated.Text>
      {!!username && <Text style={font.support}>@{username}</Text>}
      {!!role && <Text style={[font.support, s.center]}>{role}</Text>}
      {!!photo && !onCircle && <FacePhoto photo={photo} visible={whole} onClose={() => setWhole(false)} />}
    </View>
  )
}

/** Ends a friendship or coaching; at the end of a person's page. */
export const RemoveButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={s.remove} accessibilityRole="button"><Text style={s.removeText}>{label}</Text></TouchableOpacity>
)

export const COACH_SEES = 'A coach sees all your runs: maps with the start and end and where you were at each moment, charts, splits, heart rate, how hard it felt, notes, shoe. Never your Apple Health data. A coach can also set targets for you.'

const s = StyleSheet.create({
  row:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  who:      { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar:   { backgroundColor: palette.runningTint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo:    { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  whole:    { width: '100%', aspectRatio: 1 },
  initials: font.bodyStrong,
  text:     { flex: 1, gap: 2 },
  boneTitle: { marginLeft: 16, marginBottom: 6 },   // as Group's title
  top:      { alignItems: 'center', gap: 4, paddingVertical: 8 },
  circle:   { marginBottom: 6, transformOrigin: 'bottom' },
  center:   { textAlign: 'center' },
  remove:   { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  removeText: { ...font.link, color: palette.danger },
})
