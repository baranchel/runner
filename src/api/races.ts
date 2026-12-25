// RA-67: pictures of the race cities (public bucket). The races themselves come with the sync.
import { supabase } from './supabase'

export const cityPhoto = (file: string) => supabase.storage.from('race-cities').getPublicUrl(file).data.publicUrl
