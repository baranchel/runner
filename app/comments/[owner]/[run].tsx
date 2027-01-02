// RA-52: the comments on one run, the same page for its owner ("me"), a friend and a coach. Lives in this page only, never in SQLite.
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Alert, Keyboard, KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import { addComment, deleteComment, reportComment, runComments } from '../../../src/api/comments'
import { MAX, readyLeft, type Comment, type Thread } from '../../../src/comments/comments'
import { CommentBones, CommentRow } from '../../../src/components/CommentRow'
import { Icon } from '../../../src/components/Icon'
import { RouteMap } from '../../../src/components/RouteMap'
import { Skeleton } from '../../../src/components/Skeleton'
import { Chevron } from '../../../src/components/ui'
import { openPerson } from '../../../src/friends/openPerson'
import { useRoute } from '../../../src/routes/useRoute'
import { useFriendsStore } from '../../../src/store/useFriendsStore'
import { useProfileStore, useUnits } from '../../../src/store/useProfileStore'
import { useRunStore } from '../../../src/store/useRunStore'
import { useTypeMap } from '../../../src/store/useRunTypeStore'
import { fmtDate, fmtDistance } from '../../../src/utils/format'
import { font, palette, runTypeColor, shape } from '../../../src/utils/tokens'

const OFFLINE = 'Check your connection and try again.'

export default function Comments() {
  const { owner: from, run } = useLocalSearchParams<{ owner: string; run: string }>()
  const owner = from === 'me' ? null : from
  const router = useRouter(), { dist } = useUnits()
  const bar = useHeaderHeight(), { bottom } = useSafeAreaInsets()
  const me = useProfileStore(s => s.profile)
  const [thread, setThread] = useState<Thread | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading')
  const [refreshing, setRefreshing] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [typing, setTyping] = useState(false)   // the keyboard covers the home bar: no space for it then
  const list = useRef<ComponentRef<typeof ScrollView>>(null), toEnd = useRef(true)
  const trying = useRef<{ id: string; words: string } | null>(null)   // the same id when the same text is sent again

  const turn = useRef(0)   // an answer that started before a change here doesn't know about it
  const load = async () => {
    const t = ++turn.current
    const res = await runComments(owner, run)
    if (t !== turn.current) return
    if (!res) return setState(s => (s === 'ready' ? s : 'failed'))
    setThread(res.data)
    setState(res.data ? 'ready' : 'gone')
    const newest = res.data?.own ? res.data.comments.filter(c => !c.mine).at(-1) : null
    if (newest) useFriendsStore.getState().openedComments(newest.createdAt, run)
  }
  useEffect(() => { load() }, [from, run])
  useEffect(() => { if (owner && thread) useFriendsStore.getState().countComments({ owner, id: run }, thread.comments.length) }, [thread])
  useEffect(() => { if (thread?.own) useFriendsStore.getState().setMine('comments', run, thread.comments.length) }, [thread])
  useEffect(() => {
    const on = Keyboard.addListener('keyboardWillShow', () => { setTyping(true) }), off = Keyboard.addListener('keyboardWillHide', () => setTyping(false))
    const up = Keyboard.addListener('keyboardDidShow', () => list.current?.scrollToEnd())   // the list has its final height only now
    return () => { on.remove(); off.remove(); up.remove() }
  }, [])
  const pull = async () => { setRefreshing(true); await load(); setRefreshing(false) }
  const again = () => { setState('loading'); load() }

  const change = (f: (list: Comment[]) => Comment[]) => { turn.current++; setThread(t => t && { ...t, comments: f(t.comments) }) }
  /** true = it is there. */
  const send = async (words: string): Promise<boolean> => {
    if (sending || !words) return false
    setSending(true)
    if (trying.current?.words !== words) trying.current = { id: randomUUID().toLowerCase(), words }
    const { id } = trying.current
    const res = await addComment(id, owner, run, words)
    setSending(false)
    if (res?.data === 'gone') { setThread(null); setState('gone'); return false }
    if (res?.data !== 'ok') {
      Alert.alert('Comment not sent', res?.data === 'limit' ? "You've written many comments in a short time. Try again in a few minutes." : OFFLINE)
      return false
    }
    trying.current = null
    toEnd.current = true
    const name = [me?.first_name, me?.last_name].filter(Boolean).join(' ') || 'You'
    change(l => [...l.filter(c => c.id !== id), { id, text: words, createdAt: new Date().toISOString(), mine: true, person: { id: me?.id ?? '', username: me?.username ?? null, name, photo: me?.photo } }])
    return true
  }
  const submit = async () => { const typed = text; if (await send(typed.trim())) setText(now => (now === typed ? '' : now)) }   // not what was typed meanwhile

  const remove = async (c: Comment) => {
    if ((await deleteComment(c.id))?.data) change(l => l.filter(x => x.id !== c.id))
    else Alert.alert("Couldn't delete", OFFLINE)
  }
  const report = async (c: Comment) => {
    if (!(await reportComment(c.id))?.data) return Alert.alert("Couldn't report", OFFLINE)
    change(l => l.filter(x => x.id !== c.id))
    Alert.alert('Comment reported', "You won't see it any more.")
  }
  const quick = thread && !thread.own ? readyLeft(thread.comments) : []
  const ready = !!text.trim() && !sending
  return (
    <KeyboardAvoidingView style={shape.screen} behavior="padding" keyboardVerticalOffset={bar}>
      <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={s.content} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => { if (toEnd.current && thread) { toEnd.current = false; list.current?.scrollToEnd({ animated: false }) } }}
        onLayout={() => { if (toEnd.current && thread) { toEnd.current = false; list.current?.scrollToEnd({ animated: false }) } }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={palette.inkSecondary} />}>
        {state === 'loading' && <Skeleton><CommentBones /></Skeleton>}
        {state === 'failed' && <Text style={s.message} onPress={again} accessibilityRole="button">Couldn't load the comments. Check your connection, then tap to try again.</Text>}
        {state === 'gone' && <Text style={s.message}>This run isn't available any more.</Text>}
        {thread && <>
          <RunRow thread={thread} owner={owner} run={run} />
          {!thread.comments.length && <Text style={s.message}>No comments yet.</Text>}
          {thread.comments.map(c => <CommentRow key={c.id} c={c} own={thread.own} onPerson={() => openPerson(c.person, router)} onDelete={() => remove(c)} onReport={() => report(c)} />)}
        </>}
      </ScrollView>
      {thread && (
        <View style={[s.bottom, { paddingBottom: typing ? 10 : Math.max(bottom, 10) }]}>
          {thread.coach && <Text style={[font.caption, s.side]}>{thread.name.split(' ')[0]}'s friends can see this too.</Text>}
          {quick.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.quick}>
              {quick.map(t => (
                <TouchableOpacity key={t} style={s.chip} activeOpacity={0.6} disabled={sending} onPress={() => send(t)} accessibilityRole="button" accessibilityHint="Sends this comment">
                  <Text style={[font.support, s.chipText]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
          <View style={s.write}>
            <TextInput style={[shape.fieldInCard, s.field]} value={text} onChangeText={setText} maxLength={MAX} multiline
              placeholder={thread.own ? 'Reply' : 'Add a comment'} placeholderTextColor={palette.inkTertiary} accessibilityLabel="Comment" />
            <TouchableOpacity style={[s.send, !ready && s.off]} disabled={!ready} activeOpacity={0.8} onPress={submit} accessibilityRole="button" accessibilityLabel="Send" accessibilityState={{ disabled: !ready }}>
              <Icon name="arrow.up" size={18} color={ready ? palette.onRunning : palette.inkTertiary} weight="semibold" />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

/** Whose run this is; a tap opens it. My own with its name and map. */
function RunRow({ thread, owner, run }: { thread: Thread; owner: string | null; run: string }) {
  const router = useRouter(), { dist } = useUnits()
  const nav = useNavigation()
  const mine = useRunStore(x => (thread.own ? x.runs.find(r => r.id === run) : undefined)), route = useRoute(mine ? run : '')
  const type = useTypeMap()[mine?.typeId ?? '']
  const about = [fmtDistance(thread.distanceKm, dist), fmtDate(thread.date)].join(', '), whose = thread.own ? 'Your run' : `${thread.name}'s run`
  const open = () => {
    const before = nav.getState()?.routes.at(-2)   // the page under this one
    if (before?.name.includes('run/') && (before.params as { id?: string } | undefined)?.id === run) return router.back()   // opened from the run: no second copy of it
    router.push(thread.own ? `/run/${run}` : thread.coach ? `/trainee/${owner}/run/${run}` : `/friend-run/${owner}/${run}`)
  }
  return (
    <TouchableOpacity style={s.run} activeOpacity={0.7} onPress={open} accessibilityRole="button" accessibilityHint="Opens the run">
      {route && <RouteMap runId={run} route={route} color={type ? runTypeColor(type.hue) : palette.inkQuaternary} width={48} height={48} radius={8} line={3} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={font.bodyStrong} numberOfLines={1}>{mine?.name ?? whose}</Text>
        <Text style={font.caption} numberOfLines={1}>{mine ? `${whose}, ${about}` : about}</Text>
      </View>
      <Chevron />
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  run:     { ...shape.card, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, paddingRight: 16, marginBottom: 8, minHeight: 60 },
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16 },
  message: { ...font.support, textAlign: 'center', marginTop: 40 },
  bottom:  { backgroundColor: palette.card, borderTopWidth: 0.5, borderTopColor: palette.separatorStrong, paddingTop: 10, gap: 10 },
  side:    { paddingHorizontal: 16 },
  quick:    { gap: 8, paddingHorizontal: 16 },
  chip:     { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: palette.runningTint },
  chipText: { fontWeight: '600', color: palette.runningDeep },
  write:   { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16 },
  field:   { flex: 1, minHeight: 44, maxHeight: 128, paddingTop: 11, paddingBottom: 11 },   // five lines
  send:    { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.runningStrong },
  off:     { backgroundColor: palette.fill },
})
