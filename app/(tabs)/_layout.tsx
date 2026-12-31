import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { useIsFocused, useRouter, type Href } from 'expo-router'
import { NativeTabs } from 'expo-router/native-tabs'
import { useNews } from '../../src/achievements/useAchievements'
import { DrawDotIcon, type DotIcon } from '../../src/components/TabDot'
import { syncNow } from '../../src/db/sync'
import { reloadPeople } from '../../src/friends/endLinks'
import { waiting } from '../../src/friends/friends'
import { onMessages } from '../../src/notify/native'
import { press } from '../../src/notify/buttons'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useCoachStore } from '../../src/store/useCoachStore'
import { unitsNow, useProfileStore, useZoneStarts } from '../../src/store/useProfileStore'
import { useNewTargets, useTargetStore } from '../../src/store/useTargetStore'
import { palette } from '../../src/utils/tokens'

// Spec: docs/superpowers/specs/2026-12-18-design-refresh-design.md §1 — opens on Home.
export const unstable_settings = { initialRouteName: 'dashboard' }

// RA-37: show a waiting achievement once the tabs are in front and no sheet covers them.
function useMoment() {
  const focused = useIsFocused()
  const router = useRouter()
  const ready = useNews(s => (s.moment !== null || s.targets.length > 0) && !s.hold)
  const [front, setFront] = useState(AppState.currentState !== 'background')  // not unseen: the user can leave while a run is loading
  useEffect(() => {
    const sub = AppState.addEventListener('change', x => setFront(x !== 'background'))
    return () => sub.remove()
  }, [])
  useEffect(() => {
    if (!focused || !ready || !front) return
    const t = setTimeout(() => router.push('/achievements/new'), 600)  // iOS drops a modal opened while another is still closing
    return () => clearTimeout(t)
  }, [focused, ready, front])
}

// RA-59: a tapped message opens its page over the tabs. Here, because the tabs only exist after login and onboarding.
function useTaps() {
  const router = useRouter()
  const focused = useIsFocused(), now = useRef(focused)
  now.current = focused
  useEffect(() => onMessages((data, button) => { const pressed = Date.now(); press(button, data, route => {
    const to = route as Href
    if (now.current) return router.navigate(to)
    if (Date.now() - pressed > 4000) return  // a slow connection: the user opened something meanwhile and may be typing
    router.dismissAll()  // pages and sheets over the tabs: iOS would open the new one behind a sheet
    setTimeout(() => router.navigate(to), 600)
  }) }, () => { reloadPeople(); syncNow() }), [])
}

// RA-48: the server adds up the time per zone of a shared run; it needs the zones this phone works out.
function useSavedZones() {
  const profile = useProfileStore(s => s.profile)
  const now = JSON.stringify(useZoneStarts())
  const saved = JSON.stringify(profile?.zone_starts ?? null)
  const ready = profile?.zone_method != null  // the zones form is done (also: the profile was pulled)
  useEffect(() => {
    if (ready && now !== saved) useProfileStore.getState().save(profile.id, { zone_starts: JSON.parse(now) })
  }, [ready, now, saved])
}

// RA-54: a coach sees the progress of their targets in the trainee's weeks, so a week start that was never chosen is saved once.
function useSavedWeek() {
  const profile = useProfileStore(s => s.profile)
  const coached = useTargetStore(s => s.targets.some(t => t.set_by))
  const id = coached && profile?.zone_method != null && profile.week_start == null ? profile.id : null  // zone_method: the profile was pulled
  useEffect(() => { if (id) useProfileStore.getState().save(id, { week_start: unitsNow().weekStart }) }, [id])
}

export default function TabLayout() {
  useMoment()
  useTaps()
  useSavedZones()
  useSavedWeek()
  const newTargets = useNewTargets()
  const coachRequests = useCoachStore(s => s.home?.received.length ?? 0)  // RA-49
  const news = useFriendsStore(s => waiting(s.home, coachRequests, newTargets))
  const [dotIcon, setDotIcon] = useState<DotIcon | null>(null)  // People with a small red dot; until it is drawn, iOS's own badge
  return (
    <>
    {news && !dotIcon && <DrawDotIcon onReady={setDotIcon} />}
    <NativeTabs tintColor={palette.runningStrong} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="dashboard">
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="runs">
        <NativeTabs.Trigger.Icon sf="figure.run" />
        <NativeTabs.Trigger.Label>Runs</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="health">
        <NativeTabs.Trigger.Icon sf={{ default: 'heart', selected: 'heart.fill' }} />
        <NativeTabs.Trigger.Label>Health</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="people" accessibilityLabel={news ? 'People, something new' : undefined}>
        {news && dotIcon
          ? <NativeTabs.Trigger.Icon src={dotIcon} renderingMode="original" />
          : <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} />}
        <NativeTabs.Trigger.Label>People</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!news || !!dotIcon} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Icon sf="ellipsis" />
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
    </>
  )
}
