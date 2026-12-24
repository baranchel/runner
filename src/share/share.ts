// Makes, copies and saves what a shared run looks like (scene.ts), in modules/route-map. Nothing is uploaded.
import { requireOptionalNativeModule, type NativeModule } from 'expo'
import type { Scene, Video } from './scene'

type Events = { onShareProgress(e: { done: number }): void }
declare class Share extends NativeModule<Events> {
  sharePicture(name: string, scene: Scene): Promise<string | null>
  shareVideo(name: string, video: Video): Promise<string | null>
  cancelShareVideo(): void
  copyPicture(file: string): Promise<void>
  saveToPhotos(file: string, video: boolean): Promise<boolean>
  clearShare(): void
}
const native = requireOptionalNativeModule<Share>('RouteMap')

/** False in Expo Go and in builds before 1.5.0. */
export const canShare = native != null && 'shareVideo' in native

/** A new name every time: React Native keeps showing the old picture of a file that was written again. */
const fresh = () => `soleprint-${Date.now()}`

/** File URL, or null: the map couldn't be loaded. Throws when it can't be drawn. */
export const sharePicture = (scene: Scene) => native!.sharePicture(fresh(), scene)
/** The same for the video; `onProgress` gets 0 to 1. Also throws when it was cancelled. */
export async function shareVideo(video: Video, onProgress: (done: number) => void): Promise<string | null> {
  const sub = native!.addListener('onShareProgress', e => onProgress(e.done))
  try { return await native!.shareVideo(fresh(), video) } finally { sub.remove() }
}
export const cancelVideo = () => { native?.cancelShareVideo() }
export const copyPicture = (file: string) => native!.copyPicture(file)
/** false = the user doesn't allow it. */
export const saveToPhotos = (file: string, video: boolean) => native!.saveToPhotos(file, video)
/** Files of earlier shares. Not when the share menu closes: the other app may still be reading. */
export const clearShare = () => { native?.clearShare() }
