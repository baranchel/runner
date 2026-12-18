// Progress side of the Runs tab: the consistency heatmap, Targets (with New target), then Achievements.
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { buttons, font, shape } from '../utils/tokens'
import { AchievementsGrid } from './AchievementsGrid'
import { Heatmap } from './Heatmap'
import { TargetsList } from './TargetsList'
import { Section } from './ui'

export function ProgressView() {
  const router = useRouter()
  return (
    <ScrollView style={shape.screen} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <Section title="Consistency" />
      <Heatmap />
      <View style={s.head}>
        <Text style={font.section} accessibilityRole="header">Targets</Text>
        <TouchableOpacity style={buttons.primary} activeOpacity={0.82} onPress={() => router.push({ pathname: '/targets/edit', params: {} })}>
          <Text style={buttons.primaryText}>New target</Text>
        </TouchableOpacity>
      </View>
      <TargetsList />
      <Section title="Achievements" />
      <AchievementsGrid />
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12 },
  head:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12 },
})
