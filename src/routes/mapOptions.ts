// The live map's last choices. Only on this phone; a logout resets them (sync_state is wiped).
import { getMeta, setMeta } from '../db/queries'

/** `line` is one choice on purpose: pace and fastest km both colour the route, so they can never be on together. */
export interface MapOptions { satellite: boolean; line: 'type' | 'pace' | 'fastest'; marks: boolean; hold: boolean; speed: number }
const FIRST: MapOptions = { satellite: false, line: 'type', marks: true, hold: true, speed: 1 }

/** Replay speeds in the order of the button: 1 = the whole run in 30 s. */
const SPEEDS = [1, 2, 4, 0.5]
export const nextSpeed = (now: number) => SPEEDS[(SPEEDS.indexOf(now) + 1) % SPEEDS.length]

export function readOptions(): MapOptions {
  try { return { ...FIRST, ...JSON.parse(getMeta('map_options') ?? '{}') } } catch { return FIRST }
}
export const saveOptions = (o: MapOptions) => setMeta('map_options', JSON.stringify(o))
