// RA-79 / RA-80: how hard the run felt and a note. Saves only what changed.
import { useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EffortSteps } from '../../../src/components/EffortSteps'
import { feelPatch, NOTE_MAX } from '../../../src/run/feel'
import { useCoachStore } from '../../../src/store/useCoachStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { buttons, font, palette, shape } from '../../../src/utils/tokens'

export default function FeelSheet() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const run = useRunStore(s => s.runs.find(r => r.id === id))
  const setFeel = useRunStore(s => s.setFeel)
  const coached = useCoachStore(s => (s.home?.coaches.length ?? 0) > 0)   // in memory only: unknown offline after a fresh start
  const [rpe, setRpe] = useState(run?.rpe ?? null)
  const [text, setText] = useState(run?.notes ?? '')
  const [holding, setHolding] = useState(false)

  const [opened] = useState(run)   // compared with this, not the live run: a sync meanwhile must not be undone by Save
  const patch = opened ? feelPatch(opened, rpe, text) : {}
  const cancel = () => {
    if (Object.keys(patch).length === 0) return router.back()
    Alert.alert('Discard changes?', undefined, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ])
  }

  return (
    <View style={shape.screen}>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button onPress={cancel}>Cancel</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button variant="done" disabled={!run} onPress={() => { if (run) setFeel(run.id, patch); router.back() }}>Save</Stack.Toolbar.Button>
      </Stack.Toolbar>
      <ScrollView scrollEnabled={!holding} contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
        <View style={s.card}>
          <View style={s.head}>
            <Text style={font.section} accessibilityRole="header">How hard was it?</Text>
            {rpe != null && (
              <TouchableOpacity style={buttons.link} hitSlop={10} onPress={() => setRpe(null)} accessibilityRole="button" accessibilityLabel="Clear effort">
                <Text style={buttons.linkText}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>
          <EffortSteps value={rpe} onChange={setRpe} onHold={setHolding} />
        </View>
        <View style={s.card}>
          <Text style={font.section} accessibilityRole="header">Notes</Text>
          <TextInput style={[shape.fieldInCard, s.note]} value={text} onChangeText={setText} multiline maxLength={NOTE_MAX} scrollEnabled={false}
            placeholder="How did it go?" placeholderTextColor={palette.inkTertiary} accessibilityLabel="Notes" />
          {coached && <Text style={font.caption}>Your coach can see your effort and notes.</Text>}
        </View>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  body: { padding: 16, gap: 12 },
  card: { ...shape.card, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
  note: { minHeight: 120, textAlignVertical: 'top' },
})
