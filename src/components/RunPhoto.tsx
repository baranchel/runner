// RA-70: a run's photo. A private file: once seen it is read from the cache (also offline), else through a signed address.
import { useEffect, useState } from 'react'
import { AppState, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { signedRunPhoto } from '../api/photos'
import { palette } from '../utils/tokens'

export function useRunPhoto(path: string | null | undefined): string | null {
  const [made, setMade] = useState<{ path: string; uri: string } | null>(null)
  useEffect(() => {
    if (!path) return
    let on = true
    const load = () => (async () => {
      const file = await Image.getCachePathAsync(path)
      const uri = file ? (file.startsWith('file:') ? file : `file://${file}`) : await signedRunPhoto(path)
      if (on && uri) setMade({ path, uri })
    })().catch(() => {})
    load()
    // no network the first time: ask again when the app comes back to the front, as RouteMap does
    const sub = AppState.addEventListener('change', s => { if (s === 'active') load() })
    return () => { on = false; sub.remove() }
  }, [path])
  return path && made?.path === path ? made.uri : null
}

/** A grey box until (or unless) the picture is there. */
export function RunPhoto({ path, style, contentFit = 'cover' }: { path: string; style?: StyleProp<ViewStyle>; contentFit?: 'cover' | 'contain' }) {
  const uri = useRunPhoto(path)
  return (
    <View style={[s.box, style]}>
      {uri && <Image source={{ uri, cacheKey: path }} style={StyleSheet.absoluteFill} contentFit={contentFit} cachePolicy="disk" />}
    </View>
  )
}

const s = StyleSheet.create({ box: { overflow: 'hidden', backgroundColor: palette.fillSoft } })
