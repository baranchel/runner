// RA-35 search + RA-17 filters as screen state, for whoever's runs are passed in: the Runs tab (own) and
// app/trainee/[tid]/runs.tsx (RA-88, a trainee's). Nothing stored: it lives as long as the screen.
import { useRef, useState } from 'react'
import type { SearchBarCommands } from 'react-native-screens'
import { buildSections, SORTS, type SortKey } from '../components/RunPickerList'
import { matchedValue, matches, search, splitDraft, suggest, textToken, type Ctx, type Token } from '../search/search'
import { useUnits } from '../store/useProfileStore'
import { useRemembered } from '../utils/useRemembered'
import { key, label } from '../subtypes/subtypes'
import type { Run, RunType, SubType } from '../types'
import { activeCount, chips as filterChips, clearGroup, keep, NO_FILTERS, subOptions, UNCLASSIFIED, type Group, type RunFilters } from './filters'

export function useRunSearch({ runs, types, typeMap, eff, remember = false }: {
  runs: Run[]; types: RunType[]; typeMap: Record<string, RunType>
  eff: Record<string, SubType | null>   // saved ?? detected sub-type per run
  remember?: boolean   // the sort order is still there after a restart: own runs only
}) {
  const units = useUnits()
  const [sort, setSort] = useRemembered<SortKey>(remember ? 'runs_sort' : null, 'newest', SORTS.map(x => x.key))
  const [allTime, setAllTime] = useState(false)

  const [picked, setFilters] = useState<RunFilters>(NO_FILTERS)
  // picks that no longer exist (type deleted, sub-type unticked / re-saved) drop out here, so none can get stuck
  const pickedTypes = picked.types.filter(t => t === UNCLASSIFIED || types.some(x => x.id === t))
  const subs = subOptions(runs, eff, pickedTypes)
  const filters: RunFilters = { ...picked, types: pickedTypes, subKeys: picked.subKeys.filter(k => subs.some(o => key(o) === k)) }
  const active = activeCount(filters)

  // Every pill must match; the term being typed counts too, through its first chip.
  const uctx = { dist: units.dist, temp: units.temp }
  const ctx: Ctx = {
    typeName: id => (id ? typeMap[id]?.name ?? null : null),
    subLabel: id => label(eff[id] ?? null, units.dist),
  }
  const [pills, setPills] = useState<Token[]>([])
  const [draft, setDraft] = useState('')
  const searchRef = useRef<SearchBarCommands>(null)  // the native field is uncontrolled; this sets / clears its text
  const base = search(runs, pills, ctx)
  const chips = draft.trim() ? suggest(draft, base, ctx, uctx) : []
  const draftToken = draft.trim() ? chips[0]?.token ?? textToken(draft) : null
  const tokens = draftToken ? [...pills, draftToken] : pills
  const searched = draftToken ? base.filter(r => matches(r, draftToken, ctx)) : base
  const searching = tokens.length > 0
  const showChips = chips.length > 1 || chips.some(c => c.token.metric !== 'text')

  function commit(terms: string[], first?: Token) {
    let next = pills
    terms.forEach((term, i) => {
      const tok = i === 0 && first ? first : suggest(term, search(runs, next, ctx), ctx, uctx)[0]?.token ?? textToken(term)
      if (!next.some(p => p.metric === tok.metric && p.label === tok.label)) next = [...next, tok]  // a late key event can send the same term twice
    })
    setPills(next)
  }
  function onType(text: string) {
    const { commits, rest } = splitDraft(text)
    // the term just finished keeps the chip it showed while typing, also when iOS autocorrected it on the space (the native field can't turn that off)
    if (commits.length) {
      const same = commits[0] === draft.trim() || (commits.length === 1 && rest === '')
      commit(commits, same && draftToken ? draftToken : undefined)
      searchRef.current?.setText(rest)  // may fire onType(rest) again: it has no finished term, so nothing is added twice
    }
    setDraft(rest)
  }
  function pickChip(tok: Token) {
    setPills([...pills, tok])
    setDraft('')
    searchRef.current?.clearText()
  }
  function onSubmit() {  // the keyboard's Search key
    if (draftToken) pickChip(draftToken)
  }
  function clearSearch() {
    setPills([])
    setDraft('')
    searchRef.current?.clearText()
  }

  const subKeyOf = (r: Run) => key(eff[r.id] ?? null)
  return {
    // the native search field
    searchRef, onType, onSubmit, clearSearch,
    dropDraft: () => setDraft(''),  // the field leaves the screen; pills stay
    // chip rows
    pills, removePill: (i: number) => setPills(pills.filter((_, j) => j !== i)),
    chips: showChips ? chips : [], pickChip,
    filterChips: filterChips(filters, {
      typeName: id => (id === UNCLASSIFIED ? 'Unclassified' : typeMap[id]?.name ?? '—'),
      subLabel: k => label(subs.find(o => key(o) === k) ?? null, units.dist) ?? '1 sub-type',
    }, units.dist),
    clearFilter: (g: Group) => setFilters(clearGroup(filters, g)),
    // filters sheet and menu
    filters, setFilters, subs, active, sort, setSort, allTime, setAllTime,
    // the list
    sections: buildSections(searched, active ? r => keep(r, filters, subKeyOf) : null, sort, allTime),
    searching, tokens,
    extra: (r: Run) => (searching ? matchedValue(r, tokens, units.temp) : null),  // the matched value a row doesn't show itself
  }
}

export type RunSearch = ReturnType<typeof useRunSearch>
