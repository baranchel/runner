// RA-69: the cards of the recap one by one, each to share as a picture. From the ••• menu of the story (app/recap/[year].tsx).
// A page of its own: a bar that comes and goes in a full-screen page makes iOS build that page again, and it forgets everything.
import { useRef, useState } from 'react'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CardDeck } from '../../../src/components/CardDeck'
import { RecapCard } from '../../../src/components/RecapCard'
import { Segmented } from '../../../src/components/Segmented'
import { ShareActions } from '../../../src/components/ShareActions'
import type { Card, Look } from '../../../src/recap/cards'
import { joined } from '../../../src/recap/film'
import { LOOKS, useRecap } from '../../../src/recap/useRecap'
import { canShare, sharePicture } from '../../../src/share/share'
import { tapFeel } from '../../../src/utils/haptics'
import { font, palette, shape } from '../../../src/utils/tokens'

/** The finished card as Swift draws it. */
const still = (c: Card) => { const s = c.at(Infinity); return { ...s, lines: joined(s.lines) } }

export default function RecapCards() {
  const p = useLocalSearchParams<{ year: string; look?: string; hide?: string }>()   // as the story had them
  const router = useRouter()
  const bottom = useSafeAreaInsets().bottom
  const [look, setLook] = useState<Look>(p.look === 'light' ? 'light' : 'bold')
  const [hide, setHide] = useState(p.hide === '1')   // the route
  const [at, setAt] = useState(0)
  const [moving, setMoving] = useState(false)
  const { cards, hasRoute } = useRecap(Number(p.year), look, hide)
  const card: Card | undefined = cards[Math.min(at, cards.length - 1)]

  const made = useRef<{ of: Card; file: string | null } | null>(null)
  const picture = async () => {
    if (!card) return null
    if (made.current?.of !== card) made.current = { of: card, file: await sharePicture(still(card)) }
    return made.current.file
  }
  return (
    <View style={[s.screen, { paddingBottom: bottom + 16 }]}>
      <Stack.Screen options={{ title: `Your ${p.year}` }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={() => router.back()} />
      </Stack.Toolbar>
      {card && (
        <>
          <Segmented options={LOOKS} value={look} onChange={setLook} />
          <CardDeck at={cards.indexOf(card)} onAt={i => { tapFeel(); setAt(i) }} onMoving={setMoving}>
            {cards.map(c => <RecapCard key={c.key} card={c} active={c === card} />)}
          </CardDeck>
          {/* always the same height, so the cards keep their size */}
          <View style={s.under}>
            <View style={s.dots} accessible accessibilityRole="adjustable" accessibilityLabel="Card" accessibilityValue={{ text: `${cards.indexOf(card) + 1} of ${cards.length}` }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={e => setAt(Math.max(0, Math.min(cards.length - 1, cards.indexOf(card) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
              {cards.map(c => <View key={c.key} style={[s.dot, c === card && s.here]} />)}
            </View>
            {card.key === 'longest' && hasRoute && (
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
  under:  { height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  hide:   { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dots:   { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  dot:    { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.inkQuaternary },
  here:   { backgroundColor: palette.runningStrong },
})
