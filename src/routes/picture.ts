// Apple Maps for a route (local module modules/route-map). null in Expo Go.
import { requireOptionalNativeModule } from 'expo'
import { Directory, File, Paths } from 'expo-file-system'
import type { Mark } from './place'
import type { Pt, Rect } from './route'

const native = requireOptionalNativeModule<{
  picture(name: string, rect: number[], size: number[], full: boolean): Promise<string | null>
  places(points: Pt[]): Promise<Mark[] | null>
  clear(): void
}>('RouteMap')

/** False in Expo Go and in builds before 1.4.0: no live map, no place names. */
export const hasLiveMap = native != null && 'places' in native

/** City, area and country at each point (shares of the world map), or null: ask again another time. */
export const lookUp = (points: Pt[]): Promise<Mark[] | null> =>
  native && hasLiveMap ? native.places(points).catch(() => null) : Promise.resolve(null)

/** File URL of a map made earlier, at once: a saved map must not wait in the queue behind new ones. */
export function savedPicture(name: string): string | null {
  if (!native) return null
  try {
    const f = new File(Paths.cache, 'route-maps', `${name}.jpg`)   // the folder RouteMapModule.swift writes to
    return f.exists ? f.uri : null
  } catch { return null }
}

/** Street pictures of someone else's runs carry the owner's id: run ids aren't unique across people, and forgetPictures() finds them. */
export const theirPicture = (owner: string, run: string) => `of_${owner}_${run}`
/** The link with this person ended. */
export function forgetPictures(owner: string) {
  try {
    const dir = new Directory(Paths.cache, 'route-maps')
    if (dir.exists) for (const f of dir.list()) if (f.name.startsWith(`of_${owner}_`)) f.delete()
  } catch { /* they go at logout, or when iOS clears the cache */ }
}

/** One own run got another route (RA-66). */
export function forgetPicture(run: string) {
  try {
    const dir = new Directory(Paths.cache, 'route-maps')
    if (dir.exists) for (const f of dir.list()) if (f.name.startsWith(`${run}-`)) f.delete()
  } catch { /* they go at logout, or when iOS clears the cache */ }
}

let queue: Promise<unknown> = Promise.resolve()

/** File URL of the map, or null (no module, offline). One at a time; `wanted` = false when the row has scrolled away meanwhile. */
export function mapPicture(name: string, r: Rect, width: number, height: number, full: boolean, wanted: () => boolean): Promise<string | null> {
  if (!native) return Promise.resolve(null)
  const next = queue.then(() => (wanted() ? native.picture(name, [r.x, r.y, r.w, r.h], [width, height], full) : null)).catch(() => null)
  queue = next
  return next
}

// Logout: the next user of this phone must not find them.
const clear = () => { try { native?.clear() } catch { /* nothing saved yet */ } }
/** Again after the queue: a picture being made right now would come back after the first clear. */
export const clearPictures = () => { clear(); queue = queue.then(clear) }
