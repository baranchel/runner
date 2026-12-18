// RA-37: all badges, grouped by family. Opened from Home and the achievement moment; the grid is shared with the Progress side of the Runs tab.
// Header comes from the root stack. Spec: docs/superpowers/specs/2026-12-15-achievements-design.md
import { ScrollView } from 'react-native'
import { Stack } from 'expo-router'
import { AchievementsGrid } from '../../src/components/AchievementsGrid'
import { shape } from '../../src/utils/tokens'

export default function AchievementsPage() {
  return (
    <>
      <Stack.Screen options={{ title: 'Achievements' }} />
      <ScrollView style={shape.screen} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={shape.content}>
        <AchievementsGrid />
      </ScrollView>
    </>
  )
}
