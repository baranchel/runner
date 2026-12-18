import { useEffect } from 'react';
import { Image, View, type ColorValue, type ImageSourcePropType } from 'react-native';
import { Tabs, useIsFocused, useRouter } from 'expo-router';
import { useNews } from '../../src/achievements/useAchievements';
import { useFriendsStore } from '../../src/store/useFriendsStore';
import { useCoachStore } from '../../src/store/useCoachStore';
import { useProfileStore, useZoneStarts } from '../../src/store/useProfileStore';
import { colors, fonts } from '../../src/utils/tokens';

// Spec: docs/superpowers/specs/2026-11-27-tab-layout-design.md — opens on Dashboard (middle).
export const unstable_settings = { initialRouteName: 'dashboard' };

const ICONS = {
  insights:  require('../../assets/tab-insights.png'),
  health:    require('../../assets/tab-health.png'),
  dashboard: require('../../assets/tab-dashboard.png'),
  runs:      require('../../assets/icon.png'),  // the runner (also the app icon; copy it to its own file if that changes)
  more:      require('../../assets/tab-more.png'),
};

function TabIcon({ src, color, dot }: { src: ImageSourcePropType; color: ColorValue; dot?: boolean }) {
  return (
    <View>
      <Image source={src} style={{ width: 22, height: 22, tintColor: color }} />
      {dot && <View style={{ position: 'absolute', top: -2, right: -6, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.lime }} />}
    </View>
  );
}

// tab-dashboard.png has its house ~8% right of centre (40 of 512 px); nudge it back. Remove if the PNG is re-exported centred.
const HOME_NUDGE = -40 / 512;

// Middle tab reads as "home": when active, ink glyph in a filled lavender circle.
function HomeIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
  if (!focused) return <Image source={ICONS.dashboard} style={{ width: 22, height: 22, tintColor: color, transform: [{ translateX: 22 * HOME_NUDGE }] }} />;
  return (
    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Image source={ICONS.dashboard} style={{ width: 18, height: 18, tintColor: colors.ink, transform: [{ translateX: 18 * HOME_NUDGE }] }} />
    </View>
  );
}

// RA-37: show a waiting achievement once the tabs are in front and no sheet covers them.
function useMoment() {
  const focused = useIsFocused();
  const router = useRouter();
  const ready = useNews(s => (s.moment !== null || s.targets.length > 0) && !s.hold);
  useEffect(() => {
    if (!focused || !ready) return;
    const t = setTimeout(() => router.push('/achievements/new'), 600);  // iOS drops a modal opened while another is still closing
    return () => clearTimeout(t);
  }, [focused, ready]);
}

// RA-48: the server adds up the time per zone of a shared run; it needs the zones this phone works out.
function useSavedZones() {
  const profile = useProfileStore(s => s.profile);
  const now = JSON.stringify(useZoneStarts());
  const saved = JSON.stringify(profile?.zone_starts ?? null);
  const ready = profile?.zone_method != null;  // the zones form is done (also: the profile was pulled)
  useEffect(() => {
    if (ready && now !== saved) useProfileStore.getState().save(profile.id, { zone_starts: JSON.parse(now) });
  }, [ready, now, saved]);
}

export default function TabLayout() {
  useMoment();
  useSavedZones();
  const friendNews = useFriendsStore(s => !!s.home && s.home.received.length + s.home.kudos.length > 0);
  const coachRequest = useCoachStore(s => (s.home?.received.length ?? 0) > 0);  // RA-49
  const waiting = friendNews || coachRequest;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: colors.bgCard, borderTopColor: colors.borderSubtle },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textGhost,
        tabBarLabelStyle: { fontFamily: fonts.body, fontSize: 11.5, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="insights" options={{ title: 'Insights', tabBarIcon: ({ color }) => <TabIcon src={ICONS.insights} color={color} /> }} />
      <Tabs.Screen name="health" options={{ title: 'Health', tabBarIcon: ({ color }) => <TabIcon src={ICONS.health} color={color} /> }} />
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard', tabBarIcon: ({ focused, color }) => <HomeIcon focused={focused} color={color} /> }} />
      <Tabs.Screen name="runs" options={{ title: 'Runs', tabBarAccessibilityLabel: waiting ? 'Runs, friends news' : undefined, tabBarIcon: ({ color }) => <TabIcon src={ICONS.runs} color={color} dot={waiting} /> }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: ({ color }) => <TabIcon src={ICONS.more} color={color} /> }} />
    </Tabs>
  );
}
