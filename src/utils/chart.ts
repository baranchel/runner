// Pure SVG path maths for the charts. Check: node src/utils/chart.check.ts

/** Track oval inside w × h for a stroke of `sw`: clockwise from the middle of the top straight, and its length. */
export function stadium(w: number, h: number, sw: number): { d: string; length: number } {
  const r = (h - sw) / 2, top = sw / 2, bottom = h - sw / 2, left = h / 2, right = w - h / 2
  return {
    d: `M ${w / 2} ${top} H ${right} A ${r} ${r} 0 0 1 ${right} ${bottom} H ${left} A ${r} ${r} 0 0 1 ${left} ${top} Z`,
    length: 2 * (w - h) + 2 * Math.PI * r,
  }
}

/** A bar with a rounded top and a flat base. The radius never exceeds half the width or the height. */
export function topRound(x: number, y: number, w: number, h: number, radius = 4): string {
  const r = Math.min(radius, w / 2, h)
  return `M ${x} ${y + h} V ${y + r} Q ${x} ${y} ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h} Z`
}
