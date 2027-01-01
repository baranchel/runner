// My photo (or initials) on the right of Home's bar. Opens More, where the photo and my details are.
import { StyleSheet, TouchableOpacity } from 'react-native'
import { useRouter } from 'expo-router'
import { useProfileStore } from '../store/useProfileStore'
import { Face } from './Person'

export function MyFace({ size }: { size: number }) {
  const profile = useProfileStore(s => s.profile)
  const name = [profile?.first_name, profile?.last_name].map(n => n?.trim()).filter(Boolean).join(' ')
  return <Face name={name} photo={profile?.photo} size={size} />
}

export function MeButton() {
  const router = useRouter()
  return (
    <TouchableOpacity style={s.btn} activeOpacity={0.6} hitSlop={4} onPress={() => router.navigate('/more')}
      accessibilityRole="button" accessibilityLabel="Your profile" accessibilityHint="Opens More">
      <MyFace size={34} />
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  btn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },   // as the bell
})
