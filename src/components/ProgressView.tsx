// Progress side of the Runs tab: the consistency heatmap, Targets (with New target), Achievements, then a recap of every year (RA-69).
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useRouter } from 'expo-router'
import { inShort } from '../recap/cards'
import { recapYears } from '../recap/recap'
import { useUnits } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import { isoDate } from '../utils/profile'
import { buttons, font, shape } from '../utils/tokens'
import { AchievementsGrid } from './AchievementsGrid'
import { Heatmap } from './Heatmap'
import { TargetsList } from './TargetsList'
import { Group, Row, Section } from './ui'

export function ProgressView() {
  const router = useRouter()
  const { dist } = useUnits()
  const years = recapYears(useRunStore(s => s.runs), isoDate(new Date()))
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
      {years.length > 0 && (
        <>
          <Section title="Your years" />
          <Group>
            {years.map(y => <Row key={y.year} label={String(y.year)} value={inShort(y, dist)} chevron onPress={() => router.push(`/recap/${y.year}`)} />)}
          </Group>
        </>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12 },
  head:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12 },
})
