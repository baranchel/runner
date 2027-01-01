// "Declined · Undo": the answer shows at once and is sent a few seconds later. Leaving the page or the app sends it straight away.
import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

const UNDO_MS = 5000
type Stage = 'undo' | 'sent'   // can be taken back · on its way, or done until the list is read again

/** `present`: the keys still in the list; a sent one that left it is forgotten, so the same person can ask again. */
export function useUndo(present: readonly string[]) {
  const [stages, setStages] = useState<Record<string, Stage>>({})
  const waits = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; go: () => Promise<boolean> }>())
  const set = (key: string, stage: Stage | null) => setStages(({ [key]: _, ...rest }) => (stage ? { ...rest, [key]: stage } : rest))

  const take = (key: string) => {
    const w = waits.current.get(key)
    if (w) clearTimeout(w.timer)
    waits.current.delete(key)
    return w
  }
  const send = async (key: string) => {
    const w = take(key)
    if (!w) return
    set(key, 'sent')
    if (!(await w.go())) set(key, null)   // it failed and the user was told: ask again
  }
  /** go: false = it failed. */
  const later = (key: string, go: () => Promise<boolean>) => {
    if (waits.current.has(key)) return
    waits.current.set(key, { go, timer: setTimeout(() => send(key), UNDO_MS) })
    set(key, 'undo')
  }
  const undo = (key: string) => { if (take(key)) set(key, null) }

  useEffect(() => {
    const all = () => [...waits.current.keys()].forEach(send)
    const sub = AppState.addEventListener('change', x => { if (x === 'background') all() })
    return () => { sub.remove(); all() }
  }, [])
  const here = present.join()
  useEffect(() => {
    setStages(s => {
      const left = Object.entries(s).filter(([k, stage]) => stage === 'undo' || present.includes(k))
      return left.length === Object.keys(s).length ? s : Object.fromEntries(left)
    })
  }, [here])
  return { stages, later, undo }
}
