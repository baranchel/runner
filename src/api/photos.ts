// RA-71: profile photos, bucket `avatars`; RA-70: run photos, private bucket `run-photos`. One folder per user. Server first, like claimUsername.
import { File } from 'expo-file-system'
import { randomUUID } from 'expo-crypto'
import { supabase } from './supabase'

const bucket = () => supabase.storage.from('avatars')

export const photoUrl = (path: string) => bucket().getPublicUrl(path).data.publicUrl

const runBucket = () => supabase.storage.from('run-photos')
type Bucket = ReturnType<typeof bucket>

const within = <T>(p: PromiseLike<T>) => Promise.race([p, new Promise<null>(r => setTimeout(() => r(null), 20_000))])

/** Deletes the folder's files except `keep`, a page at a time. false = something may be left. */
async function clear(store: Bucket, folder: string, keep?: string | null, search?: string): Promise<boolean> {
  try {
    for (;;) {
      const list = await within(store.list(folder, { limit: 1000, search }))
      if (!list || list.error) return false
      const old = list.data.map(f => `${folder}/${f.name}`).filter(p => p !== keep)
      if (old.length) {
        const gone = await within(store.remove(old))
        if (!gone || gone.error) return false
      }
      if (list.data.length < 1000) return true
    }
  } catch {
    return false
  }
}
export const deletePhotos = (userId: string, keep?: string | null) => clear(bucket(), userId, keep)
/** For account deletion. The rows first: if the deletion fails afterwards, no run points at a file that is gone. */
export async function deleteRunPhotos(userId: string): Promise<boolean> {
  try {
    const res = await within(supabase.from('runs').update({ photo: null }).eq('user_id', userId).not('photo', 'is', null))
    return !!res && !res.error && clear(runBucket(), userId)
  } catch {
    return false
  }
}

/** Upload, then point the row at the file. false = the server didn't confirm. */
async function swap(store: Bucket, path: string | null, uri: string | null,
  write: () => PromiseLike<{ error: unknown; data: unknown[] | null; status: number }>): Promise<boolean> {
  if (uri && path) {
    const up = await within(store.upload(path, await new File(uri).arrayBuffer(), { contentType: 'image/jpeg' }))
    if (!up || up.error) return false
  }
  const res = await within(write())
  if (res && !res.error && res.data?.length === 1) return true
  // Take the new file away only after a definite no. A lost reply (status 0, 408, 5xx) may still have been saved;
  // then the file stays, and the next good save clears leftovers.
  const refused = !!res && (!res.error || (res.status >= 400 && res.status < 500 && res.status !== 408))
  if (refused && path) await within(store.remove([path]))
  return false
}

/** uri null = remove. Returns the saved path, or null when the server didn't confirm the change. */
export async function savePhoto(userId: string, uri: string | null): Promise<{ path: string | null } | null> {
  try {
    const path = uri ? `${userId}/${randomUUID().toLowerCase()}.jpg` : null
    if (!await swap(bucket(), path, uri, () => supabase.from('profiles').update({ photo: path }).eq('user_id', userId).select('user_id'))) return null
    await deletePhotos(userId, path)  // the old one, and leftovers of an earlier failure
    return { path }
  } catch {
    return null
  }
}

/** RA-70, the same for one run. The run must be on the server: the caller syncs first. */
export async function saveRunPhoto(userId: string, runId: string, uri: string | null): Promise<{ path: string | null } | null> {
  try {
    const id = runId.toLowerCase()
    const path = uri ? `${userId}/${id}_${randomUUID().toLowerCase()}.jpg` : null
    if (!await swap(runBucket(), path, uri, () => supabase.from('runs').update({ photo: path }).eq('user_id', userId).eq('id', id).select('id'))) return null
    await clear(runBucket(), userId, path, `${id}_`)
    return { path }
  } catch {
    return null
  }
}

// Addresses are asked for together: a list of cards mounts in one go.
let wanted = new Map<string, ((url: string | null) => void)[]>()
export function signedRunPhoto(path: string): Promise<string | null> {
  return new Promise(done => {
    if (!wanted.size) setTimeout(sign, 0)
    wanted.set(path, [...(wanted.get(path) ?? []), done])
  })
}
async function sign() {
  const batch = wanted
  wanted = new Map()
  const res = await Promise.resolve(within(runBucket().createSignedUrls([...batch.keys()], 3600))).catch(() => null)
  for (const [path, waiting] of batch) {
    const url = res?.data?.find(x => x.path === path && !x.error)?.signedUrl ?? null
    waiting.forEach(w => w(url))
  }
}
