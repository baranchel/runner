// Routes of trainees' runs, asked for by the rows on screen, up to 30 at a time. Memory only, like their runs.
import { useEffect } from 'react'
import { create } from 'zustand'
import { traineeRoutes } from '../api/routes'
import type { Pt } from '../routes/route'
import { asLine } from '../routes/timed'

const MAX = 30, WAIT_MS = 50   // rows mount one after the other: ask for them together
type State = { lines: Record<string, Pt[] | null>; turn: number }   // by trainee/run; turn goes up when the rows should ask again
const EMPTY: Pick<State, 'lines'> = { lines: {} }
const useLines = create<State>(() => ({ ...EMPTY, turn: 0 }))
const keyOf = (tid: string, run: string) => `${tid}/${run}`

let asked = new Set<string>(), queue: [tid: string, run: string][] = []
let timer: ReturnType<typeof setTimeout> | null = null, epoch = 0
const dropped = new Map<string, number>()   // per trainee: answers from before they were removed don't count

function want(tid: string, run: string) {
  const k = keyOf(tid, run)
  if (asked.has(k)) return
  asked.add(k)
  queue.push([tid, run])
  timer ??= setTimeout(flush, WAIT_MS)
}

function flush() {
  timer = null
  const all = queue
  queue = []
  for (const tid of new Set(all.map(x => x[0]))) {
    const runs = all.filter(x => x[0] === tid).map(x => x[1])
    for (let i = 0; i < runs.length; i += MAX) load(tid, runs.slice(i, i + MAX))
  }
}

async function load(tid: string, runs: string[]) {
  const e = epoch, d = dropped.get(tid), res = await traineeRoutes(tid, runs)
  if (e !== epoch || d !== dropped.get(tid)) return
  if (!res) return runs.forEach(r => asked.delete(keyOf(tid, r)))   // offline: the next reload asks again
  useLines.setState(s => ({ lines: { ...s.lines, ...Object.fromEntries(runs.map(r => [keyOf(tid, r), asLine(res.data[r])])) } }))
}

/** null = none, or (tid null) not a trainee's run; undefined = not here yet. */
export function useTraineeRoute(tid: string | null, run: string): Pt[] | null | undefined {
  const line = useLines(s => (tid ? s.lines[keyOf(tid, run)] : null)), turn = useLines(s => s.turn)
  useEffect(() => { if (tid) want(tid, run) }, [tid, run, turn])
  return line
}

/** Their runs were loaded again: routes may have come since. What is on screen stays until the answer. */
export function askRoutesAgain(tid: string) {
  asked = new Set([...asked].filter(k => !k.startsWith(`${tid}/`)))
  useLines.setState(s => ({ turn: s.turn + 1 }))
}
/** A trainee was removed, or (no tid) logout. */
export function dropRoutes(tid?: string) {
  if (!tid) { epoch++; asked = new Set(); queue = []; useLines.setState(EMPTY); return }
  const others = (k: string) => !k.startsWith(`${tid}/`)
  dropped.set(tid, (dropped.get(tid) ?? 0) + 1)
  asked = new Set([...asked].filter(others))
  queue = queue.filter(x => x[0] !== tid)
  useLines.setState(s => ({ lines: Object.fromEntries(Object.entries(s.lines).filter(([k]) => others(k))) }))
}
