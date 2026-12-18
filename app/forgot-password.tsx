import { useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { buttons, font, palette, shape } from '../src/utils/tokens'
import { resetPassword } from '../src/api/auth'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy,  setBusy]  = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent,  setSent]  = useState(false)

  const submit = async () => {
    if (!email.trim() || busy) return
    setBusy(true); setError(null)
    const err = await resetPassword(email.trim())
    setBusy(false)
    if (err) setError(err)
    else setSent(true)  // same message whether or not the account exists
  }

  return (
    <View style={s.screen}>
      <Text style={s.title}>Reset password</Text>
      {sent ? (
        <Text style={s.body}>If an account exists for {email.trim()}, we sent a reset link. Open it on this phone.</Text>
      ) : (
        <>
          <Text style={s.body}>Enter your email and we'll send you a link to set a new password.</Text>
          <TextInput
            style={s.input}
            placeholder="your@email.com"
            placeholderTextColor={palette.inkTertiary}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={submit}
          />
          {error && <Text style={s.error}>{error}</Text>}
          <TouchableOpacity style={[buttons.primary, s.cta]} onPress={submit} activeOpacity={0.82}>
            <Text style={buttons.primaryText}>{busy ? 'Sending…' : 'Send reset link'}</Text>
          </TouchableOpacity>
        </>
      )}
      <TouchableOpacity style={buttons.link} onPress={() => router.back()} activeOpacity={0.7}>
        <Text style={buttons.linkText}>Back to log in</Text>
      </TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  screen: { ...shape.screen, justifyContent: 'center', paddingHorizontal: 32, gap: 14 },
  title:  font.section,
  body:   font.support,
  input:  shape.field,
  error:  { ...font.caption, color: palette.danger },
  cta:    { height: 50 },
})
