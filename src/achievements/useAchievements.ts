// RA-37: one shared result for every screen (run cards sit in long lists), and the waiting full-screen moment.
import { create } from 'zustand'
import { getMeta } from '../db/queries'
import { unitsNow, useProfileStore, useUnits } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import { useTargetStore } from '../store/useTargetStore'
import { standings } from '../targets/targets'
import type { Run } from '../types'
import { isoDate } from '../utils/profile'
import type { WeekStart } from '../utils/units'
import { achievements, type Achievements } from './badges'
import { momentOf, newsOf, sameSeen, seenNow, targetNews, type Moment, type NewsItem, type Seen, type TargetNews } from './news'

let cache: { runs: Run[]; ws: WeekStart; today: string; out: Achievements } | null = null
function compute(runs: Run[], ws: WeekStart): Achievements {
  const today = isoDate(new Date())
  if (cache?.runs !== runs || cache.ws !== ws || cache.today !== today) cache = { runs, ws, today, out: achievements(runs, ws, today) }
  return cache.out
}

export function useAchievements(): Achievements {
  const runs = useRunStore(s => s.runs)
  return compute(runs, useUnits().weekStart)
}

/** RA-59: every new badge and 1st place not celebrated yet, for the message about a run. Read it before check(). */
export function newsNow(): NewsItem[] {
  const seen = useProfileStore.getState().profile?.badges_seen
  return seen ? newsOf(compute(useRunStore.getState().runs, unitsNow().weekStart), seen) : []   // never looked: everything would be "new"
}

type News = {
  targets: TargetNews[]   // RA-23: shown before the badge moment
  moment: Moment | null
  seen: Seen | null     // goes to the profile when the moment opens (null = already saved)
  hold: boolean         // a sheet is open over the tabs: wait
  /** After sync + import + bests backfill: queue a moment, or store changed values silently. */
  check: () => void
  /** The moment is on screen: remember it as seen and empty the queue. */
  opened: () => void
  reset: () => void
}

export const useNews = create<News>((set, get) => ({
  targets: [], moment: null, seen: null, hold: false,

  check: () => {
    const profile = useProfileStore.getState().profile
    if (!profile || !getMeta('synced')) return   // before the first full pull the phone doesn't know the history
    const rows = useTargetStore.getState().targets
    const fresh = targetNews(standings(rows, useRunStore.getState().runs, unitsNow().weekStart, isoDate(new Date())))
    // also keep those already saved as celebrated but not looked at yet ("See …" left the moment early)
    const left = get().targets.filter(x => rows.some(t => t.id === x.id && t.celebrated_on === x.date))
    set({ targets: [...left, ...fresh] })
    const a = compute(useRunStore.getState().runs, unitsNow().weekStart)
    const seen = seenNow(a), moment = momentOf(newsOf(a, profile.badges_seen))
    if (moment) return set({ moment, seen })
    if (get().seen) set({ moment: null, seen: null })   // queued but no longer true (run deleted meanwhile)
    if (!sameSeen(profile.badges_seen, seen)) useProfileStore.getState().save(profile.id, { badges_seen: seen })
  },

  opened: () => {
    const { seen, targets } = get(), profile = useProfileStore.getState().profile
    set({ targets: [], moment: null, seen: null })
    useTargetStore.getState().celebrated(targets)
    if (seen && profile) useProfileStore.getState().save(profile.id, { badges_seen: seen })
  },

  reset: () => set({ targets: [], moment: null, seen: null, hold: false }),
}))
