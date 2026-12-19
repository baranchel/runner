// RA-49: every call about coaching. The server (supabase/schema.sql → Coach) decides who sees what;
// nothing here is written to SQLite. null = offline, timed out or refused.
import type { CoachHome, TraineeData } from '../coach/coach'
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
