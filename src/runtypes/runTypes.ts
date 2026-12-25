// RA-65: the order of run types and changing their colours. Pure. Check: node src/runtypes/runTypes.check.ts
const ORDER = ['Race', 'Tempo', 'Hills', 'Easy', 'Long', 'Fartlek', 'Interval']
const rank = (name: string) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length)

/** The same order everywhere, whatever the colours are: the default types, then others by name. */
export const inOrder = <T extends { name: string }>(types: readonly T[]): T[] =>
  [...types].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))

type Coloured = { id: string; hue: number }

/** The other type that has this colour. */
export const usedBy = <T extends Coloured>(types: readonly T[], id: string, hue: number): T | undefined =>
  types.find(t => t.id !== id && t.hue === hue)

/** What to save when a type gets a colour. Two types never share one: a used colour is swapped. */
export function recolor(types: readonly Coloured[], id: string, hue: number): Coloured[] {
  const own = types.find(t => t.id === id)
  if (!own || own.hue === hue) return []
  const other = usedBy(types, id, hue)
  return other ? [{ id, hue }, { id: other.id, hue: own.hue }] : [{ id, hue }]
}
