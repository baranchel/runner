import { useEffect } from 'react'
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { largeHeader, pageHeader, solidHeader } from '../src/components/headers'
import { palette } from '../src/utils/tokens'
import { useAuthStore } from '../src/store/useAuthStore'

SplashScreen.preventAutoHideAsync()

// Keep the splash up until we know whether a stored session exists (no wrong-screen flash).
function SplashGate() {
  const loading = useAuthStore(s => s.loading)
  useEffect(() => { if (!loading) SplashScreen.hideAsync() }, [loading])
  return null
}

// Light navigation theme: whatever shows between screens is the page grey, not React Navigation's default.
const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: palette.page,
    card: palette.card,
    primary: palette.runningStrong,
    text: palette.ink,
    border: palette.separator,
  },
}

// Native bars (spec 2026-12-18 §4a). Titles that depend on data, and the buttons, are set from the screens.
const detail = { ...pageHeader, title: '' }                      // pushed detail page: transparent bar, back button only
const liveMap = { ...pageHeader, presentation: 'fullScreenModal', title: 'Route' } as const
const sheet = (title: string) => ({ ...solidHeader, presentation: 'modal' as const, title })  // modal: its own bar inside the sheet
// Onboarding and edit share a screen: only ?mode=edit gets a bar (set here, so it is there from the first frame).
const editBar = (title: string) => ({ route }: { route: { params?: object } }) =>
  (route.params as { mode?: string } | undefined)?.mode === 'edit' ? { ...solidHeader, title } : {}

export default function RootLayout() {
  const session = useAuthStore(s => s.session)
  const loading = useAuthStore(s => s.loading)

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: palette.page }}>
      <StatusBar style="dark" />
      <SplashGate />
      <ThemeProvider value={navTheme}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.page } }}>
        {/* Always reachable. index redirects by session; it is also where guards fall back to. */}
        <Stack.Screen name="index" />
        <Stack.Screen name="auth-callback" />
        <Stack.Screen name="reset-password" />

        <Stack.Protected guard={!loading && !session}>
          <Stack.Screen name="login" />
          <Stack.Screen name="signup" />
          <Stack.Screen name="forgot-password" />
        </Stack.Protected>

        <Stack.Protected guard={!loading && !!session}>
          {/* Onboarding use has no bar; edit mode gets one (editBar). */}
          <Stack.Screen name="health-access" options={editBar('Apple Health')} />
          <Stack.Screen name="personal-info" options={editBar('Personal info')} />
          <Stack.Screen name="hr-zones" options={editBar('Heart-rate zones')} />
          <Stack.Screen name="run-types" options={{ ...largeHeader, title: 'Run types' }} />
          <Stack.Screen name="preferences" options={{ ...largeHeader, title: 'Preferences' }} />
          <Stack.Screen name="notifications" options={{ ...largeHeader, title: 'Notifications' }} />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="run/[id]" options={detail} />
          <Stack.Screen name="run/[id]/segments" options={sheet('Segments')} />
          <Stack.Screen name="run/[id]/splits" options={sheet('Splits')} />
          <Stack.Screen name="run/[id]/zones" options={sheet('Heart Rate')} />
          <Stack.Screen name="run/[id]/sub-type" options={sheet('Sub-type')} />
          {/* full screen, not a sheet: a sheet follows a finger that slides down, which is how the effort is set */}
          <Stack.Screen name="run/[id]/feel" options={{ ...solidHeader, presentation: 'fullScreenModal', title: 'How it felt' }} />
          <Stack.Screen name="run/[id]/map" options={liveMap} />
          <Stack.Screen name="run/[id]/share" options={{ ...solidHeader, presentation: 'fullScreenModal', title: 'Share run' }} />
          {/* the story has no bar; its single cards are a page of their own, with one */}
          <Stack.Screen name="merge" options={{ ...solidHeader, presentation: 'fullScreenModal', title: 'Merge runs' }} />
          <Stack.Screen name="recap/[year]" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="recap/[year]/cards" options={{ ...solidHeader, presentation: 'fullScreenModal', title: '' }} />
          <Stack.Screen name="compare/result" options={detail} />
          <Stack.Screen name="insight/[key]" options={detail} />
          <Stack.Screen name="insight-run/[key]" options={detail} />
          <Stack.Screen name="insights-edit" options={{ ...solidHeader, title: 'Edit insights' }} />
          <Stack.Screen name="achievements/index" options={{ ...largeHeader, title: 'Achievements' }} />
          <Stack.Screen name="achievements/[key]" options={detail} />
          <Stack.Screen name="achievements/runs" options={detail} />
          <Stack.Screen name="achievements/new" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="friends/index" options={{ ...largeHeader, title: 'Find people' }} />
          <Stack.Screen name="friends/profile" options={detail} />
          <Stack.Screen name="friends/waiting" options={{ ...largeHeader, title: 'Waiting for you' }} />
          <Stack.Screen name="friends/maps" options={{ ...largeHeader, title: 'Maps of your runs' }} />
          <Stack.Screen name="person/[id]" options={detail} />
          <Stack.Screen name="friends/[id]" options={detail} />
          <Stack.Screen name="friend-run/[owner]/[id]" options={detail} />
          <Stack.Screen name="friend-run/[owner]/[id]/map" options={liveMap} />
          <Stack.Screen name="comments/[owner]/[run]" options={{ ...solidHeader, title: 'Comments' }} />
          <Stack.Screen name="kudos/[run]" options={{ ...solidHeader, title: 'Kudos' }} />
          <Stack.Screen name="trainee/[tid]" options={detail} />
          {/* solid: the search chips sit fixed under the bar */}
          <Stack.Screen name="trainee/[tid]/runs" options={{ ...solidHeader, title: '' }} />
          <Stack.Screen name="trainee/[tid]/run/[id]" options={detail} />
          <Stack.Screen name="trainee/[tid]/run/[id]/map" options={liveMap} />
          <Stack.Screen name="trainee/[tid]/run/[id]/segments" options={sheet('Segments')} />
          <Stack.Screen name="trainee/[tid]/run/[id]/splits" options={sheet('Splits')} />
          <Stack.Screen name="trainee/[tid]/run/[id]/zones" options={sheet('Heart Rate')} />
          {/* a swipe turns the page, so it must not go back from the middle of the screen */}
          <Stack.Screen name="calendar/index" options={{ ...pageHeader, title: 'Calendar', fullScreenGestureEnabled: false }} />
          {/* the city's picture reaches under the bar */}
          <Stack.Screen name="race/[id]" options={{ ...pageHeader, title: '', headerBlurEffect: undefined, headerTintColor: palette.onRunning, fullScreenGestureEnabled: false }} />
          <Stack.Screen name="calendar/race" options={{ ...sheet('Add a race'), presentation: 'formSheet', sheetAllowedDetents: [0.62, 1], sheetGrabberVisible: true, sheetCornerRadius: 24 }} />
          <Stack.Screen name="calendar/friends" options={sheet('Add friends')} />
          <Stack.Screen name="targets/index" options={{ ...largeHeader, title: 'Targets' }} />
          <Stack.Screen name="targets/edit" options={sheet('New target')} />
          <Stack.Screen name="shoes/index" options={{ ...largeHeader, title: 'My shoes' }} />
          <Stack.Screen name="shoes/edit" options={sheet('Add shoe')} />
          <Stack.Screen name="shoes/past-runs" options={sheet('')} />
          <Stack.Screen name="shoes/defaults" options={sheet('')} />
          <Stack.Screen name="shoes/[id]" options={detail} />
        </Stack.Protected>
      </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  )
}
