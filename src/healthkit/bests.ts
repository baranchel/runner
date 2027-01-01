// RA-37: the fastest stretch of each badge distance anywhere in a run. Pure — checked in src/achievements/achievements.check.ts.
// Spec: docs/superpowers/specs/2026-12-15-achievements-design.md → Data.

/** Badge distances (km) by key. The key is what `runs.bests` stores. */
export const BEST_KM = { '5': 5, '10': 10, '15': 15, '21': 21.0975, '42': 42.195, '50': 50 } as const
export type BestKey = keyof typeof BEST_KM
export const BEST_KEYS = ['5', '10', '15', '21', '42', '50'] as const satisfies readonly BestKey[]
export type Bests = Partial<Record<BestKey, number>>   // seconds

/** A point of the distance-over-time line: km and active seconds since the start, both never decreasing. */
export type Pt = readonly [km: number, sec: number]

/** RA-66, s: a shorter stop between two parts of a merged run was an accident, so a best time may cross it. */
export const SAME_RUN = 60

const round2 = (n: number) => Math.round(n * 100) / 100
/** The run is long enough for D, at the two decimals we store. */
export const reaches = (distanceKm: number, d: number) => distanceKm >= round2(d) - 1e-9

/** Seconds at a distance. Standing still gives several times for one km: 'first' = on arrival, 'last' = when leaving. */
export function secAt(p: readonly Pt[], km: number, side: 'first' | 'last'): number {
  let lo = 0, hi = p.length               // first index with p.km >= km ('first') or > km ('last')
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (side === 'first' ? p[m][0] >= km : p[m][0] > km) hi = m; else lo = m + 1
  }
  const i = side === 'first' ? lo : lo - 1
  if (p[i] && p[i][0] === km) return p[i][1]
  const a = p[lo - 1], b = p[lo]
  return a[1] + ((b[1] - a[1]) * (km - a[0])) / (b[0] - a[0])
}

/** Fastest `d` km in a row. On a line of straight pieces the best stretch starts or ends on a point, so only those are tried. */
export function fastest(p: readonly Pt[], d: number): number | null {
  if (p.length < 2 || p[p.length - 1][0] - p[0][0] < d) return null
  const from = p[0][0], to = p[p.length - 1][0]
  let best = Infinity
  for (const [km] of p) {
    if (km + d <= to) best = Math.min(best, secAt(p, km + d, 'first') - secAt(p, km, 'last'))
    if (km - d >= from) best = Math.min(best, secAt(p, km, 'first') - secAt(p, km - d, 'last'))
  }
  return Number.isFinite(best) ? best : null
}

const kmAt = (p: readonly Pt[], sec: number): number => {
  const i = p.findIndex(x => x[1] >= sec)
  if (i < 0) return p[p.length - 1][0]
  if (i === 0 || p[i][1] === sec) return p[i][0]
  const a = p[i - 1], b = p[i]
  return a[0] + ((b[0] - a[0]) * (sec - a[1])) / (b[1] - a[1])
}

/** Bend the sample line so it passes through the marks (Apple's km times): samples alone are blurred (RA-40). */
export function throughMarks(p: readonly Pt[], marks: readonly Pt[]): Pt[] {
  const out: Pt[] = [[0, 0]]
  let a: Pt = [0, 0]
  for (const b of marks) {
    if (b[0] <= a[0] || b[1] <= a[1]) continue
    const ra = kmAt(p, a[1]), rb = kmAt(p, b[1])
    if (rb > ra) for (const [km, sec] of p) {
      if (sec > a[1] && sec < b[1]) out.push([a[0] + ((km - ra) / (rb - ra)) * (b[0] - a[0]), sec])
    }
    out.push(b)
    a = b
  }
  return out
}

/** Every badge distance the run contains → seconds. A line a few metres short of D → the whole run's time. */
export function bestsOf(p: readonly Pt[], distanceKm: number, timeSec: number): Bests {
  const out: Bests = {}
  for (const k of BEST_KEYS) {
    if (!reaches(distanceKm, BEST_KM[k])) continue
    out[k] = Math.min(timeSec, Math.round(fastest(p, BEST_KM[k]) ?? timeSec))
  }
  return out
}
