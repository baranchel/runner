// RA-49: every call about coaching. The server (supabase/schema.sql → Coach) decides who sees what;
// nothing here is written to SQLite. null = offline, timed out or refused.
import type { CoachHome, TraineeData } from '../coach/coach'
import type { TargetRow } from '../targets/targets'
import { call } from './friends'

/** 'coach' = they had already approved. */
export const sendCoachRequest = (trainee: string) => call<'sent' | 'coach'>('send_coach_request', { trainee_id: trainee })
/** data false = the request is gone (the coach cancelled it). maps: the text before Approve says that a coach sees maps. */
export const approveCoach = (coach: string) => call<boolean>('approve_coach', { coach_id: coach, maps: true })
/** Decline, cancel and remove, from either side. */
export const removeCoaching = (coach: string, trainee: string) => call<null>('remove_coaching', { coach_id: coach, trainee_id: trainee })
/** weekFrom = first day of the user's week, 'YYYY-MM-DD'. */
export const coachHome = (weekFrom: string) => call<CoachHome>('coach_home', { week_from: weekFrom })
/** data null = not (or no longer) their coach. */
export const traineeData = (trainee: string) => call<TraineeData | null>('trainee_data', { trainee_id: trainee })
/** RA-54. replaces = the reached target it takes over from. 'gone' = not my trainee, or not my target any more. */
export const setCoachTarget = (trainee: string, target: TargetRow, replaces: string | null) =>
  call<'ok' | 'full' | 'gone'>('set_coach_target', { trainee_id: trainee, target, replaces })
/** keep = it was reached: it stops and the trainee keeps the medals. */
export const removeCoachTarget = (trainee: string, target: string, keep: boolean) =>
  call<boolean>('remove_coach_target', { trainee_id: trainee, target_id: target, keep })
