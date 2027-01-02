// Where the preview of the video is. Its own small store, so that only the picture and the slider are drawn again for every frame.
import { create } from 'zustand'

export const makePlayer = () => create<{ at: number; playing: boolean }>(() => ({ at: 0, playing: false }))   // at = the picture, 0 …
export type Player = ReturnType<typeof makePlayer>
