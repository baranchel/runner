// RA-53: someone else's run for a comparison. Kept by the screen only, never in the run store.
import { useEffect, useState } from 'react'
import { friendRun } from '../api/friends'
import { asRun } from '../friends/friends'
import { useCoachStore } from '../store/useCoachStore'
import { hiddenOf, type CompareSide } from '../utils/compare'
import { zoneTimes } from '../utils/zones'

export interface Theirs { owner: string; from: 'friend' | 'trainee'; id: string }

export const theirsHref = (x: Theirs) => (x.from === 'trainee' ? `/trainee/${x.owner}/run/${x.id}` as const : `/friend-run/${x.owner}/${x.id}` as const)

/** 'gone' = I can't see it any more; null = couldn't load. */
async function load(x: Theirs): Promise<CompareSide | 'gone' | null> {
  if (x.from === 'friend') {
    const res = await friendRun(x.owner, x.id)
    if (!res) return null
    return res.data ? { run: asRun(res.data), zones: res.data.zones ?? null, person: res.data.person, hidden: hiddenOf(res.data) } : 'gone'
  }
  const coach = useCoachStore.getState
  const find = () => { const set = coach().trainees[x.owner]; return set && set !== 'gone' ? { set, run: set.runs.find(r => r.id === x.id) } : null }
  if (!find()?.run && !(await coach().loadTrainee(x.owner))) return null
  const who = () => coach().home?.trainees.find(t => t.id === x.owner)
  if (!who()) await coach().loadHome()   // opened from a message: the list of trainees may not be here yet
  const got = find(), person = who()
  if (!got?.run) return 'gone'
  if (!person) return coach().failed || !coach().home ? null : 'gone'
  return { run: got.run, zones: zoneTimes(got.run.hrHist, got.set.starts), person }
}

/** null = nobody else's run is compared. */
export function useTheirs(x: Theirs | null): { got: CompareSide | 'gone' | 'failed' | 'loading'; retry: () => void } | null {
  const key = x ? `${x.from}/${x.owner}/${x.id}` : ''
  const [turn, setTurn] = useState(0)
  const [answer, setAnswer] = useState<{ key: string; turn: number; got: CompareSide | 'gone' | 'failed' } | null>(null)
  useEffect(() => {
    if (!x) return
    let on = true
    load(x).then(got => { if (on) setAnswer({ key, turn, got: got ?? 'failed' }) })
    return () => { on = false }
  }, [key, turn])
  if (!x) return null
  return { got: answer?.key === key && answer.turn === turn ? answer.got : 'loading', retry: () => setTurn(t => t + 1) }
}
