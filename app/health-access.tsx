import { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { RunsFromPicker } from '../src/components/RunsFromPicker'
import { changeRunsFrom, importNewRuns } from '../src/healthkit/importRuns'
import { requestHealthAccess, skipHealth } from '../src/healthkit/permissions'
import { useAuthStore } from '../src/store/useAuthStore'
import { useProfileStore } from '../src/store/useProfileStore'
import { buttons, colors, fonts } from '../src/utils/tokens'

// After login: why we need Apple Health + from which day to use runs → iOS prompt → first import → Dashboard.
// Then index sends the user on: personal info (RA-11) if not filled yet, else Dashboard.
export default function HealthAccess() {
  const router = useRouter()
  const editing = useLocalSearchParams<{ mode?: string }>().mode === 'edit'  // from More: native bar with Back
  const [progress, setProgress] = useState<string | null>(null)

  const userId = useAuthStore(s => s.session?.user.id)
  const saved = useProfileStore(s => s.profile?.runs_from ?? null)   // set on another phone → shown as the choice
  const [picked, setPicked] = useState<string | null>()              // undefined = not touched
  const from = picked === undefined ? saved : picked

  const done = () => (router.canGoBack() ? router.back() : router.replace('/'))  // Settings → back; onboarding → index

  const connect = async () => {
    if (progress) return
    setProgress('Waiting for Apple Health…')
    try {
      if (userId && from !== saved) await changeRunsFrom(userId, from)  // before the import, so older runs are never read in
      await requestHealthAccess()
      setProgress('Importing your runs…')
      await importNewRuns((n, total) => setProgress(`Importing ${n} / ${total} runs`))
    } finally {
      done()  // never strand the user here (both calls already swallow errors)
    }
  }

  const later = () => { skipHealth(); done() }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.container} contentInsetAdjustmentBehavior="automatic">
      <Text style={s.title}>Connect Apple Health</Text>
      <Text style={s.body}>
        Soleprint builds your run history from Apple Health: your runs, heart rate, splits and body data.
        It only reads — it never writes to Apple Health.
      </Text>
      <Text style={s.question}>Which runs should count?</Text>
      <RunsFromPicker value={from} onChange={setPicked} disabled={!!progress} />
      <Text style={s.hint}>
        If Apple asks how much data to share, choose all time. {from ? 'We take care of the rest: runs before your date are left out.' : 'You can set a start date later in Preferences.'}
      </Text>
      <TouchableOpacity style={[buttons.primary, s.cta]} onPress={connect} activeOpacity={0.82}>
        <Text style={[buttons.primaryText, s.ctaText]}>{progress ?? 'Connect'}</Text>
      </TouchableOpacity>
      {!progress && !editing && (
        <TouchableOpacity onPress={later} activeOpacity={0.7}>
          <Text style={s.later}>Not now</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  screen:    { flex: 1, backgroundColor: colors.bgApp },
  container: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 24, justifyContent: 'center', gap: 18 },
  title:     { color: colors.textPrimary, fontFamily: fonts.body, fontSize: 25, fontWeight: '600' },
  body:      { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  question:  { color: colors.textPrimary, fontFamily: fonts.body, fontSize: 16, fontWeight: '600', marginTop: 8 },
  hint:      { color: colors.textDim, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  cta:       { marginTop: 12, paddingVertical: 15, alignSelf: 'stretch' },
  ctaText:   { fontSize: 15 },
  later:     { color: colors.textSecondary, fontFamily: fonts.body, fontSize: 15, fontWeight: '600', textAlign: 'center', paddingVertical: 12 },
})
