// The place name of a run ("Tel Aviv, Israel") from a few points of its route. Pure.
// Check: node src/routes/place.check.ts
import { WORLD, type Pt } from './route.ts'

/** What Apple's geocoder knows about one point. */
export interface Mark { city?: string; area?: string; country?: string }

/** `n` points spread evenly over the length of the line, start and finish included, as shares of the world map (0..1). */
export function samples(pts: readonly Pt[], n = 5): Pt[] {
  const at = [0]   // length of the line up to each point
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return Array.from({ length: n }, (_, k) => {
    const want = at[at.length - 1] * k / (n - 1)
    const i = Math.max(1, at.findIndex(d => d >= want))
    const t = (want - at[i - 1]) / (at[i] - at[i - 1] || 1)
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
    return [(ax + t * (bx - ax)) / WORLD, (ay + t * (by - ay)) / WORLD]
  })
}

const known = (names: (string | undefined)[]) => [...new Set(names.filter((n): n is string => !!n))]

/** City, else area, else country; '' = nothing known. A point without a city or area doesn't count against a match. */
export function placeName(marks: readonly Mark[]): string {
  const countries = known(marks.map(m => m.country))
  if (countries.length > 1) return countries.join(' · ')
  const cities = known(marks.map(m => m.city)), areas = known(marks.map(m => m.area))
  const near = cities.length === 1 ? cities[0] : areas.length === 1 ? areas[0] : undefined
  return known([near, countries[0]]).join(', ')   // "Singapore", not "Singapore, Singapore"
}
