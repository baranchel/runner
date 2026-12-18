// RA-23: every target. Opened from Home; the list is shared with the Progress side of the Runs tab. Header comes from the root stack.
import { ScrollView, StyleSheet } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { TargetsList } from '../../src/components/TargetsList'
import { colors } from '../../src/utils/tokens'

export default function Targets() {
  const router = useRouter()
  return (
    <>
      <Stack.Screen options={{ title: 'Targets' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="plus" accessibilityLabel="New target" onPress={() => router.push({ pathname: '/targets/edit', params: {} })} />
      </Stack.Toolbar>
      <ScrollView style={s.screen} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        <TargetsList />
      </ScrollView>
    </>
  )
}

const s = StyleSheet.create({
  screen:  { flex: 1, backgroundColor: colors.bgApp },
  content: { paddingHorizontal: 18, paddingBottom: 32 },
})
