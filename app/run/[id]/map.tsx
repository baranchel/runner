// The live map of one of the user's own runs: Apple Maps, full screen, with the route on it.
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon } from '../../../src/components/Icon'
import { LiveMap, type LiveMapRef } from '../../../src/components/LiveMap'
import { fineRoute } from '../../../src/routes/readRoutes'
import type { Pt } from '../../../src/routes/route'
import { usePlace } from '../../../src/routes/usePlace'
import { useRoute } from '../../../src/routes/useRoute'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { palette, runTypeColor } from '../../../src/utils/tokens'

export default function RunMap() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const bottom = useSafeAreaInsets().bottom
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const type = useTypeMap()[run?.typeId ?? '']
  const saved = useRoute(id)
  const place = usePlace(id, saved)
  const map = useRef<LiveMapRef>(null)

  // The saved line is simplified for small pictures and cuts corners when zoomed in: read a sharper one.
  const [fine, setFine] = useState<Pt[] | null>(null)
  const uuid = run?.healthkitUuid
  useEffect(() => {
    if (!uuid) return
    let on = true
    fineRoute(uuid).then(r => { if (on && r) setFine(r) })
    return () => { on = false }
  }, [uuid])

  const route = fine ?? saved
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: place || 'Route' }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
      </Stack.Toolbar>
      {route && <LiveMap ref={map} route={route} color={type ? runTypeColor(type.hue) : palette.inkQuaternary} />}
      <GlassView style={[s.fit, { bottom: bottom + 16 }, !isLiquidGlassAvailable() && s.flat]} glassEffectStyle="regular" colorScheme="light">
        <TouchableOpacity style={s.button} accessibilityRole="button" accessibilityLabel="Show whole route" onPress={() => { map.current?.fit() }}>
          <Icon name="arrow.down.right.and.arrow.up.left" size={18} color={palette.ink} weight="semibold" />
        </TouchableOpacity>
      </GlassView>
    </View>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.fillSoft },
  fit:    { position: 'absolute', right: 16, borderRadius: 24 },
  flat:   { backgroundColor: palette.card },   // before iOS 26
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
})
