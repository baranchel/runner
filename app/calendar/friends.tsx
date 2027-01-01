// RA-68: add friends to a race of mine. Who has it already or hasn't answered shows how it stands; who isn't running can be asked again.
// Without that answer from the server everyone can be picked: it leaves out who is in already.
import { useCallback, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { PeopleBones, PersonRow } from '../../src/components/Person'
import { Skeleton } from '../../src/components/Skeleton'
import { Check, Group } from '../../src/components/ui'
import { runnersOf, runnerText } from '../../src/races/races'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { useUnits } from '../../src/store/useProfileStore'
import { useMine, useRaceStore, useRunners } from '../../src/store/useRaceStore'
import { font, shape } from '../../src/utils/tokens'

const WRONG = {
  gone: ['Not saved yet', "This race isn't on the server yet. Try again in a moment."],
  over: ['Too late', 'This race is over or cancelled.'],
  full: ['Too many friends', 'You can add up to 20 friends to a race.'],
} as const

export default function AddFriends() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { dist } = useUnits()
  const mine = useMine().find(m => m.row.id === id), people = useRunners()
  const friends = useFriendsStore(s => s.home?.friends), failed = useFriendsStore(s => s.homeFailed)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => { useFriendsStore.getState().loadHome(); useRaceStore.getState().loadHome() }, [])
  useFocusEffect(load)
  if (!mine) return null   // removed meanwhile

  const runners = runnersOf(mine, people)
  const save = async () => {
    if (busy) return
    setBusy(true)
    const res = await useRaceStore.getState().invite(mine.row.id, picked)
    setBusy(false)
    if (res === 'ok') return router.back()
    const [title, text] = res ? WRONG[res] : ["Couldn't add your friends", 'Check your connection and try again.']
    Alert.alert(title, text)
  }
  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content}>
      <Stack.Toolbar placement="left"><Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button></Stack.Toolbar>
      <Stack.Toolbar placement="right"><Stack.Toolbar.Button variant="done" disabled={busy || !picked.length} onPress={save}>Add</Stack.Toolbar.Button></Stack.Toolbar>
      {!friends ? (failed
        ? <TouchableOpacity onPress={load} accessibilityRole="button"><Text style={s.empty}>Couldn't load your friends. Check your connection, then tap to try again.</Text></TouchableOpacity>
        : <Skeleton><PeopleBones n={4} inset={66} row={s.row} /></Skeleton>
      ) : friends.length === 0 ? <Text style={s.empty}>You have no friends in Soleprint yet. Add them in the People tab.</Text> : (
        <Group inset={66} note="They get this race on their Home and choose whether they're in. You see each other's distance, never the target time.">
          {friends.map(({ person: p }) => {
            const r = runners.find(x => x.person.id === p.id), free = !r || r.state === 'out', on = picked.includes(p.id)
            return (
              <TouchableOpacity key={p.id} disabled={!free || busy} activeOpacity={0.6} onPress={() => setPicked(on ? picked.filter(x => x !== p.id) : [...picked, p.id])}
                accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !free }}>
                <PersonRow name={p.name} photo={p.photo} sub={r ? runnerText(r, dist) : p.username && `@${p.username}`} style={s.row}>{free && <Check on={on} />}</PersonRow>
              </TouchableOpacity>
            )
          })}
        </Group>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12 },
  row:     { paddingHorizontal: 16, paddingVertical: 10 },
  empty:   { ...font.support, textAlign: 'center', marginTop: 40 },
})
