// RA-59: what iOS allows, read again whenever the page or the app comes to the front (the user may come back from the iPhone settings).
import { useCallback, useState } from 'react'
import { AppState } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { permission, type Permission } from './native'

export function usePermission(): [Permission | null, () => void] {
  const [now, setNow] = useState<Permission | null>(null)
  const read = useCallback(() => { permission().then(setNow) }, [])
  useFocusEffect(useCallback(() => {
    read()
    const sub = AppState.addEventListener('change', s => { if (s === 'active') read() })
    return () => sub.remove()
  }, []))
  return [now, read]
}
