import { useState } from 'react'
import { ScrollView, StyleSheet, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { theirsHref, useTheirs, type Theirs } from '../../src/compare/theirs'
import { CompareView, type Slot } from '../../src/components/CompareView'
import { MyRuns, PickSheet } from '../../src/components/PickSheet'
import { useZoneStarts } from '../../src/store/useProfileStore'
import { useRunStore } from '../../src/store/useRunStore'
import { ownSide } from '../../src/utils/compare'
import { font, shape } from '../../src/utils/tokens'

/** a = always one of my runs; b = mine, or someone else's (RA-53). */
interface Pair { a: string; b: string | Theirs }

// Entry from All runs' "Compare ›", Run Detail's sheet, and someone else's run (with owner and from): same view, runs pre-filled.
export default function CompareResult() {
  const p = useLocalSearchParams<{ a: string; b: string; owner?: string; from?: Theirs['from'] }>()
  const router = useRouter()
  const runs = useRunStore(s => s.runs)
  const starts = useZoneStarts()
  const [pair, setPair] = useState<Pair>(() => {
    if (p.owner && p.from) return { a: p.a, b: { owner: p.owner, from: p.from, id: p.b } }
    // two of my own: the newer run is A
    const day = (id: string) => runs.find(r => r.id === id)?.date ?? ''
    return day(p.b) > day(p.a) ? { a: p.b, b: p.a } : { a: p.a, b: p.b }
  })
  const [picking, setPicking] = useState<Slot>('a')
  const [open, setOpen] = useState(false)
  const other = typeof pair.b === 'string' ? null : pair.b
  const theirs = useTheirs(other)

  const runA = runs.find(r => r.id === pair.a), ownB = runs.find(r => r.id === pair.b)
  if (!runA || (!other && !ownB)) {
    return <ScrollView style={s.safe} contentInsetAdjustmentBehavior="automatic"><Text style={s.notFound}>Run not found</Text></ScrollView>
  }
  const got = theirs?.got
  const b = ownB ? ownSide(ownB, starts) : typeof got === 'object' ? got : null
  const note = got === 'gone' ? { text: "This run isn't available any more." }
    : got === 'failed' ? { text: "Couldn't load this run. Check your connection, then tap to try again.", onPress: theirs!.retry } : undefined

  const pick = (x: string | Theirs) => {
    setOpen(false)
    setPair(now => (picking === 'b' ? { ...now, b: x } : typeof x === 'string' ? { ...now, a: x } : now))
  }
  return (
    <>
      <CompareView a={ownSide(runA, starts)} b={b} people={!!other} note={note}
        onPick={slot => { setPicking(slot); setOpen(true) }}
        onOpen={slot => router.push(slot === 'b' && other ? theirsHref(other) : `/run/${slot === 'a' ? runA.id : ownB!.id}`)} />
      <PickSheet visible={open} title={picking === 'b' ? 'Select run B' : other ? 'Pick your run' : 'Select run A'} start={picking === 'b' && other ? 'people' : 'mine'}
        near={runA.distanceKm} onTheirs={picking === 'b' ? pick : undefined} onClose={() => setOpen(false)}>
        <MyRuns near={picking === 'a' && other ? b?.run.distanceKm : undefined} disabledIds={picking === 'a' ? (ownB ? [ownB.id] : []) : [runA.id]} onPick={pick} />
      </PickSheet>
    </>
  )
}

const s = StyleSheet.create({
  safe: shape.screen,
  notFound: { ...font.support, textAlign: 'center', marginTop: 20 },
})
