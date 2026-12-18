// One native stack per tab: its own bar, and pushed pages open over the tab bar.
import { Stack } from 'expo-router'
import { solidHeader } from '../../../src/components/headers'

export default function Layout() {
  return (
    <Stack screenOptions={solidHeader}>
      <Stack.Screen name="index" options={{ title: 'People' }} />
    </Stack>
  )
}
