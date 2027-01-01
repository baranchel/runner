// RA-48: every call about friends. The server (supabase/schema.sql → Friends) decides who sees what;
// nothing here is written to SQLite. null = offline, timed out or refused.
import { supabase } from './supabase'
import type { FeedItem, Found, FriendRun, Home, Person, Relation, Share } from '../friends/friends'

export async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<{ data: T } | null> {
  try {
    const timeout = new Promise<null>(r => setTimeout(() => r(null), 10_000))
    const res = await Promise.race([supabase.rpc(fn, args), timeout])
    if (!res) return null
    if (res.error) { console.warn('[friends]', fn, res.error.message); return null }
    return { data: res.data as T }
  } catch {
    return null
  }
}

/** Claims the name on the server and waits for the answer. The caller then saves the profile with the same name. */
export async function claimUsername(userId: string, username: string): Promise<'ok' | 'taken' | 'failed'> {
  try {
    const timeout = new Promise<null>(r => setTimeout(() => r(null), 10_000))
    const res = await Promise.race([
      supabase.from('profiles').update({ username }).eq('user_id', userId).select('user_id'), timeout])
    if (res?.error?.code === '23505') return 'taken'  // unique violation
    return res && !res.error && res.data?.length === 1 ? 'ok' : 'failed'
  } catch {
    return 'failed'
  }
}

export const FEED_PAGE = 30

/** data null = nobody has that name. shares null below = the other one coaches me: nothing to choose. */
export const findUser = (uname: string) => call<Found | null>('find_user', { uname })
/** People whose username has these letters (MIN_SEARCH or more), 20 at most. */
export const searchUsers = (part: string) => call<Found[]>('search_users', { part })
export const sendRequest = (other: string, shares: Share[] | null) => call<Relation>('send_request', { other, shares })
export const approveRequest = (other: string, shares: Share[] | null) => call<boolean>('approve_request', { other, shares })
/** Decline, cancel and remove. */
export const removeFriend = (other: string) => call<null>('remove_friend', { other })
export const setShares = (other: string, shares: Share[]) => call<boolean>('set_shares', { other, shares })
export const friendsHome = () => call<Home>('friends_home')
/** who = only that friend's runs. Left out without one, so the feed also works before the people-design migration. */
export const friendFeed = (after?: FeedItem, who?: string) =>
  call<FeedItem[]>('friend_feed', { before_at: after?.startedAt ?? null, before_id: after?.id ?? null, max_rows: FEED_PAGE, ...(who ? { who } : {}) })
/** data null = not visible (any more). */
export const friendRun = (owner: string, run: string) => call<FriendRun | null>('friend_run', { owner_id: owner, run })
export const setKudos = (owner: string, run: string, given: boolean) => call<boolean>('set_kudos', { owner_id: owner, run, given })
export const runKudos = (run: string) => call<Person[]>('run_kudos', { run })
export const kudosSeen = (until: string) => call<null>('kudos_seen', { until })
