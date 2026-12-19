// RA-23 targets in memory. Every change goes through writeChange (local + outbox) then syncNow, like shoes.
import * as Crypto from 'expo-crypto'
import { useMemo } from 'react'
import { create } from 'zustand'
import { keepList } from '../utils/keep'
import { loadTargets, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { problem, standing, standings, startAfterEdit, type Goal, type Standing, type TargetRow } from '../targets/targets'
import { isoDate } from '../utils/profile'
import { unitsNow, useUnits } from './useProfileStore'
import { useRunStore } from './useRunStore'

type State = {
  targets: TargetRow[]
  load: () => void
  reset: () => void
  add: (g: Goal) => void
  /** Never reached: changed in place. Reached before: stopped (keeps its medals) and a new one takes its place. */
  change: (id: string, g: Goal) => void
  /** Keeps its medals; a target never reached just goes. */
  stop: (id: string) => void
  remove: (id: string) => void
  /** A Once target whose period is over: again in the current one. */
  retry: (id: string) => void
  makeMain: (id: string) => void
  /** RA-54: the user saw what their coach set or changed. */
  noticed: (ids: readonly string[]) => void
  celebrated: (items: readonly { id: string; date: string }[]) => void
}

const today = () => isoDate(new Date())
const now = (t: TargetRow) => standing(t, useRunStore.getState().runs, unitsNow().weekStart, today())
/** Reached already when saved: remember it as celebrated, so no full-screen moment follows. */
const silent = (t: TargetRow): TargetRow => ({ ...t, celebrated_on: now(t).medals.at(-1)?.date ?? null })

export const useTargetStore = create<State>((set, get) => {
  const row = (id: string) => get().targets.find(t => t.id === id)
  const done = () => { get().load(); syncNow() }
  const insert = (g: Goal, position: number) =>
    writeChange('targets', 'insert', { ...silent({ ...g, id: Crypto.randomUUID(), starts_on: today(), ended_on: null, position, celebrated_on: null }), deleted: false })
  const close = (t: TargetRow) =>
    writeChange('targets', 'update', { id: t.id, ...(now(t).medals.length ? { ended_on: today(), ...(t.set_by ? { notice: null } : {}) } : { deleted: true }) })

  return {
    targets: [],
    load: () => set(s => ({ targets: keepList(s.targets, loadTargets()) })),
    reset: () => set({ targets: [] }),
    add: g => { guard(g); insert(g, Math.max(0, ...get().targets.map(t => t.position)) + 1); done() },
    change: (id, g) => {
      guard(g)
      const t = row(id)
      if (!t || t.set_by) return   // a coach's target is the coach's to change
      if (now(t).medals.length) { close(t); insert(g, t.position) }
      else {
        const starts_on = startAfterEdit(t, g, today())
        writeChange('targets', 'update', { id, ...g, starts_on, celebrated_on: silent({ ...t, ...g, starts_on }).celebrated_on })
      }
      done()
    },
    stop: id => { const t = row(id); if (t) { close(t); done() } },
    remove: id => { writeChange('targets', 'update', { id, deleted: true }); done() },
    retry: id => {
      const t = row(id)
      if (!t || t.set_by) return
      const next = silent({ ...t, starts_on: today() })
      writeChange('targets', 'update', { id, starts_on: next.starts_on, celebrated_on: next.celebrated_on })
      done()
    },
    makeMain: id => { writeChange('targets', 'update', { id, position: Math.min(...get().targets.map(t => t.position)) - 1 }); done() },
    noticed: ids => {
      if (!ids.length) return
      for (const id of ids) writeChange('targets', 'update', { id, notice: null })
      done()
    },
    celebrated: items => {
      if (!items.length) return
      for (const x of items) writeChange('targets', 'update', { id: x.id, celebrated_on: x.date })
      done()
    },
  }
})

// The form checks first; this only stops a bad op from entering the outbox (it would fail for good).
function guard(g: Goal) {
  const p = problem(g, today())
  if (p) throw new Error(`[targets] ${p}`)
}

/** Every target with its progress, main one first. */
export function useTargets(): Standing[] {
  const targets = useTargetStore(s => s.targets), runs = useRunStore(s => s.runs), { weekStart } = useUnits(), day = today()
  return useMemo(() => standings(targets, runs, weekStart, day), [targets, runs, weekStart, day])
}

/** RA-54: how many targets a coach set or changed that the user hasn't seen (the bell and the People dot). */
export const useNewTargets = (): number => useTargetStore(s => s.targets.filter(t => t.notice).length)
