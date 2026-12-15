// RA-37: what is new since the last look (profiles.badges_seen) → the full-screen moment. Pure.
import { newMedal, type Standing } from '../targets/targets.ts'
import type { Achievements } from './badges.ts'

/** Earned badge → its best time / record (Distances, Longest run) or 1 (the others). */
export type Seen = Record<string, number>
export interface NewsItem { key: string; kind: 'new' | 'best'; runId: string }
/** items = shown one by one; sum = "You earned N achievements" (runId = the one run behind them, null = several). */
export type Moment = { kind: 'items'; items: NewsItem[] } | { kind: 'sum'; count: number; keys: string[]; runId: string | null }

/** RA-23: a reached target. Each gets its own screen, before the badges. */
export interface TargetNews { id: string; runId: string; date: string; from: string }
export const targetNews = (list: readonly Standing[]): TargetNews[] => list.flatMap(s => {
  const m = newMedal(s)
  return m ? [{ id: s.target.id, runId: m.runId, date: m.date, from: m.from }] : []
})

export function seenNow(a: Achievements): Seen {
  const out: Seen = {}
  for (const s of a.list) if (s.earned) out[s.badge.key] = s.badge.family === 'distance' || s.badge.family === 'longest' ? s.value : 1
  return out
}

/** Newly earned badges and new 1st places. A value that got worse (deleted / corrected run) is no news. */
export function newsOf(a: Achievements, seen: Seen | null | undefined): NewsItem[] {
  const now = seenNow(a)
  return a.list.flatMap((s): NewsItem[] => {
    const key = s.badge.key, v = now[key], old = seen?.[key]
    if (!s.earned) return []
    // the run behind the value shown: the record's, else (streaks, totals) the one that earned the badge
    const first = s.podium[0], runId = first && 'runId' in first ? first.runId : s.earned.runId
    if (old == null) return [{ key, kind: 'new', runId }]
    const better = s.badge.family === 'distance' ? v < old : s.badge.family === 'longest' ? v > old : false
    return better ? [{ key, kind: 'best', runId }] : []
  })
}

export function momentOf(items: NewsItem[]): Moment | null {
  if (items.length === 0) return null
  if (items.length <= 2) return { kind: 'items', items }
  const runs = new Set(items.map(i => i.runId))
  return { kind: 'sum', count: items.length, keys: items.map(i => i.key), runId: runs.size === 1 ? items[0].runId : null }
}

/** Same badges, same values (Postgres reorders jsonb keys). */
export const sameSeen = (a: Seen | null | undefined, b: Seen): boolean =>
  !!a && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every(k => a[k] === b[k])
