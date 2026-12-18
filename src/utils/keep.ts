// Reloading data that didn't change must not redraw the screens. Pure. Check: node src/utils/keep.check.ts

/** `next`, but the old object where the content is the same (JSON data only). */
export const keep = <T>(prev: T, next: T): T => (prev === next || JSON.stringify(prev) === JSON.stringify(next) ? prev : next)

/** The same per item of a list, found by id; the old list itself when nothing changed. */
export function keepList<T extends { id: string }>(prev: readonly T[], next: T[]): T[] {
  const old = new Map(prev.map(x => [x.id, x]))
  const out = next.map(x => { const o = old.get(x.id); return o ? keep(o, x) : x })
  return out.length === prev.length && out.every((x, i) => x === prev[i]) ? prev as T[] : out
}
