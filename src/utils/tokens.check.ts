// Run: node src/utils/tokens.check.ts — every text / mark pair of the light palette meets its contrast minimum.
import assert from 'node:assert/strict'
import { effortColors, effortInk, heatColors, paceColors, palette as p, groupLabelColors, recapGrounds, runText, runTypeColor, runTypeInk, skies, typePalette } from './tokens.ts'

const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// [foreground, background, minimum, what]. 4.5 = normal text, 3 = icons, chart marks, hints.
const pairs: [string, string, number, string][] = [
  [p.ink, p.card, 7, 'ink on card'],
  [p.ink, p.page, 7, 'ink on page'],
  [p.inkSecondary, p.card, 4.5, 'secondary text on card'],
  [p.inkSecondary, p.page, 4.5, 'secondary text on page'],
  [p.inkTertiary, p.card, 3, 'times and hints on card'],
  [p.runningStrong, p.card, 4.5, 'link on card'],
  [p.runningStrong, p.page, 4.5, 'link on page'],
  [p.runningStrong, p.fillSoft, 4.5, 'link on a soft tile'],
  [p.onRunning, p.runningStrong, 4.5, 'button text on Tartan'],
  [p.running, p.card, 3, 'chart mark on card'],
  [p.ink, p.runningTint, 7, 'text on a ticked run or first chip'],
  ...heatColors.map((c, i): [string, string, number, string] => [i >= 3 ? p.onRunning : p.ink, c, 4.5, 'day number on heatmap step ' + i]),
  ...Object.entries(skies).map(([k, s]): [string, string, number, string] => [p.onRunning, s.ground, 4.5, 'race page at ' + k]),
  [p.danger, p.card, 4.5, 'destructive text'],
  [p.success, p.card, 4.5, 'success text'],
  [p.goldText, p.goldFill, 3, 'badge icon on gold'],
  [p.inkTertiary, p.page, 3, 'times and hints on page'],
  ...Object.entries(groupLabelColors).map(([k, c]): [string, string, number, string] => [c, p.card, 4.5, 'group label ' + k]),
  ...effortColors.map((c, i): [string, string, number, string] => [effortInk(i + 1), c, 3, 'number (20 pt semibold) on effort ' + (i + 1)]),
  ...Object.entries(recapGrounds).flatMap(([k, all]) => all.map((l, i) => [`${k} ${i + 1}`, l] as const)).flatMap(([k, l]): [string, string, number, string][] => [[l.ink, l.fill, 7, 'recap text, ' + k], [l.soft, l.fill, 4.5, 'recap second text, ' + k], [l.best, l.fill, 4.5, 'recap highlight, ' + k], [l.ink, l.tile, 4.5, 'recap tile text, ' + k], [l.soft, l.tile, 4.5, 'recap tile label, ' + k], [l.best, l.tile, 3, 'recap tile number (large), ' + k], [l.quiet, l.fill, 2.4, 'recap bars, ' + k], [l.idle, l.fill, 2, 'recap idle days, ' + k]]),
]

for (const [fg, bg, min, what] of pairs) {
  const r = contrast(fg, bg)
  assert.ok(r >= min, `${what}: ${fg} on ${bg} is ${r.toFixed(2)}, needs ${min}`)
}
// run tables: coloured numbers are text, on white cards
for (const [name, hex] of Object.entries(runText)) assert.ok(contrast(hex, p.card) >= 4.5, `runText.${name}`)
// every default run type has its own colour (they fell back to one grey before)
const typeHues = [20, 70, 120, 170, 220, 270, 320]
assert.equal(new Set(typeHues.map(runTypeColor)).size, typeHues.length, 'run types share a colour')
assert.deepEqual(typeHues.map(runTypeColor), ['#e75f66', '#d27b00', '#86a000', '#00b282', '#00a7d9', '#6b89f9', '#bf6bd2'], 'the default colours stay as they were')
// RA-65: the colours to choose from
// how different two colours look (distance in oklab; under about 0.02 nobody sees it)
const oklab = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const apart = (a: string, b: string) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]))
const typeColors = typePalette.map(t => runTypeColor(t.hue))
assert.deepEqual([typePalette.length, new Set(typePalette.map(t => t.name)).size], [28, 28])
for (const h of typeHues) assert.ok(typePalette.some(t => t.hue === h), 'a default colour can be chosen again: ' + h)
typePalette.forEach(({ hue, name }, i) => {
  assert.match(typeColors[i], /^#[0-9a-f]{6}$/)
  assert.ok(contrast(runTypeInk(hue), typeColors[i]) >= 4.5, 'day number on ' + name)
  for (const grey of [p.inkQuaternary, p.fill]) assert.ok(apart(typeColors[i], grey) > 0.12, name + ' looks like no type or no run')
  typeColors.forEach((c, j) => { if (j > i) assert.ok(apart(typeColors[i], c) > 0.05, name + ' looks like ' + typePalette[j].name) })
})

paceColors.forEach((c, i) => { if (i) assert.ok(lum(c) < lum(paceColors[i - 1]) * 0.75, 'each pace shade is clearly darker than the last') })
assert.ok(contrast(p.card, paceColors[0]) >= 2, 'the lightest shade on its white edge')
assert.ok(contrast(p.card, p.routeStart) >= 3 && contrast(p.card, p.routeEnd) >= 3, 'start and end dots on their white ring')
console.log(`tokens.check: ${pairs.length} contrast pairs pass`)
