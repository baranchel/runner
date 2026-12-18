import { useEffect, useRef, useState } from 'react'
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { buttons, font, palette, shape } from '../src/utils/tokens'
import { exchangeAuthCode } from '../src/api/auth'

// Opened by the email-confirmation link: chronodrom://auth-callback?code=…
export default function AuthCallback() {
  const { code } = useLocalSearchParams<{ code?: string }>()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)  // the code is single-use; never exchange twice

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (!code) { setError('Link expired. Request a new one'); return }
    exchangeAuthCode(code).then(err => (err ? setError(err) : router.replace('/')))
  }, [code])

  return (
    <View style={s.screen}>
      {error ? (
        <>
          <Text style={s.error}>{error}</Text>
          <TouchableOpacity style={buttons.link} onPress={() => router.replace('/')} activeOpacity={0.7}>
            <Text style={buttons.linkText}>Back to log in</Text>
          </TouchableOpacity>
        </>
      ) : (
        <ActivityIndicator color={palette.runningStrong} />
      )}
    </View>
  )
}

const s = StyleSheet.create({
  screen: { ...shape.screen, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 32 },
  error:  { ...font.support, color: palette.danger, textAlign: 'center' },
})
