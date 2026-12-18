// RA-49 coaching in memory only: trainees' runs never reach the runs tables, so they can't touch the coach's own
// totals, badges or targets. Only `seen` (newest run start shown per trainee) is kept on this phone, for the new-run dots.
import { create } from 'zustand'
import { coachHome, traineeData } from '../api/coach'
import { fromServer, weekFrom, type CoachHome, type TraineeSet } from '../coach/coach'
import { getMeta, setMeta } from '../db/queries'
import { unitsNow } from './useProfileStore'

type State = {
  home: CoachHome | null      // null = not loaded yet
  failed: boolean             // the last home load didn't work; what was loaded before stays
  trainees: Record<string, TraineeSet | 'gone'>  // trainee pages loaded since the app opened; 'gone' = not my trainee any more
  seen: Record<string, string>
  loadHome: () => Promise<void>
  /** false = couldn't load (offline); what was loaded before stays. */
  loadTrainee: (id: string) => Promise<boolean>
  markSeen: (id: string, at: string) => void
  /** After removing a trainee: their runs leave memory. */
  drop: (id: string) => void
  reset: () => void
}

const SEEN = 'coach_seen'  // sync_state key; wiped with the rest when another user signs in
function readSeen(): Record<string, string> {
  try { return JSON.parse(getMeta(SEEN) ?? '{}') } catch { return {} }
}

const EMPTY = { home: null, failed: false, trainees: {}, seen: {} }
let epoch = 0        // bumped by reset (logout): an answer that was on its way must not show for the next user
let homeRequest = 0  // an older home answer is dropped

export const useCoachStore = create<State>((set, get) => ({
  ...EMPTY,

  loadHome: async () => {
    const e = epoch, r = ++homeRequest
    const res = await coachHome(weekFrom(new Date(), unitsNow().weekStart))
    if (e !== epoch || r !== homeRequest) return
    set(res ? { home: res.data, failed: false, seen: readSeen() } : { failed: true })
  },

  loadTrainee: async id => {
    const e = epoch
    const res = await traineeData(id)
    if (!res || e !== epoch) return false
    set(s => ({ trainees: { ...s.trainees, [id]: res.data ? fromServer(res.data, new Date()) : 'gone' } }))
    if (!res.data) get().loadHome()
    return true
  },

  markSeen: (id, at) => {
    if ((get().seen[id] ?? '') >= at) return
    const seen = { ...get().seen, [id]: at }
    set({ seen })
    setMeta(SEEN, JSON.stringify(seen))
  },

  drop: id => set(s => { const { [id]: _, ...rest } = s.trainees; return { trainees: rest } }),

  reset: () => { epoch++; set(EMPTY) },
}))
