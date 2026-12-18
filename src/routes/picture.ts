// The street map behind a route (local module modules/route-map). null in Expo Go and in builds before 1.3.0.
import { requireOptionalNativeModule } from 'expo'
import { File, Paths } from 'expo-file-system'
import type { Rect } from './route'

const native = requireOptionalNativeModule<{
  picture(name: string, rect: number[], size: number[]): Promise<string | null>
  clear(): void
}>('RouteMap')

/** File URL of a map made earlier, at once: a saved map must not wait in the queue behind new ones. */
export function savedPicture(name: string): string | null {
  if (!native) return null
  try {
    const f = new File(Paths.cache, 'route-maps', `${name}.jpg`)   // the folder RouteMapModule.swift writes to
    return f.exists ? f.uri : null
  } catch { return null }
}

let queue: Promise<unknown> = Promise.resolve()

/** File URL of the map, or null (no module, offline). One at a time; `wanted` = false when the row has scrolled away meanwhile. */
export function mapPicture(name: string, r: Rect, width: number, height: number, wanted: () => boolean): Promise<string | null> {
  if (!native) return Promise.resolve(null)
  const next = queue.then(() => (wanted() ? native.picture(name, [r.x, r.y, r.w, r.h], [width, height]) : null)).catch(() => null)
  queue = next
  return next
}

// Logout: the next user of this phone must not find them.
const clear = () => { try { native?.clear() } catch { /* nothing saved yet */ } }
/** Again after the queue: a picture being made right now would come back after the first clear. */
export const clearPictures = () => { clear(); queue = queue.then(clear) }
