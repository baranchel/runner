import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { GettingRuns } from '../src/components/RunnerEndless'
import { RunnerLap } from '../src/components/RunnerLap'
import { RunsFromPicker } from '../src/components/RunsFromPicker'
import { changeRunsFrom, importNewRuns } from '../src/healthkit/importRuns'
import { requestHealthAccess, skipHealth } from '../src/healthkit/permissions'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore } from '../src/store/useProfileStore'
import { buttons, font, shape } from '../src/utils/tokens'

// After login: why we need Apple Health + from which day to use runs → iOS prompt → first import → Dashboard.
// While it imports the page is the runner (RA-74): from behind until the number of runs is known, then the lap.
// Then index sends the user on: personal info (RA-11) if not filled yet, else Dashboard.
export default function HealthAccess() {
  const router = useRouter()
  const navigation = useNavigation()
  const editing = useLocalSearchParams<{ mode?: string }>().mode === 'edit'  // from More: native bar with Back
  const [step, setStep] = useState<'ask' | 'waiting' | 'loading' | 'done'>('ask')
  const [late, setLate] = useState(false)                  // loading for a while: a quick import shows no runner
  const [count, setCount] = useState<Count | null>(null)   // null = the number isn't known yet

  const userId = useAuthStore(s => s.session?.user.id)
  const saved = useProfileStore(s => s.profile?.runs_from ?? null)   // set on another phone → shown as the choice
  const [picked, setPicked] = useState<string | null>()              // undefined = not touched
  const from = picked === undefined ? saved : picked

  const done = () => (router.canGoBack() ? router.back() : router.replace('/'))  // Settings → back; onboarding → index

  const connect = async () => {
    if (step !== 'ask') return
    setStep('waiting')
    try {
      if (userId && from !== saved) await changeRunsFrom(userId, from)  // before the import, so older runs are never read in
      await requestHealthAccess()
      setStep('loading')
      const began = Date.now()
      let some = false
      setTimeout(() => setLate(true), LATE_MS)
      await importNewRuns((n, total) => {
        if (!total) return
        some = true
        setCount(c => (c && n / total < c.n / c.total ? c : { n, total }))   // a second pass must not take the runner back
      })
      if (some && Date.now() - began > LATE_MS) {
        setStep('done')
        await new Promise(r => setTimeout(r, CHECK_MS))
      }
    } finally {
      // never strand the user here (both calls already swallow errors); from More they may have gone back meanwhile
      if (!editing || navigation.isFocused()) done()
    }
  }

  const later = () => { skipHealth(); done() }

  if (step === 'done' || step === 'loading') return late && count ? <Importing count={count} finished={step === 'done'} /> : <GettingRuns />
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.container} contentInsetAdjustmentBehavior="automatic">
      <Text style={s.title}>Connect Apple Health</Text>
      <Text style={s.body}>
        Soleprint builds your run history from Apple Health: your runs and their routes, heart rate, splits and body data.
        It only reads and never changes anything in Apple Health. Routes stay on this phone unless you let a friend or coach see your maps.
      </Text>
      <Text style={s.question}>Which runs should count?</Text>
      <RunsFromPicker value={from} onChange={setPicked} disabled={step !== 'ask'} />
      <Text style={s.hint}>
        If Apple asks how much data to share, choose all time. {from ? 'We take care of the rest: runs before your date are left out.' : 'You can set a start date later in Preferences.'}
      </Text>
      <TouchableOpacity style={[buttons.primary, s.cta]} onPress={connect} activeOpacity={0.82}>
        <Text style={buttons.primaryText}>{step === 'ask' ? 'Connect' : 'Waiting for Apple Health…'}</Text>
      </TouchableOpacity>
      {step === 'ask' && !editing && (
        <TouchableOpacity onPress={later} activeOpacity={0.7}>
          <Text style={s.later}>Not now</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

interface Count { n: number; total: number }
const LATE_MS = 500
const CHECK_MS = 600   // how long the check stands (Bar, 2027-01-01)

function Importing({ count: { n, total }, finished }: { count: Count; finished: boolean }) {
  const width = Math.min(300, useWindowDimensions().width - 64)
  return (
    <View style={[shape.screen, s.importing]}>
      <RunnerLap done={n / total} width={width} stroke={14} size={38} label="Importing your runs" finished={finished}>
        <Text style={font.number} maxFontSizeMultiplier={1.3}>{n}</Text>
        <Text style={font.caption} maxFontSizeMultiplier={1.3}>of {total} {total === 1 ? 'run' : 'runs'}</Text>
      </RunnerLap>
      <Text style={font.support}>Importing your runs</Text>
    </View>
  )
}

const s = StyleSheet.create({
  importing: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  screen:    shape.screen,
  container: { ...shape.content, flexGrow: 1, paddingVertical: 24, justifyContent: 'center', gap: 16 },
  title:     font.number,
  body:      font.support,
  question:  { ...font.bodyStrong, marginTop: 8 },
  hint:      font.caption,
  cta:       { marginTop: 12, height: 50, alignSelf: 'stretch' },
  later:     { ...font.link, textAlign: 'center', paddingVertical: 14 },
})
