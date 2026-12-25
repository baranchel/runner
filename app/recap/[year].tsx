// RA-69: a year of running as cards that play, each to share as a picture. Spec 2026-12-25-year-recap.
// What they say: src/recap/recap.ts. What they look like: src/recap/cards.ts.
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CardDeck } from '../../src/components/CardDeck'
import { RecapCard } from '../../src/components/RecapCard'
import { Segmented } from '../../src/components/Segmented'
import { ShareActions } from '../../src/components/ShareActions'
import { recapDone } from '../../src/notify/native'
import { cardsOf, type Card, type Look } from '../../src/recap/cards'
import { yearFacts } from '../../src/recap/recap'
import { useRoute } from '../../src/routes/useRoute'
import { canShare, clearShare, sharePicture } from '../../src/share/share'
import { useUnits } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { useTypeMap } from '../../src/store/useRunTypeStore'
import { isoDate } from '../../src/utils/profile'
import { font, palette, shape } from '../../src/utils/tokens'

const LOOKS: { key: Look; label: string }[] = [{ key: 'bold', label: 'Bold' }, { key: 'light', label: 'Light' }]

export default function Recap() {
  const { year } = useLocalSearchParams<{ year: string }>()
  const router = useRouter()
  const bottom = useSafeAreaInsets().bottom
  const { dist } = useUnits()
  const runs = useRunStore(s => s.runs)
  const types = useTypeMap()
  const [look, setLook] = useState<Look>('bold')
  const [hide, setHide] = useState(false)   // the route
  const [at, setAt] = useState(0)
  const [moving, setMoving] = useState(false)
  useEffect(() => { clearShare(); recapDone(Number(year)) }, [])

  const facts = useMemo(() => yearFacts(runs, types, Number(year), isoDate(new Date())), [runs, types, year])
  const route = useRoute(facts?.longest.id ?? '')
  const cards = useMemo(() => (facts ? cardsOf(facts, look, dist, hide ? null : route) : []), [facts, look, dist, hide, route])
  const card: Card | undefined = cards[Math.min(at, cards.length - 1)]

  const made = useRef<{ of: Card; file: string | null } | null>(null)
  const picture = async () => {
    if (!card) return null
    if (made.current?.of !== card) made.current = { of: card, file: await sharePicture(card.at(Infinity)) }
    return made.current.file
  }

  return (
    <View style={[s.screen, { paddingBottom: bottom + 16 }]}>
      <Stack.Screen options={{ title: `Your ${year}` }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
      </Stack.Toolbar>
      {!card ? <Text style={s.none}>There aren't enough runs in {year} to look back on.</Text> : (
        <>
          <Segmented options={LOOKS} value={look} onChange={setLook} />
          <CardDeck at={cards.indexOf(card)} onAt={setAt} onMoving={setMoving}>
            {cards.map(c => <RecapCard key={c.key} card={c} active={c === card} />)}
          </CardDeck>
          {/* always the same height, so the cards keep their size */}
          <View style={s.under}>
            <View style={s.dots} accessible accessibilityRole="adjustable" accessibilityLabel="Card" accessibilityValue={{ text: `${cards.indexOf(card) + 1} of ${cards.length}` }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={e => setAt(Math.max(0, Math.min(cards.length - 1, cards.indexOf(card) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
              {cards.map(c => <View key={c.key} style={[s.dot, c === card && s.here]} />)}
            </View>
            {card.key === 'longest' && route && (
              <View style={s.hide}>
                <Text style={font.support}>Hide route</Text>
                <Switch value={hide} onValueChange={setHide} accessibilityLabel="Hide route" trackColor={{ true: palette.running }} />
              </View>
            )}
          </View>
          {canShare && <ShareActions file={picture} disabled={moving} />}
        </>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  screen: { ...shape.screen, paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  none:   { ...font.support, textAlign: 'center', paddingVertical: 24 },
  under:  { height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  hide:   { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dots:   { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  dot:    { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.inkQuaternary },
  here:   { backgroundColor: palette.runningStrong },
})
