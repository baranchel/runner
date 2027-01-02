// A run's video before it is made (Bar, 2027-01-02): the still picture, and over it what src/share/scene.ts says for every moment.
import { useEffect, useMemo } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { Host, Slider } from '@expo/ui/swift-ui'
import { accessibilityLabel, environment, tint } from '@expo/ui/swift-ui/modifiers'
import type { Player } from '../share/player'
import { videoFrame, videoLength, type Video } from '../share/scene'
import { fmtMMSS } from '../utils/format'
import { font, palette } from '../utils/tokens'
import { Icon } from './Icon'
import { Picture } from './RecapCard'

const MAX_STEP = 100   // ms: after a hiccup, or the app in the background, it goes on instead of jumping ahead

/** Waits for the play button (Bar, 2027-01-02) and stops when another card is chosen. `file` = the picture of `video.base`. */
export function VideoPreview({ video, file, player, active, label }: { video: Video; file: string; player: Player; active: boolean; label: string }) {
  const at = player(s => Math.floor(s.at)), playing = player(s => s.playing)
  const end = videoLength(video).pictures

  useEffect(() => {
    if (!active) player.setState({ playing: false })
    return () => player.setState({ playing: false })
  }, [active, player])

  useEffect(() => {
    if (!playing) return
    let frame = 0, last: number | null = null
    const step = (now: number) => {
      const to = player.getState().at + Math.min(MAX_STEP, last == null ? 0 : now - last) * video.fps / 1000
      last = now
      if (to >= end - 1) { player.setState({ at: end - 1, playing: false }); return }
      player.setState({ at: to })
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, player, video, end])

  const over = useMemo(() => ({ ...videoFrame(video, at), fill: 'transparent' }), [video, at])
  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={() => player.setState(s => ({ playing: !s.playing, at: !s.playing && s.at >= end - 1 ? 0 : s.at }))}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint={playing ? 'Pauses the video' : 'Plays the video'}>
      <Image source={{ uri: file }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      <Picture scene={over} />
      {!playing && <View style={s.over} pointerEvents="none"><View style={s.play}><Icon name="play.fill" size={26} color={palette.card} /></View></View>}
    </Pressable>
  )
}

/** The iPhone's slider under the cards; moving it pauses. */
export function VideoSlider({ video, player }: { video: Video; player: Player }) {
  const { pictures, sec } = videoLength(video)
  const shown = player(s => Math.floor(s.at / 3) * 3)   // ten times a second is enough here
  const time = (n: number) => fmtMMSS(Math.floor(n / video.fps))
  return (
    <View style={s.row}>
      <Text style={[font.caption, s.time]} accessible={false} maxFontSizeMultiplier={1.3}>{time(shown)}</Text>
      <Host matchContents={{ vertical: true }} style={{ flex: 1 }}>
        <Slider value={shown} min={0} max={pictures - 1} modifiers={[tint(palette.runningStrong), environment('colorScheme', 'light'), accessibilityLabel('Place in the video')]}
          onValueChange={at => player.setState({ at, playing: false })} />
      </Host>
      <Text style={[font.caption, s.time, { textAlign: 'right' }]} accessible={false} maxFontSizeMultiplier={1.3}>{time(sec * video.fps)}</Text>
    </View>
  )
}

const s = StyleSheet.create({
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  play: { width: 64, height: 64, borderRadius: 32, backgroundColor: palette.ink, alignItems: 'center', justifyContent: 'center' },
  row:  { flexDirection: 'row', alignItems: 'center', gap: 10 },
  time: { minWidth: 36 },
})
