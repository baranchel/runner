// A choice of view that is still there after a restart (which side of a tab, the sort order). On this phone only; logout clears it.
import { useState } from 'react'
import { getMeta, setMeta } from '../db/queries'

/** `of`: the allowed values, so one that no longer exists falls back. key null = not remembered. */
export function useRemembered<T extends string>(key: string | null, first: T, of: readonly T[]): [T, (v: T) => void] {
  const [value, set] = useState<T>(() => {
    const saved = key && getMeta(`view:${key}`)
    return of.find(x => x === saved) ?? first
  })
  return [value, v => { set(v); if (key) setMeta(`view:${key}`, v) }]
}
