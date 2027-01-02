// What a held run offers (Bar, 2027-01-02): the iPhone's own menu on a row of the user's runs (RunCard `menu`).
import { useMemo } from 'react'
import { useRouter } from 'expo-router'
import type { SFSymbol } from 'sf-symbols-typescript'
import { pickRunType } from '../components/RunPickerList'
import { canShare } from '../share/share'
import { chooseShoe } from '../shoes/chooseShoe'
import { NONE } from '../subtypes/subtypes'
import { useRunStore } from '../store/useRunStore'
import type { Run } from '../types'

export interface RunAction { label: string; icon: SFSymbol; run: (r: Run) => void }
const CLOSED_MS = 350   // the menu is still closing: a list opened now would close with it

/** The same array between renders, so RunCard's memo works. */
export function useRunMenu(): readonly RunAction[] {
  const router = useRouter()
  return useMemo(() => [
    { label: 'Change type', icon: 'tag', run: r => {
      setTimeout(() => pickRunType('Run type', r.needsType ? undefined : r.typeId, id => {
        if (id === r.typeId && !r.needsType) return
        // no blocks with the new type: the ones found in the run belonged to the old one (Bar, 2027-01-02). The run screen can add them.
        useRunStore.getState().setType([r.id], id)
        useRunStore.getState().setSubType(r.id, NONE)
      }), CLOSED_MS)
    } },
    { label: 'Change shoe', icon: 'shoeprints.fill', run: r => { setTimeout(() => chooseShoe(r, router), CLOSED_MS) } },
    ...(canShare ? [{ label: 'Share', icon: 'square.and.arrow.up', run: (r: Run) => router.push(`/run/${r.id}/share`) } as const] : []),
    { label: 'Compare', icon: 'arrow.left.arrow.right', run: r => router.navigate({ pathname: '/runs', params: { select: r.id } }) },
  ], [router])
}
