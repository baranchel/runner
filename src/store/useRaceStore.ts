// RA-67: the shared list of races and the user's own ones, in memory. Changes go through writeChange (local + outbox), like targets.
// RA-68: friends in races come straight from the server and stay in memory only.
import * as Crypto from 'expo-crypto'
import { useMemo } from 'react'
import { create } from 'zustand'
import { answerRace, inviteToRace, racesHome } from '../api/races'
import { loadMyRaces, loadRaces, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { invited, mine, type Invited, type Mine, type MyRaceRow, type Race, type RacesHome, type Runner, type Status } from '../races/races'
import { keepList } from '../utils/keep'

/** What the form for a race by hand sets. */
export type OwnRace = { name: string; date: string } & Pick<MyRaceRow, 'status' | 'distance_km' | 'target_sec' | 'city' | 'start_time' | 'website'>
type State = {
  races: Race[]
  rows: MyRaceRow[]
  home: RacesHome | null   // null = not loaded yet
  load: () => void
  reset: () => void
  /** A race from the list: adds it, or changes the one already there. */
  choose: (raceId: string, status: Status, distanceKm: number | null) => void
  addOwn: (r: OwnRace) => void
  fresh: string | null   // added by hand just now: the calendar goes there and lets it appear, then clears this
  update: (id: string, patch: Partial<Omit<MyRaceRow, 'id' | 'race_id' | 'added_at'>>) => void
  remove: (id: string) => void
  loadHome: () => Promise<void>
  /** null = no connection. */
  invite: (id: string, friends: string[]) => Promise<'ok' | 'gone' | 'over' | 'full' | null>
  answer: (entry: string, yes: boolean, distanceKm: number | null) => Promise<'in' | 'out' | 'gone' | null>
}

let epoch = 0     // bumped by reset (logout): an answer that was on its way must not show for the next user
let request = 0   // bumped by each load: an older answer is dropped

export const useRaceStore = create<State>((set, get) => {
  const done = async () => {
    get().load()
    const { home } = get(), e = epoch
    await syncNow()
    if (e === epoch && home && home.invites.length + home.people.length) get().loadHome()   // a race I add or remove can answer an invitation
  }
  const insert = (r: Partial<MyRaceRow>) => {
    const id = Crypto.randomUUID()
    writeChange('my_races', 'insert', { ...r, id, added_at: new Date().toISOString(), deleted: false })
    return id
  }
  return {
    races: [], rows: [], home: null, fresh: null,
    load: () => set(s => ({ races: keepList(s.races, loadRaces()), rows: keepList(s.rows, loadMyRaces()) })),
    reset: () => { epoch++; set({ races: [], rows: [], home: null, fresh: null }) },
    choose: (race_id, status, distance_km) => {
      const has = mine(get().rows, get().races).find(m => m.race?.id === race_id)
      if (has) writeChange('my_races', 'update', { id: has.row.id, status, distance_km })
      else insert({ race_id, status, distance_km })
      done()
    },
    addOwn: r => { set({ fresh: insert(r) }); done() },
    update: (id, patch) => { writeChange('my_races', 'update', { id, ...patch }); done() },
    remove: id => {
      const race = get().rows.find(r => r.id === id)?.race_id   // with its double from another phone, which would show up otherwise
      for (const r of get().rows) if (r.id === id || (race && r.race_id === race)) writeChange('my_races', 'update', { id: r.id, deleted: true })
      done()
    },
    loadHome: async () => {
      const e = epoch, r = ++request
      const res = await racesHome()
      if (res && e === epoch && r === request) set({ home: res.data })
    },
    invite: async (id, friends) => {
      await syncNow()   // a race added just now must be on the server first
      const res = await inviteToRace(id, friends)
      await get().loadHome()
      return res?.data ?? null
    },
    answer: async (entry, yes, distanceKm) => {
      const res = await answerRace(entry, yes, distanceKm)
      if (res?.data === 'in') await syncNow()   // brings the race itself, before its invitation goes
      await get().loadHome()
      return res?.data ?? null
    },
  }
})

/** My races, by date. */
export function useMine(): Mine[] {
  const rows = useRaceStore(s => s.rows), races = useRaceStore(s => s.races)
  return useMemo(() => mine(rows, races), [rows, races])
}
const NONE: never[] = []
/** Races friends added me to, not answered yet, by date. */
export function useInvited(): Invited[] {
  const own = useMine(), races = useRaceStore(s => s.races), invites = useRaceStore(s => s.home?.invites) ?? NONE
  return useMemo(() => invited(invites, races, own, Date.now()), [invites, races, own])
}
export const useRunners = (): Runner[] => useRaceStore(s => s.home?.people) ?? NONE
