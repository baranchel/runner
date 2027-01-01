// Asks once who may see maps: nothing is shown or uploaded before Done (spec 2026-12-19-friends-maps). Opens from the bell.
import { useCallback, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useNavigation, useRouter } from 'expo-router'
import { answerMaps } from '../../src/api/routes'
import { PeopleBones, PersonRow } from '../../src/components/Person'
import { Bone, Skeleton } from '../../src/components/Skeleton'
import { Chevron, Group } from '../../src/components/ui'
import { reloadPeople } from '../../src/friends/endLinks'
import { mapLinks, type Person } from '../../src/friends/friends'
import { uploadRoutes } from '../../src/routes/uploadRoutes'
import { useCoachStore } from '../../src/store/useCoachStore'
import { useFriendsStore } from '../../src/store/useFriendsStore'
import { buttons, font, palette, shape } from '../../src/utils/tokens'

const at = (p: Person) => (p.username ? `@${p.username}` : null)

export default function Maps() {
  const router = useRouter()
  const navigation = useNavigation()
  const home = useFriendsStore(s => s.home)
  const homeFailed = useFriendsStore(s => s.homeFailed)
  const coaches = useCoachStore(s => s.home?.coaches)
  const failed = useCoachStore(s => s.failed) || homeFailed
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  useFocusEffect(useCallback(() => { reloadPeople() }, []))   // also after removing a coach from here
  // Done tells the server which coaches were on the page, so both lists must be here first
  if (!home || !coaches) return failed ? (
    <TouchableOpacity onPress={reloadPeople} activeOpacity={0.7} accessibilityRole="button">
      <Text style={s.failed}>Couldn't load this page. Check your connection, then tap to try again.</Text>
    </TouchableOpacity>
  ) : (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <Skeleton style={s.bones}>
        <View><Bone text={font.body} /><Bone text={font.body} /><Bone text={font.body} w="40%" /></View>
        <PeopleBones n={3} title row={s.row} />
      </Skeleton>
    </ScrollView>
  )
  const links = mapLinks(home)
  const on = (id: string, now: boolean) => changed[id] ?? now

  const done = async () => {
    if (busy) return
    setBusy(true)
    const res = await answerMaps(links.filter(({ link: l }) => on(l.person.id, l.shares!.includes('route'))).map(x => x.link.person.id), coaches.map(c => c.id))
    setBusy(false)
    if (!res) return Alert.alert("Couldn't save", 'Check your connection and try again.')
    useFriendsStore.getState().loadHome()
    uploadRoutes(true)
    if (navigation.isFocused()) router.back()
  }

  return (
    <ScrollView style={shape.screen} contentContainerStyle={s.content} contentInsetAdjustmentBehavior="automatic">
      <Text style={font.body}>A map shows the whole route, with the start and the end. People can see where you live from it.</Text>
      {coaches.length > 0 && (
        <Group title={coaches.length === 1 ? 'Your coach' : 'Your coaches'}>
          {coaches.map(c => {
            const first = c.name.split(' ')[0]
            return (
              <TouchableOpacity key={c.id} style={s.coach} activeOpacity={0.6} accessibilityRole="button" accessibilityHint={`Opens ${first}'s page`}
                onPress={() => router.push({ pathname: '/person/[id]', params: { id: c.id, name: c.name, photo: c.photo ?? '', username: c.username ?? '' } })}>
                <PersonRow name={c.name} photo={c.photo} sub={at(c)}><Chevron /></PersonRow>
                <Text style={font.support}>
                  {first} coaches you and sees all your runs. From now on that includes the map, with where you were at each moment. If you don't want that, remove {first} as your coach.
                </Text>
              </TouchableOpacity>
            )
          })}
        </Group>
      )}
      {links.length > 0 && (
        <Group title="Friends">
          {links.map(({ link: l, waiting }) => (
            <PersonRow key={l.person.id} style={s.row} name={l.person.name} photo={l.person.photo} sub={waiting ? 'Request sent' : at(l.person)}>
              <Switch value={on(l.person.id, l.shares!.includes('route'))} onValueChange={v => setChanged(c => ({ ...c, [l.person.id]: v }))} disabled={busy}
                accessibilityLabel={`${l.person.name} sees maps`} trackColor={{ true: palette.running, false: palette.fill }} ios_backgroundColor={palette.fill} />
            </PersonRow>
          ))}
        </Group>
      )}
      <TouchableOpacity style={[buttons.primary, s.cta, busy && { opacity: 0.5 }]} onPress={done} disabled={busy} activeOpacity={0.82} accessibilityRole="button">
        <Text style={buttons.primaryText}>Done</Text>
      </TouchableOpacity>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  content: { ...shape.content, paddingTop: 12, gap: 20 },
  coach:   { padding: 16, gap: 10 },
  row:     { paddingVertical: 10, paddingHorizontal: 16, minHeight: 52 },
  cta:     { paddingVertical: 15 },
  bones:   { gap: 20 },
  failed:  { ...font.support, textAlign: 'center', marginTop: 160, paddingHorizontal: 32 },
})
