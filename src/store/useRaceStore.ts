// RA-67: the shared list of races and the user's own ones, in memory. Changes go through writeChange (local + outbox), like targets.
import * as Crypto from 'expo-crypto'
import { useMemo } from 'react'
import { create } from 'zustand'
import { loadMyRaces, loadRaces, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { mine, type Mine, type MyRaceRow, type Race, type Status } from '../races/races'
import { keepList } from '../utils/keep'

/** What the form for a race by hand sets. */
export type OwnRace = { name: string; date: string } & Pick<MyRaceRow, 'status' | 'distance_km' | 'target_sec' | 'city' | 'start_time' | 'website'>
type State = {
  races: Race[]
  rows: MyRaceRow[]
  load: () => void
  reset: () => void
  /** A race from the list: adds it, or changes the one already there. */
  choose: (raceId: string, status: Status, distanceKm: number | null) => void
  addOwn: (r: OwnRace) => void
  update: (id: string, patch: Partial<Omit<MyRaceRow, 'id' | 'race_id' | 'added_at'>>) => void
  remove: (id: string) => void
}

export const useRaceStore = create<State>((set, get) => {
  const done = () => { get().load(); syncNow() }
  const insert = (r: Partial<MyRaceRow>) => writeChange('my_races', 'insert', { ...r, id: Crypto.randomUUID(), added_at: new Date().toISOString(), deleted: false })
  return {
    races: [], rows: [],
    load: () => set(s => ({ races: keepList(s.races, loadRaces()), rows: keepList(s.rows, loadMyRaces()) })),
    reset: () => set({ races: [], rows: [] }),
    choose: (race_id, status, distance_km) => {
      const has = mine(get().rows, get().races).find(m => m.race?.id === race_id)
      if (has) writeChange('my_races', 'update', { id: has.row.id, status, distance_km })
      else insert({ race_id, status, distance_km })
      done()
    },
    addOwn: r => { insert(r); done() },
    update: (id, patch) => { writeChange('my_races', 'update', { id, ...patch }); done() },
    remove: id => {
      const race = get().rows.find(r => r.id === id)?.race_id   // with its double from another phone, which would show up otherwise
      for (const r of get().rows) if (r.id === id || (race && r.race_id === race)) writeChange('my_races', 'update', { id: r.id, deleted: true })
      done()
    },
  }
})

/** My races, by date. */
export function useMine(): Mine[] {
  const rows = useRaceStore(s => s.rows), races = useRaceStore(s => s.races)
  return useMemo(() => mine(rows, races), [rows, races])
}
