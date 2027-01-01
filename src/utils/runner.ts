// RA-74: the runner shown while something loads, as lines to draw. Pure; the functions run on the drawing thread, so the runner
// doesn't stutter while the app works. `step` = how far the legs are: one full turn (2π) is two steps.
// Check: node src/utils/runner.check.ts. Looks: docs/superpowers/specs/ra-74-mockups (the view from behind was chosen there).

/** Steps per second of both views, in radians. */
export const PACE = 11

export interface Spot { x: number; y: number; dir: 1 | -1 }

/** Where the runner is after `share` (0–1) of the lap drawn by stadium(w, h, sw), and which way they face: never upside down. */
export function lapSpot(share: number, w: number, h: number, sw: number): Spot {
  'worklet'
  const r = (h - sw) / 2, flat = w - h, arc = Math.PI * r, mid = h / 2
  let s = Math.max(0, Math.min(1, share)) * (2 * flat + 2 * arc)
  if (s <= flat / 2) return { x: w / 2 + s, y: sw / 2, dir: 1 }
  s -= flat / 2
  if (s <= arc) return { x: w - mid + Math.sin(s / r) * r, y: mid - Math.cos(s / r) * r, dir: s <= arc / 2 ? 1 : -1 }
  s -= arc
  if (s <= flat) return { x: w - mid - s, y: h - sw / 2, dir: -1 }
  s -= flat
  if (s <= arc) return { x: mid - Math.sin(s / r) * r, y: mid + Math.cos(s / r) * r, dir: s < arc / 2 ? -1 : 1 }
  return { x: mid + s - arc, y: sw / 2, dir: 1 }
}

/** The runner from the side, `size` high, standing on `at`: d = both legs, both arms and the body as one line drawing; x, y = the head's middle. */
export function sideRunner(at: Spot, step: number, size: number): { d: string; x: number; y: number } {
  'worklet'
  const k = size / 30, bob = Math.abs(Math.cos(step)) * 1.6
  const X = (x: number) => at.x + x * k * at.dir, Y = (y: number) => at.y + 2 * k + (y - bob) * k
  const p = (x: number, y: number) => `${X(x).toFixed(2)} ${Y(y).toFixed(2)}`
  // a limb of two parts from x, y; the angles are measured from straight down
  const bend = (x: number, y: number, a: number, b: number, l1: number, l2: number) => {
    const kx = x + Math.sin(a) * l1, ky = y + Math.cos(a) * l1
    return `M${p(x, y)}L${p(kx, ky)}L${p(kx + Math.sin(b) * l2, ky + Math.cos(b) * l2)}`
  }
  const leg = (q: number) => { const a = Math.sin(q) * 0.85 + 0.15; return bend(0, -12, a, a - 0.5 - Math.max(0, Math.cos(q)), 6.2, 6.6) }
  const arm = (q: number) => { const a = Math.sin(q) * 0.8 - 0.1; return bend(2, -21.5, a, a + 1.35, 4.6, 4.4) }
  return {
    d: `M${p(0, -12)}L${p(2.2, -21.8)}` + leg(step) + leg(step + Math.PI) + arm(step + Math.PI) + arm(step),
    x: X(3.5), y: Y(-27),
  }
}

/** The picture of the track that never ends, seen from behind the runner. */
export const TRACK = { w: 240, h: 150, horizon: 26, mid: 120, far: 8, near: 116 } as const

export interface Back { legs: string; arms: string; body: string; headY: number; shadow: number; soles: { x: number; y: number; show: 0 | 1 }[] }
export function backRunner(step: number): Back {
  'worklet'
  const s = Math.sin(step), rise = Math.abs(s) * 4
  let legs = '', arms = ''
  const soles: Back['soles'] = []
  for (const d of [-1, 1]) {
    const lift = Math.max(0, s * d), x = 120 + d * 6, foot = 134 - lift * 17 - rise
    legs += `M${x} ${(97 - rise).toFixed(2)}L${x + d * 1.2} ${(114 - lift * 3 - rise).toFixed(2)}L${(x - d * 1.5 * lift).toFixed(2)} ${foot.toFixed(2)}`
    soles.push({ x: x - d * 1.5 * lift, y: foot + 1, show: lift > 0.35 ? 1 : 0 })
    const up = (1 - s * d) / 2
    arms += `M${120 + d * 13} ${(73 - rise).toFixed(2)}L${120 + d * 19} ${(88 - up * 3 - rise).toFixed(2)}L${(120 + d * (17 - up * 3)).toFixed(2)} ${(97 - up * 20 - rise).toFixed(2)}`
  }
  const y = (v: number) => (v - rise).toFixed(2)
  return { legs, arms, soles, headY: 55 - rise, shadow: 17 - Math.abs(s) * 3, body: `M108 ${y(71)}Q120 ${y(66)} 132 ${y(71)}L128 ${y(97)}Q120 ${y(100)} 112 ${y(97)}Z` }
}

const BARS = 9, DEEP = 8
/** The stripes that come towards the viewer; `go` = how far they have run. */
export function trackBars(go: number): string {
  'worklet'
  const { h, horizon, mid, far, near } = TRACK
  const half = (y: number) => far + (near - far) * (y - horizon) / (h - horizon)
  let d = ''
  for (let i = 0; i < BARS; i++) {
    const z = 1 + (DEEP - ((go * 1.6 + i * DEEP / BARS) % DEEP))   // distance from the eye: 1 = the lower edge
    const low = horizon + (h - horizon) / z, top = horizon + (h - horizon) / (z + 0.14)
    d += `M${(mid - half(top)).toFixed(1)} ${top.toFixed(1)}L${(mid + half(top)).toFixed(1)} ${top.toFixed(1)}L${(mid + half(low)).toFixed(1)} ${low.toFixed(1)}L${(mid - half(low)).toFixed(1)} ${low.toFixed(1)}Z`
  }
  return d
}
