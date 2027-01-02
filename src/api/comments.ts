// RA-52: comments on runs. owner null = my own run. Nothing here is written to SQLite. null = offline, timed out or refused.
import type { Thread } from '../comments/comments'
import { call } from './friends'

/** data null = the run isn't visible (any more). */
export const runComments = (owner: string | null, run: string) => call<Thread | null>('run_comments', { owner_id: owner, run })
/** id = the same for every try of one comment. */
export const addComment = (id: string, owner: string | null, run: string, words: string) => call<'ok' | 'gone' | 'limit'>('add_comment', { comment: id, owner_id: owner, run, words })
export const deleteComment = (id: string) => call<boolean>('delete_comment', { comment: id })
export const reportComment = (id: string) => call<boolean>('report_comment', { comment: id })
/** Kudos and comments per run of mine, for the list; a run without any isn't there. */
export const myReactions = () => call<{ kudos: Record<string, number>; comments: Record<string, number> }>('my_reactions')
/** run null = on all my runs. */
export const commentsSeen = (until: string, run: string | null) => call<null>('comments_seen', { until, only_run: run })
