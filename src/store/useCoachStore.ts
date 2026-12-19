// RA-49 coaching in memory only: trainees' runs never reach the runs tables, so they can't touch the coach's own
// totals, badges or targets. Only `seen` (newest run start shown per trainee) is kept on this phone, for the new-run dots.
import { create } from 'zustand'
import { coachHome, traineeData } from '../api/coach'
import { setKudos } from '../api/friends'
import { fromServer, weekFrom, withTraineeKudos, type CoachHome, type TraineeSet } from '../coach/coach'
import { askRoutesAgain, dropRoutes } from '../coach/traineeRoutes'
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
  /** Shows at once, goes back if the server refuses. false = it went back; null = nothing to say: one is
   *  on its way for this run, or they aren't my trainee any more (the screen says so). */
  giveKudos: (id: string, run: string, on: boolean) => Promise<boolean | null>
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
const givingKudos = new Set<string>()
let kudosTaps = 0    // a trainee's runs that were on their way don't know about a tap since

export const useCoachStore = create<State>((set, get) => ({
  ...EMPTY,

  loadHome: async () => {
    const e = epoch, r = ++homeRequest
    const res = await coachHome(weekFrom(new Date(), unitsNow().weekStart))
    if (e !== epoch || r !== homeRequest) return
    set(res ? { home: res.data, failed: false, seen: readSeen() } : { failed: true })
  },

  loadTrainee: async id => {
    const e = epoch, taps = kudosTaps
    const res = await traineeData(id)
    if (!res || e !== epoch) return false
    const next = res.data ? fromServer(res.data, new Date()) : 'gone'
    set(s => {
      const now = s.trainees[id]
      const keep = next !== 'gone' && taps !== kudosTaps && now && now !== 'gone'
      return { trainees: { ...s.trainees, [id]: keep ? { ...next, kudos: now.kudos } : next } }
    })
    if (res.data) askRoutesAgain(id)
    else { dropRoutes(id); get().loadHome() }
    return true
  },

  markSeen: (id, at) => {
    if ((get().seen[id] ?? '') >= at) return
    const seen = { ...get().seen, [id]: at }
    set({ seen })
    setMeta(SEEN, JSON.stringify(seen))
  },

  giveKudos: async (id, run, on) => {
    if (givingKudos.has(run)) return null
    givingKudos.add(run)
    kudosTaps++
    const e = epoch
    const show = (v: boolean) => set(s => {
      const t = s.trainees[id]
      return t && t !== 'gone' ? { trainees: { ...s.trainees, [id]: withTraineeKudos(t, run, v) } } : {}
    })
    show(on)
    const res = await setKudos(id, run, on)
    const ok = res?.data === true
    givingKudos.delete(run)
    if (!ok && e === epoch) {
      show(!on)
      if (res) {  // refused, not offline: am I still their coach?
        await get().loadTrainee(id)
        if (get().trainees[id] === 'gone') return null
      }
    }
    return ok
  },

  drop: id => { dropRoutes(id); set(s => { const { [id]: _, ...rest } = s.trainees; return { trainees: rest } }) },

  reset: () => { epoch++; dropRoutes(); set(EMPTY) },
}))
