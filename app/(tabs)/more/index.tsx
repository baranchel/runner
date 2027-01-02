// More tab: the user's photo or initials and name on top, then grouped settings rows.
import { useCallback, useState } from 'react'
import { ActionSheetIOS, Alert, Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack, useFocusEffect, useRouter } from 'expo-router'
import Animated from 'react-native-reanimated'
import { expo } from '../../../app.json'
import { signOut, deleteAccount } from '../../../src/api/auth'
import { savePhoto } from '../../../src/api/photos'
import { pickPhoto } from '../../../src/components/pickPhoto'
import { useAuthStore } from '../../../src/store/useAuthStore'
import { clearAll, pendingCount, setLocalPhoto } from '../../../src/db/queries'
import { syncNow } from '../../../src/db/sync'
import { needsHealthPrompt } from '../../../src/healthkit/permissions'
import { clearMessages, forget, stay } from '../../../src/notify/native'
import { coming, inWords, leftTo } from '../../../src/races/races'
import { useMine } from '../../../src/store/useRaceStore'
import { useProfileStore, useUnits } from '../../../src/store/useProfileStore'
import { FacePhoto, PersonTop, usePersonScroll } from '../../../src/components/Person'
import { Group, Row } from '../../../src/components/ui'
import { buttons, font, groupColors, palette, shape } from '../../../src/utils/tokens'

const { version } = expo

export default function More() {
  const router = useRouter()
  const profile = useProfileStore(s => s.profile)
  const units = useUnits()
  const name = [profile?.first_name, profile?.last_name].map(n => n?.trim()).filter(Boolean).join(' ')
  const { onScroll, scrolled, under } = usePersonScroll()
  const openInfo = () => router.push({ pathname: '/personal-info', params: { mode: 'edit' } })

  const next = coming(useMine(), Date.now())[0], toGo = next && leftTo(next, Date.now())

  const [error,      setError]      = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [typed,      setTyped]      = useState('')
  const [busy,       setBusy]       = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const userId = useAuthStore(s => s.session?.user.id)
  const [savingPhoto, setSavingPhoto] = useState(false)
  const failed = () => Alert.alert("Couldn't save the photo", 'Check your connection and try again.')

  const setPhoto = async (from: 'camera' | 'library' | null) => {
    if (!userId || savingPhoto) return
    setSavingPhoto(true)
    try {
      const uri = from ? await pickPhoto(from) : null
      if (from && !uri) return  // cancelled
      const saved = await savePhoto(userId, uri)
      if (!saved) return failed()
      if (useAuthStore.getState().session?.user.id !== userId) return  // logged out meanwhile: write nothing
      setLocalPhoto(userId, saved.path)
      useProfileStore.getState().load()
    } catch (e) {
      console.warn('[photo]', e)
      failed()
    } finally {
      setSavingPhoto(false)
    }
  }

  const [whole, setWhole] = useState(false)   // my photo on the full screen
  const photoMenu = () => {
    const has = !!profile?.photo
    const options = ['Take photo', 'Choose from library', ...(has ? ['View photo', 'Remove photo'] : []), 'Cancel']
    ActionSheetIOS.showActionSheetWithOptions(
      { options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: has ? 3 : undefined },
      i => { if (i === 0) setPhoto('camera'); else if (i === 1) setPhoto('library'); else if (i === 2 && has) setWhole(true); else if (i === 3 && has) setPhoto(null) },
    )
  }

  const [canConnect, setCanConnect] = useState(false)
  // Tab stays mounted, so re-check on every focus (the user may have just connected).
  useFocusEffect(useCallback(() => { needsHealthPrompt().then(setCanConnect) }, []))

  // gate redirects to login on success; an explicit logout wipes the phone's copy
  const wipe = () => { clearMessages(); clearAll() }
  const doLogOut = async () => {
    await forget()  // while the server still knows us
    const err = await signOut()
    if (err) stay()
    else wipe()
    setError(err)
  }

  // Try to upload first; warn if changes would be lost.
  const logOut = async () => {
    if (loggingOut || savingPhoto) return
    setError(null); setLoggingOut(true)
    await syncNow()
    setLoggingOut(false)
    if (pendingCount() === 0) return doLogOut()
    Alert.alert(
      'Unsynced changes',
      "Some changes haven't reached the cloud yet. Logging out now will lose them.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log out anyway', style: 'destructive', onPress: doLogOut },
      ],
    )
  }

  const remove = async () => {
    if (typed !== 'DELETE' || busy || savingPhoto) return
    setBusy(true); setError(null)
    const err = await deleteAccount()
    setBusy(false)
    if (err) setError(err)  // on success the gate redirects to login
    else wipe()
  }

  const healthHelp = () => Alert.alert('Apple Health',
    'Runs missing? Open the iPhone Settings app → Health → Data Access & Devices → Soleprint, and turn on all categories. ' +
    'New runs are imported when you open the app or pull down on Runs.')

  return (
    <>
    <Stack.Screen options={{ title: under ? name || 'Your profile' : '' }} />
    <Animated.ScrollView onScroll={onScroll} contentInsetAdjustmentBehavior="automatic" style={s.safe} contentContainerStyle={s.content}>
      <PersonTop name={name} photo={profile?.photo} username={profile?.username ?? undefined} scrolled={scrolled}
        onCircle={photoMenu} onName={openInfo} busy={savingPhoto} />
      {!!profile?.photo && <FacePhoto photo={profile.photo} visible={whole} onClose={() => setWhole(false)} />}

      <Group>
        <Row label="Personal info" tile={{ name: 'person.fill', color: palette.inkSecondary }} chevron onPress={openInfo} />
      </Group>

      <Group title="Training">
        <Row label="Calendar" tile={{ name: 'calendar', color: palette.running }} value={next && toGo ? `${next.code} in ${inWords(toGo)}` : undefined} chevron onPress={() => router.push('/calendar')} />
        <Row label="Heart-rate zones" tile={{ name: 'heart.text.square.fill', color: groupColors.heart }} chevron
          onPress={() => router.push({ pathname: '/hr-zones', params: { mode: 'edit' } })} />
        <Row label="Run types" tile={{ name: 'paintpalette.fill', color: palette.running }} chevron onPress={() => router.push('/run-types')} />
      </Group>

      <Group title="Gear">
        <Row label="My shoes" tile={{ name: 'shoeprints.fill', color: palette.running }} chevron onPress={() => router.push('/shoes')} />
      </Group>

      <Group title="Connections">
        <Row label="Apple Health" left={<Image source={require('../../../assets/apple-health.png')} style={s.logo} />}
          value={canConnect ? 'Connect' : 'Connected'} chevron
          onPress={canConnect ? () => router.push({ pathname: '/health-access', params: { mode: 'edit' } }) : healthHelp} />
      </Group>

      <Group title="App">
        <Row label="Notifications" tile={{ name: 'bell.fill', color: palette.running }} chevron onPress={() => router.push('/notifications')} />
        <Row label="Preferences" tile={{ name: 'slider.horizontal.3', color: palette.inkSecondary }}
          value={`${units.dist} · ${units.temp === 'f' ? '°F' : '°C'}`} chevron onPress={() => router.push('/preferences')} />
      </Group>

      <Group title="Account">
        <Row label={loggingOut ? 'Syncing…' : 'Log out'} onPress={logOut} />
        <Row label="Delete account" danger onPress={() => setConfirming(true)} />
      </Group>

      {confirming && (
        <View style={s.dangerBox}>
          <Text style={font.support}>This permanently deletes your account and all your data. This can't be undone.</Text>
          <Text style={font.support}>Type DELETE to confirm.</Text>
          <TextInput style={s.input} value={typed} onChangeText={setTyped}
            autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" placeholderTextColor={palette.inkTertiary} />
          <TouchableOpacity style={[s.dangerBtn, typed !== 'DELETE' && { opacity: 0.5 }]}
            onPress={remove} disabled={typed !== 'DELETE' || busy || savingPhoto} activeOpacity={0.82}>
            <Text style={buttons.primaryText}>{busy ? 'Deleting…' : 'Delete my account'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={buttons.link} onPress={() => { setConfirming(false); setTyped('') }} activeOpacity={0.7} hitSlop={8}>
            <Text style={[buttons.linkText, { textAlign: 'center' }]}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}

      {error && <Text style={s.error}>{error}</Text>}

      <View style={s.about} accessible accessibilityLabel={`Soleprint, version ${version}`}>
        <Image source={require('../../../assets/icon.png')} style={s.aboutIcon} />
        <Text style={[font.support, { fontWeight: '600', color: palette.ink }]}>Soleprint</Text>
        <Text style={font.caption}>Version {version}</Text>
      </View>
    </Animated.ScrollView>
    </>
  )
}

const s = StyleSheet.create({
  safe:     shape.screen,
  content:  { ...shape.content, paddingTop: 12, gap: 20 },

  logo:           { width: 29, height: 29, borderRadius: 7 },

  about:         { alignItems: 'center', gap: 4, marginTop: 12 },
  aboutIcon:     { width: 56, height: 56, borderRadius: 13, marginBottom: 4 },

  dangerBox:     { ...shape.card, gap: 10 },
  input:         shape.fieldInCard,
  dangerBtn:     { ...buttons.primary, backgroundColor: palette.danger, paddingVertical: 14 },
  error:         { ...font.caption, color: palette.danger },
})
