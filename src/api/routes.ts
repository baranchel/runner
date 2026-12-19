// Friends' maps: every call about routes. The server (supabase/schema.sql → Routes) decides who gets what.
import type { Pt } from '../routes/route'
import type { Packed } from '../routes/timed'
import { call } from './friends'

export type Need = 'none' | 'line' | 'track'   // track = the line and the times, for a coach
export interface RouteRow { run: string; line: Pt[] | null; track: Packed | null; full: boolean }   // line null = no route; full = nothing left to send

export const routesMissing = () => call<{ need: Need; runs: string[] }>('routes_missing')
/** At most 20. Answers what is needed now. */
export const saveRoutes = (rows: RouteRow[]) => call<Need>('save_routes', { rows })
/** The page "Maps of your runs": on for these friends and off for the others; these coaches' trainee (me) was told. */
export const answerMaps = (friends: string[], coaches: string[]) => call<null>('answer_maps', { friends, coaches })
/** At most 30 runs. Not checked here: asLine() / unpack(). */
export const traineeRoutes = (trainee: string, runs: string[]) => call<Record<string, unknown>>('trainee_routes', { trainee_id: trainee, runs })
export const traineeTrack = (trainee: string, run: string) => call<unknown>('trainee_track', { trainee_id: trainee, run })
