// Who gave kudos on one of my runs. Lives in this page only, like the comments.
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { runKudos } from '../../src/api/friends'
import { PeopleBones, PersonRow } from '../../src/components/Person'
import { Skeleton } from '../../src/components/Skeleton'
import { Group } from '../../src/components/ui'
import type { Person } from '../../src/friends/friends'
import { openPerson } from '../../src/friends/openPerson'
import { font, shape } from '../../src/utils/tokens'

export default function Kudos() {
  const { run } = useLocalSearchParams<{ run: string }>()
  const router = useRouter()
  const [people, setPeople] = useState<Person[] | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () => { setFailed(false); runKudos(run).then(res => (res ? setPeople(res.data) : setFailed(true))) }
  useEffect(load, [run])
  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content}>
      {failed && !people && <Text style={s.message} onPress={load} accessibilityRole="button">Couldn't load the kudos. Check your connection, then tap to try again.</Text>}
      {!failed && !people && <Skeleton><PeopleBones n={3} inset={66} row={s.row} /></Skeleton>}
      {people?.length === 0 && <Text style={s.message}>No kudos yet.</Text>}
      {!!people?.length && <Group inset={66}>{[...people].reverse().map(p => (
        <PersonRow key={p.id} name={p.name} photo={p.photo} sub={p.username && `@${p.username}`} style={s.row} onPress={() => openPerson(p, router)} />
      ))}</Group>}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 8 },
  message: { ...font.support, textAlign: 'center', marginTop: 40 },
  row:     { minHeight: 60, paddingHorizontal: 16, paddingVertical: 10 },
})
