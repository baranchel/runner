// RA-67 / RA-68: pictures of the race cities (public bucket), and friends in races. The races themselves come with the sync.
// Who may add whom and who sees what: supabase/schema.sql → Friends in races.
import type { RacesHome } from '../races/races'
import { call } from './friends'
import { supabase } from './supabase'

export const cityPhoto = (file: string) => supabase.storage.from('race-cities').getPublicUrl(file).data.publicUrl

export const racesHome = () => call<RacesHome>('races_home')
/** entry = my own row, which must be on the server already. */
export const inviteToRace = (entry: string, friends: string[]) => call<'ok' | 'gone' | 'over' | 'full'>('invite_to_race', { entry, friends })
export const answerRace = (entry: string, yes: boolean, distance: number | null) => call<'in' | 'out' | 'gone'>('answer_race', { entry, yes, distance })
