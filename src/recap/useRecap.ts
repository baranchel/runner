// The cards of one year, for the story and the page of single cards.
import { useMemo } from 'react'
import { useRoute } from '../routes/useRoute'
import { useUnits } from '../store/useProfileStore'
import { useRunStore } from '../store/useRunStore'
import { useTypeMap } from '../store/useRunTypeStore'
import { isoDate } from '../utils/profile'
import { cardsOf, type Look } from './cards'
import { yearFacts } from './recap'

export const LOOKS: { key: Look; label: string }[] = [{ key: 'bold', label: 'Bold' }, { key: 'light', label: 'Light' }]

/** No cards = not enough runs. `hasRoute` = the longest run has one, hidden or not. */
export function useRecap(year: number, look: Look, hide: boolean) {
  const { dist } = useUnits()
  const runs = useRunStore(s => s.runs)
  const types = useTypeMap()
  const facts = useMemo(() => yearFacts(runs, types, year, isoDate(new Date())), [runs, types, year])
  const route = useRoute(facts?.longest.id ?? '')
  const cards = useMemo(() => (facts ? cardsOf(facts, look, dist, hide ? null : route) : []), [facts, look, dist, hide, route])
  return { cards, hasRoute: !!route }
}
