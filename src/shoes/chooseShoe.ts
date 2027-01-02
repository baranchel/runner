// RA-8: pick the shoe of one run; then offer it as the default of run types. Run screen and the menu of a held run.
import type { useRouter } from 'expo-router'
import { pick } from '../components/RunPickerList'
import { useRunStore } from '../store/useRunStore'
import { activeShoes, useShoeStore } from '../store/useShoeStore'
import type { Run } from '../types'
import { displayName } from './shoes'

export function chooseShoe(run: Run, router: Pick<ReturnType<typeof useRouter>, 'push'>) {
  const shoes = useShoeStore.getState().shoes, list = activeShoes(shoes)
  pick('Shoe', ['No shoe', ...list.map(x => (x.id === run.shoeId ? `✓ ${displayName(x, shoes)}` : displayName(x, shoes)))], i => {
    const picked = i === 0 ? null : list[i - 1]
    if ((picked?.id ?? null) === (run.shoeId ?? null)) return
    useRunStore.getState().setShoe([run.id], picked?.id ?? null)
    // new shoe on this run → ask again which run types should default to it (this run's type pre-ticked)
    if (picked) router.push({ pathname: '/shoes/defaults', params: { id: picked.id, ...(run.typeId ? { type: run.typeId } : {}) } })
  })
}
