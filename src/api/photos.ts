// RA-71: profile photos, bucket `avatars`, one folder per user. Server first, like claimUsername.
import { File } from 'expo-file-system'
import { randomUUID } from 'expo-crypto'
import { supabase } from './supabase'

const bucket = () => supabase.storage.from('avatars')

export const photoUrl = (path: string) => bucket().getPublicUrl(path).data.publicUrl

const within = <T>(p: PromiseLike<T>) => Promise.race([p, new Promise<null>(r => setTimeout(() => r(null), 20_000))])

/** Deletes the user's files except `keep`. false = something may be left. */
export async function deletePhotos(userId: string, keep?: string | null): Promise<boolean> {
  try {
    const list = await within(bucket().list(userId))
    if (!list || list.error) return false
    const old = list.data.map(f => `${userId}/${f.name}`).filter(p => p !== keep)
    if (!old.length) return true
    const gone = await within(bucket().remove(old))
    return !!gone && !gone.error
  } catch {
    return false
  }
}

/** uri null = remove. Returns the saved path, or null when the server didn't confirm the change. */
export async function savePhoto(userId: string, uri: string | null): Promise<{ path: string | null } | null> {
  try {
    const path = uri ? `${userId}/${randomUUID().toLowerCase()}.jpg` : null
    if (uri && path) {
      const up = await within(bucket().upload(path, await new File(uri).arrayBuffer(), { contentType: 'image/jpeg' }))
      if (!up || up.error) return null
    }
    const res = await within(supabase.from('profiles').update({ photo: path }).eq('user_id', userId).select('user_id'))
    if (!res || res.error || res.data?.length !== 1) {
      // Take the new file away only after a definite no. A lost reply (status 0, 408, 5xx) may still have been saved;
      // then the file stays, and the next good save clears leftovers.
      const refused = !!res && (!res.error || (res.status >= 400 && res.status < 500 && res.status !== 408))
      if (refused && path) await within(bucket().remove([path]))
      return null
    }
    await deletePhotos(userId, path)  // the old one, and leftovers of an earlier failure
    return { path }
  } catch {
    return null
  }
}
