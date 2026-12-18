// "A new run just arrived": the only change that animates Home (spec §7). Check: node src/utils/arrival.check.ts
type R = { id: string; date: string }

/** Lists are newest first. Bulk changes (first import, sync, changed start date) and edits are not arrivals. */
export function newRunArrived(prev: readonly R[], next: readonly R[]): boolean {
  const added = next.length - prev.length
  return prev.length > 0 && added >= 1 && added <= 3
    && next[0].date >= prev[0].date && !prev.some(r => r.id === next[0].id)
}
