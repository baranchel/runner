// One native stack per tab: its own bar, and pushed pages open over the tab bar.
import { Stack } from 'expo-router'
import { largeHeader } from '../../../src/components/headers'

export default function Layout() {
  return (
    <Stack screenOptions={largeHeader}>
      <Stack.Screen name="index" options={{ title: 'Home' }} />
    </Stack>
  )
}
