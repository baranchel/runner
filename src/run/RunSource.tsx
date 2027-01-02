// RA-49: where the run screens (app/run/[id].tsx with its Splits / Zones / Segments, and RunCard) get their runs from.
// The user's own by default; a trainee's inside <RunSourceProvider>, read-only. Nothing is copied into the run store.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import type { TraineeShoe } from '../coach/coach'
import { RunScreenBones } from '../components/RunHeader'
import { useTraineeRoute } from '../coach/traineeRoutes'
import { theirPicture } from '../routes/picture'
import type { Pt } from '../routes/route'
import { useRoute } from '../routes/useRoute'
import type { ShoeRow } from '../shoes/shoes'
import { useCoachStore } from '../store/useCoachStore'
import { useZoneStarts } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import { useTypeMap } from '../store/useRunTypeStore'
import { useShoeStore } from '../store/useShoeStore'
import { useEffectiveSubTypes } from '../subtypes/useSubTypes'
import type { Run, RunType, SubType } from '../types'
import { buttons, font, palette } from '../utils/tokens'
import type { Starts } from '../utils/zones'

export interface RunSource {
  runs: Run[]                           // every run of the owner: run insights compare against them
  typeMap: Record<string, RunType>
  shoes: (ShoeRow | TraineeShoe)[]
  eff: Record<string, SubType | null>   // saved ?? detected sub-type per run
  readOnly: boolean                     // a trainee's run: no edit, type, shoe or badges; kudos can be given, and it can be compared with one of my own
  base: string                          // route of these run screens: '/run' or '/trainee/<id>/run'
  tid: string | null                    // whose runs: null = the user's own
  maps: boolean                         // routes can show: always for own runs, a trainee's once they were told that a coach sees them
}
type Given = RunSource & { starts: Starts }

const Ctx = createContext<Given | null>(null)
export const RunSourceProvider = Ctx.Provider

export function useRunSource(): RunSource {
  const given = useContext(Ctx)
  // always called, so the hook order never changes; ignored inside a provider
  const runs = useRunStore(s => s.runs)
  const typeMap = useTypeMap()
  const shoes = useShoeStore(s => s.shoes)
  const eff = useEffectiveSubTypes()
  return given ?? { runs, typeMap, shoes, eff, readOnly: false, base: '/run', tid: null, maps: true }
}

/** The owner's zone starts. Apart from useRunSource: working them out scans every run, and RunCard doesn't need them. */
export function useSourceStarts(): Starts {
  const given = useContext(Ctx)
  const own = useZoneStarts()
  return given?.starts ?? own
}

/** A run's route, and the name its street picture is kept under. reading = a trainee's that is not here yet. */
export function useSourceRoute(runId: string): { route: Pt[] | null; picture: string; reading: boolean } {
  const given = useContext(Ctx)
  const own = useRoute(given ? '' : runId)   // '' = no such run; both are always called, so the hook order never changes
  const theirs = useTraineeRoute(given?.maps ? given.tid : null, runId)
  return given?.tid ? { route: theirs ?? null, picture: theirPicture(given.tid, runId), reading: theirs === undefined } : { route: own, picture: runId, reading: false }
}

/** A trainee's runs as a source, once loaded; null = not loaded, or not my trainee any more. */
export function useTraineeSource(tid: string): Given | null {
  const set = useCoachStore(s => s.trainees[tid])
  return useMemo(() => (set && set !== 'gone' ? {
    runs: set.runs, typeMap: set.typeMap, shoes: set.shoes, starts: set.starts,
    eff: set.eff, readOnly: true, base: `/trainee/${tid}/run`, tid, maps: set.maps,
  } : null), [set, tid])
}

/** Wraps a run screen route under app/trainee/[tid]/run: the same screen, the trainee's runs. */
export function TraineeRuns({ children }: { children: ReactNode }) {
  const { tid, id } = useLocalSearchParams<{ tid: string; id: string }>()
  const source = useTraineeSource(tid)
  const gone = useCoachStore(s => s.trainees[tid] === 'gone')
  // RA-59: opened from a message, their runs may not be loaded yet, or were loaded before this run
  const missing = !gone && !source?.runs.some(r => r.id === id)
  const [state, setState] = useState<'loading' | 'done' | 'failed'>('loading')
  useEffect(() => {
    if (missing) useCoachStore.getState().loadTrainee(tid).then(ok => setState(ok ? 'done' : 'failed'))
  }, [missing, tid])
  if (missing && state === 'loading') return <RunScreenBones />
  if (missing && state === 'failed') return <Gone text="Couldn't load this run. Check your connection and try again." />
  if (!source || missing) return <Gone text={gone ? "This person isn't your trainee any more." : "This run isn't available any more."} />
  return <RunSourceProvider value={source}>{children}</RunSourceProvider>
}

export function Gone({ text }: { text: string }) {
  const router = useRouter()
  return (
    <View style={s.gone}>
      <Text style={s.goneText}>{text}</Text>
      <TouchableOpacity style={buttons.link} onPress={() => router.back()} activeOpacity={0.8}>
        <Text style={buttons.linkText}>Back</Text>
      </TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  gone:     { flex: 1, backgroundColor: palette.page, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  goneText: { ...font.support, textAlign: 'center' },
})
