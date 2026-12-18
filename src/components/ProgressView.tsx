// Progress side of the Runs tab: Targets (with New target), then Achievements.
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { buttons, colors, fonts } from '../utils/tokens'
import { AchievementsGrid } from './AchievementsGrid'
import { TargetsList } from './TargetsList'

export function ProgressView() {
  const router = useRouter()
  return (
    <ScrollView style={s.screen} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <View style={s.head}>
        <Text style={s.title}>Targets</Text>
        <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push({ pathname: '/targets/edit', params: {} })}>
          <Text style={buttons.primaryText}>New target</Text>
        </TouchableOpacity>
      </View>
      <TargetsList />
      <Text style={[s.title, { marginTop: 28 }]}>Achievements</Text>
      <AchievementsGrid />
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:  { flex: 1, backgroundColor: colors.bgApp },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32, gap: 10 },
  head:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title:   { fontFamily: fonts.body, fontSize: 20, fontWeight: '600', color: colors.textPrimary },
})
