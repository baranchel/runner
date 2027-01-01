// GENERATED data, see scripts/gen-race-details.mjs. ponytail: in the app, so a change needs an `eas update`; a column in `races` if it must change without one.
import data from './details.json'
import type { Details } from './facts'

export const detailsOf = (raceId: string | undefined): Details | undefined => (raceId ? (data as Record<string, Details>)[raceId] : undefined)
