// RA-48 friends in memory only: never SQLite, so a friend's run can't reach the user's own totals, badges or targets.
import { create } from 'zustand'
import { FEED_PAGE, friendFeed, friendsHome, kudosSeen, setKudos, setShares } from '../api/friends'
import { feedKey, mergeFeed, withKudos, type FeedItem, type Home, type Share } from '../friends/friends'
import { uploadRoutes } from '../routes/uploadRoutes'

type State = {
  home: Home | null          // null = not loaded yet
  feed: FeedItem[] | null    // null = not loaded yet
  more: boolean              // older runs left to load
  failed: boolean            // the last feed load didn't work; what was loaded before stays
  homeFailed: boolean        // the same for home
  given: Record<string, boolean>  // my kudos taps since the app opened, by feedKey: runs loaded elsewhere (a person's page) follow them
  loadHome: () => Promise<void>
  loadFeed: () => Promise<void>
  loadMore: () => Promise<void>
  /** After a change of friends or requests. */
  refresh: () => Promise<void>
  /** What a friend sees of my runs. Shows at once; on a failure home is read again, as the server may have saved it. */
  saveShares: (id: string, shares: Share[]) => Promise<boolean>
  /** Shows at once, goes back if the server refuses. false = it went back; null = ignored, one is on its way for this run. */
  giveKudos: (x: Pick<FeedItem, 'owner' | 'id'>, on: boolean) => Promise<boolean | null>
  openedKudos: () => void
  reset: () => void
}

const EMPTY = { home: null, feed: null, more: false, failed: false, homeFailed: false, given: {} }
let epoch = 0     // bumped by reset (logout): an answer that was on its way must not show for the next user
let request = 0   // bumped by each fresh feed load: an older answer is dropped
let homeRequest = 0  // the same for home
let loadingMore = false
let saving: Promise<unknown> = Promise.resolve()  // sharing changes go one after the other, so the last tap wins
const givingKudos = new Set<string>()

export const useFriendsStore = create<State>((set, get) => ({
  ...EMPTY,

  loadHome: async () => {
    const e = epoch, r = ++homeRequest
    const res = await friendsHome()
    if (e === epoch && r === homeRequest) set(res ? { home: res.data, homeFailed: false } : { homeFailed: true })
  },

  loadFeed: async () => {
    const e = epoch, r = ++request
    const res = await friendFeed()
    if (e !== epoch || r !== request) return
    set(res ? { feed: res.data, more: res.data.length === FEED_PAGE, failed: false } : { failed: true })
  },

  loadMore: async () => {
    const { feed, more } = get()
    if (!feed?.length || !more || loadingMore) return
    loadingMore = true
    const e = epoch, last = feed[feed.length - 1]
    const res = await friendFeed(last)
    loadingMore = false
    const end = get().feed?.at(-1)
    if (!res || e !== epoch || !end || feedKey(end) !== feedKey(last)) return  // the feed was loaded again meanwhile: this page would leave a gap
    set(s => ({ feed: mergeFeed(s.feed ?? [], res.data), more: res.data.length === FEED_PAGE }))
  },

  refresh: async () => { await Promise.all([get().loadHome(), get().loadFeed()]) },

  saveShares: async (id, shares) => {
    const e = epoch
    const before = get().home?.friends.find(l => l.person.id === id)
    const show = (v: Share[] | null) => {
      homeRequest++  // a home answer on its way still has the old choice
      set(s => (s.home ? { home: { ...s.home, friends: s.home.friends.map(l => (l.person.id === id ? { ...l, shares: v } : l)) } } : {}))
    }
    show(shares)
    const turn = saving.then(() => (e === epoch ? setShares(id, shares) : null))
    saving = turn
    const ok = (await turn)?.data === true
    if (e !== epoch) return ok
    if (!ok && before) show(before.shares)
    if (ok && shares.includes('route')) uploadRoutes()
    await get().loadHome()
    return ok
  },

  giveKudos: async (x, on) => {
    const key = feedKey(x)
    if (givingKudos.has(key)) return null
    givingKudos.add(key)
    request++  // a feed answer on its way doesn't know about this tap
    const e = epoch
    const show = (v: boolean) => set(s => ({ given: { ...s.given, [key]: v }, feed: s.feed?.map(y => (feedKey(y) === key ? withKudos(y, v) : y)) ?? null }))
    show(on)
    const ok = (await setKudos(x.owner, x.id, on))?.data === true
    givingKudos.delete(key)
    if (!ok && e === epoch) show(!on)
    return ok
  },

  openedKudos: () => {
    const newest = get().home?.kudos[0]
    if (!newest) return
    set(s => (s.home ? { home: { ...s.home, kudos: [] } } : {}))
    kudosSeen(newest.createdAt)
  },

  reset: () => { epoch++; set(EMPTY) },
}))
