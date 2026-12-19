// The People tab's icon with the same small red dot as the bell. iOS tints a tab's symbol in one colour and draws its own badge in one
// (big) size, so the icon is Apple's symbol and the dot drawn into a picture, once per app start, outside the screen.
import { useEffect, useRef, useState } from 'react'
import { PixelRatio, StyleSheet, View, type ImageURISource } from 'react-native'
import { Circle, ForeignObject, Svg } from 'react-native-svg'
import { palette } from '../utils/tokens'
import { Icon, type IconName } from './Icon'

export const DOT = 8   // points, also the bell's
const W = 40, H = 28, SCALE = PixelRatio.get()
// base64 length: the dot alone is ~550 at 3x, with the symbol 1400 or more. Below this the symbol wasn't drawn yet.
const DRAWN = 1100 * SCALE / 3
const EVERY_MS = 150, TRIES = 30

export type DotIcon = { default: ImageURISource; selected: ImageURISource }

/** Draws both states and hands them over; never calls back when it can't (the tab then keeps the normal badge). */
export function DrawDotIcon({ onReady }: { onReady: (icon: DotIcon) => void }) {
  const [plain, setPlain] = useState<ImageURISource | null>(null)
  const [selected, setSelected] = useState<ImageURISource | null>(null)
  useEffect(() => { if (plain && selected) onReady({ default: plain, selected }) }, [plain, selected])
  return (
    <View style={s.away} pointerEvents="none" accessibilityElementsHidden>
      <Picture name="person.2" color={palette.ink} onDone={setPlain} />
      <Picture name="person.2.fill" color={palette.runningStrong} onDone={setSelected} />
    </View>
  )
}

function Picture({ name, color, onDone }: { name: IconName; color: string; onDone: (src: ImageURISource) => void }) {
  const ref = useRef<Svg>(null)
  useEffect(() => {
    let last = '', tries = 0, timer: ReturnType<typeof setTimeout>, on = true
    const look = () => {
      ref.current?.toDataURL(data => {
        if (!on) return
        if (data && data.length > DRAWN && data === last) return onDone({ uri: `data:image/png;base64,${data}`, width: W, height: H, scale: SCALE })
        last = data
        if (++tries < TRIES) timer = setTimeout(look, EVERY_MS)
      }, { width: W, height: H })
    }
    timer = setTimeout(look, EVERY_MS)
    return () => { on = false; clearTimeout(timer) }
  }, [])
  return (
    <Svg ref={ref} width={W} height={H}>
      <ForeignObject x={3} y={2} width={34} height={24}>
        <View style={s.symbol}><Icon name={name} size={34} color={color} /></View>
      </ForeignObject>
      <Circle cx={W - DOT / 2 - 1} cy={DOT / 2 + 1} r={DOT / 2} fill={palette.danger} />
    </Svg>
  )
}

const s = StyleSheet.create({
  away:   { position: 'absolute', left: -200, top: 0 },
  symbol: { width: 34, height: 24, alignItems: 'center', justifyContent: 'center' },
})
