// Copy, Save and More under a picture; useShare() alone for other buttons. Share run (RA-62) and the year recap (RA-69).
import { useEffect, useRef, useState } from 'react'
import { Alert, Linking, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { copyPicture, saveToPhotos } from '../share/share'
import { font, palette } from '../utils/tokens'
import { Icon, type IconName } from './Icon'

type Act = 'copy' | 'save' | 'more'
interface Props { file(): Promise<string | null | undefined>; video?: boolean; disabled: boolean }
const DONE_MS = 2000

/** `file` makes the file or finds it; nothing = it already told the user why not, or was cancelled. `done` = what just worked, for 2 s. act() is true when the share menu opened. */
export function useShare({ file, video = false, disabled }: Props) {
  const [done, setDone] = useState<Act | null>(null)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(null), DONE_MS)
    return () => clearTimeout(t)
  }, [done])
  const busy = useRef(false)
  async function act(what: Act) {
    if (busy.current || disabled) return
    busy.current = true
    try {
      const url = await file()
      if (!url) return
      if (what === 'more') { Share.share({ url }).catch(() => {}); return true }   // not awaited: it doesn't report every way of closing the menu
      if (what === 'copy') await copyPicture(url)
      else if (!(await saveToPhotos(url, video))) {
        Alert.alert("Soleprint can't save to Photos", 'You can allow it in Settings.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => { Linking.openSettings() } },
        ])
        return
      }
      setDone(what)
    } catch {
      Alert.alert(`The ${video ? 'video' : 'picture'} wasn't ${what === 'copy' ? 'copied' : what === 'save' ? 'saved' : 'shared'}`, 'Try again.')
    } finally { busy.current = false }
  }
  return { act, done }
}

export function ShareActions(p: Props) {
  const { act, done } = useShare(p), { video = false, disabled } = p
  return (
    <View style={s.actions}>
      <Action icon={done === 'copy' ? 'checkmark' : 'doc.on.doc'} label={done === 'copy' ? 'Copied' : 'Copy'} disabled={disabled || video} onPress={() => act('copy')} />
      <Action icon={done === 'save' ? 'checkmark' : 'square.and.arrow.down'} label={done === 'save' ? 'Saved' : 'Save'} disabled={disabled} onPress={() => act('save')} />
      <Action icon="square.and.arrow.up" label="More" disabled={disabled} onPress={() => act('more')} />
    </View>
  )
}

function Action({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress(): void }) {
  const color = disabled ? palette.inkQuaternary : palette.ink
  return (
    <TouchableOpacity style={s.action} disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}>
      <View style={s.round}><Icon name={icon} size={20} weight="semibold" color={color} /></View>
      <Text style={[font.caption, { color }]}>{label}</Text>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  actions: { flexDirection: 'row', justifyContent: 'space-around' },
  action:  { alignItems: 'center', gap: 6, minWidth: 72 },
  round:   { width: 52, height: 52, borderRadius: 26, backgroundColor: palette.card, alignItems: 'center', justifyContent: 'center' },
})
