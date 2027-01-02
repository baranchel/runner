// Makes, copies and saves what a shared run looks like (scene.ts), in modules/route-map. Nothing is uploaded.
import { requireOptionalNativeModule, type NativeModule } from 'expo'
import type { Film } from '../recap/film'
import type { Scene, Video } from './scene'

type Events = { onShareProgress(e: { done: number }): void }
declare class Share extends NativeModule<Events> {
  sharePicture(name: string, scene: Scene): Promise<string | null>
  shareVideo(name: string, video: Video): Promise<string | null>
  filmStart(name: string, width: number, height: number, scale: number, fps: number): Promise<void>
  filmAdd(frames: { scene: Scene; times: number }[]): Promise<void>
  filmEnd(): Promise<string>
  cancelShareVideo(): void
  copyPicture(file: string): Promise<void>
  saveToPhotos(file: string, video: boolean): Promise<boolean>
  clearShare(): void
}
const native = requireOptionalNativeModule<Share>('RouteMap')

/** False in Expo Go and in builds before 1.5.0. */
export const canShare = native != null && 'shareVideo' in native
/** The year recap as a video: from 1.6.0 on. */
export const canFilm = native != null && 'filmStart' in native

/** A new name every time: React Native keeps showing the old picture of a file that was written again. */
let made = 0   // two pictures can be started in the same moment
const fresh = () => `soleprint-${Date.now()}-${++made}`

/** File URL, or null: the map couldn't be loaded. Throws when it can't be drawn. */
export const sharePicture = (scene: Scene) => native!.sharePicture(fresh(), scene)
/** The same for the video; `onProgress` gets 0 to 1. Also throws when it was cancelled. */
export async function shareVideo(video: Video, onProgress: (done: number) => void): Promise<string | null> {
  const sub = native!.addListener('onShareProgress', e => onProgress(e.done))
  try { return await native!.shareVideo(fresh(), video) } finally { sub.remove() }
}
const FPS = 30, AT_ONCE = 4   // pictures per call: few, so that Cancel and the ring stay quick
/** The year recap as a file. `stopped` is asked before every call; throws then, and when it can't be written. */
export async function makeFilm(film: Film, onProgress: (done: number) => void, stopped: () => boolean): Promise<string> {
  const shots = film.shots(FPS), first = shots[0].scene
  await native!.filmStart(fresh(), first.width, first.height, first.scale, FPS)
  try {
    for (let i = 0; i < shots.length; i += AT_ONCE) {
      if (stopped()) cancelVideo()   // the next call then throws and removes the file
      await native!.filmAdd(shots.slice(i, i + AT_ONCE).map(({ scene, times }) => ({ scene, times })))
      onProgress(Math.min(1, (i + AT_ONCE) / shots.length))
    }
    if (stopped()) cancelVideo()
    return await native!.filmEnd()
  } catch (e) {
    // it may have failed here and not in Swift: this lets go of the unfinished file
    cancelVideo()
    await native!.filmEnd().catch(() => {})
    throw e
  }
}
export const cancelVideo = () => { native?.cancelShareVideo() }
export const copyPicture = (file: string) => native!.copyPicture(file)
/** false = the user doesn't allow it. */
export const saveToPhotos = (file: string, video: boolean) => native!.saveToPhotos(file, video)
/** Files of earlier shares. Not when the share menu closes: the other app may still be reading. */
export const clearShare = () => { native?.clearShare() }
