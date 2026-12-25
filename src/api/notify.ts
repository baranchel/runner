// RA-59: every call about notifications. The server (supabase/schema.sql → Notifications) sends the messages about people.
import { call } from './friends'

/** This phone belongs to the logged-in user. */
export const registerDevice = (token: string, tz: string, unit: 'km' | 'mi') => call<null>('register_device', { token, tz, unit })
export const forgetDevice = (token: string) => call<null>('forget_device', { token })
/** value null = as in my settings. data false = not my friend / trainee any more. */
export const setPersonNotify = (other: string, asTrainee: boolean, value: boolean | null) =>
  call<boolean>('set_person_notify', { other, as_trainee: asTrainee, value })
