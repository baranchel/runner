// Pure SVG path maths for the charts. Check: node src/utils/chart.check.ts

/** Track oval inside w × h for a stroke of `sw`: clockwise from the middle of the top straight, and its length. */
export function stadium(w: number, h: number, sw: number): { d: string; length: number } {
  const r = (h - sw) / 2, top = sw / 2, bottom = h - sw / 2, left = h / 2, right = w - h / 2
  return {
    d: `M ${w / 2} ${top} H ${right} A ${r} ${r} 0 0 1 ${right} ${bottom} H ${left} A ${r} ${r} 0 0 1 ${left} ${top} Z`,
    length: 2 * (w - h) + 2 * Math.PI * r,
  }
}

/** How long a split's bar is, 0–1: the fastest is full. At least 60 s/km between full and short, so that even splits look even;
 *  a walk or a stop doesn't squeeze the others. */
export function paceShare(pace: number, fastest: number, slowest: number): number {
  const span = Math.min(180, Math.max(60, slowest - fastest))
  return Math.max(0.35, Math.min(1, 1 - 0.65 * (pace - fastest) / span))
}

/** A bar with a rounded top and a flat base. The radius never exceeds half the width or the height. */
export function topRound(x: number, y: number, w: number, h: number, radius = 4): string {
  const r = Math.min(radius, w / 2, h)
  return `M ${x} ${y + h} V ${y + r} Q ${x} ${y} ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h} Z`
}
