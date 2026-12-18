// The live map's last choices. Only on this phone; a logout resets them (sync_state is wiped).
import { getMeta, setMeta } from '../db/queries'

/** `line` is one choice on purpose: pace and fastest km both colour the route, so they can never be on together. */
export interface MapOptions { satellite: boolean; line: 'type' | 'pace' | 'fastest'; marks: boolean; tap: boolean }
const FIRST: MapOptions = { satellite: false, line: 'type', marks: true, tap: true }

export function readOptions(): MapOptions {
  try { return { ...FIRST, ...JSON.parse(getMeta('map_options') ?? '{}') } } catch { return FIRST }
}
export const saveOptions = (o: MapOptions) => setMeta('map_options', JSON.stringify(o))
