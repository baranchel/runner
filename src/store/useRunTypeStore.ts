import { create } from 'zustand'
import { keepList } from '../utils/keep'
import { loadRunTypes, writeChange } from '../db/queries'
import { syncNow } from '../db/sync'
import { inOrder, recolor } from '../runtypes/runTypes'
import type { RunType } from '../types'

type State = {
  types: RunType[]
  typeMap: Record<string, RunType>
  load: () => void
  reset: () => void
  /** RA-8: new runs of this type get this shoe (null clears). One default per type by construction. */
  setDefaultShoe: (typeId: string, shoeId: string | null) => void
  /** RA-65: a colour another type has is swapped. */
  setColor: (typeId: string, hue: number) => void
}

export const useRunTypeStore = create<State>((set, get) => ({
  types: [],
  typeMap: {},
  load: () => {
    const types = keepList(get().types, inOrder(loadRunTypes().map(({ id, name, hue, default_shoe_id }) => ({ id, name, hue, defaultShoeId: default_shoe_id ?? null }))))
    if (types !== get().types) set({ types, typeMap: Object.fromEntries(types.map(t => [t.id, t])) })
  },
  reset: () => set({ types: [], typeMap: {} }),
  setDefaultShoe: (typeId, shoeId) => {
    writeChange('run_types', 'update', { id: typeId, default_shoe_id: shoeId })
    get().load()
    syncNow()
  },
  setColor: (typeId, hue) => {
    const changes = recolor(get().types, typeId, hue)
    if (!changes.length) return
    for (const c of changes) writeChange('run_types', 'update', { ...c })
    get().load()
    syncNow()
  },
}))

export const useTypeMap = () => useRunTypeStore(s => s.typeMap)
