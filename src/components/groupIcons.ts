// SF Symbol per Health group (spec §8), used on the Health cards.
import type { Group } from '../insights/metrics'
import type { IconName } from './Icon'

export const groupIcons: Record<Group, IconName> = {
  heart: 'heart.fill',
  fitness: 'lungs.fill',
  form: 'shoeprints.fill',
  sleep: 'bed.double.fill',
  body: 'figure.stand',
  activity: 'figure.walk',
}
