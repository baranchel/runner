import { useRef, useState } from 'react'
import { Alert } from 'react-native'
import { FEED_PAGE, friendFeed } from '../api/friends'
import { useFriendsStore } from '../store/useFriendsStore'
import { feedKey, mergeFeed, withKudos, type FeedItem } from './friends'

/** One friend's runs, newest first, kept in the page that asks only (their page, the sheet to compare). Kudos given anywhere (here, the feed, the run) show through `given`. */
export function useRunsOf(id: string) {
  const [runs, setRuns] = useState<FeedItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const now = useRef<FeedItem[] | null>(null)
  const end = useRef(false), busy = useRef(false), turn = useRef(0)  // turn: an answer from before a reload is dropped
  const given = useFriendsStore(s => s.given)
  const show = (x: FeedItem[]) => { now.current = x; setRuns(x) }

  const load = async (again = false) => {
    if (!again && (now.current?.length ?? 0) > FEED_PAGE) return  // coming back further down keeps the place
    const t = ++turn.current, known = useFriendsStore.getState().commented
    const res = await friendFeed(undefined, id)
    if (t !== turn.current) return
    if (res) useFriendsStore.getState().freshCounts(known, res.data)
    setFailed(!res)
    if (res) { end.current = res.data.length < FEED_PAGE; show(res.data) }
  }
  const more = async () => {
    const last = now.current?.at(-1)
    if (!last || end.current || busy.current) return
    busy.current = true
    const t = turn.current
    const res = await friendFeed(last, id)
    busy.current = false
    if (!res || t !== turn.current) return
    end.current = res.data.length < FEED_PAGE
    show(mergeFeed(now.current ?? [], res.data))
  }
  const kudos = async (x: FeedItem) => {
    if ((await useFriendsStore.getState().giveKudos(x, !x.mine)) === false) Alert.alert("Couldn't save", 'Check your connection and try again.')
  }
  return { runs: runs?.map(x => withKudos(x, given[feedKey(x)] ?? x.mine)) ?? null, failed, load, more, kudos }
}
