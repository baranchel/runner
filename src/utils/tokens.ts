// Light Tartan palette (spec docs/superpowers/specs/2026-12-18-design-refresh-design.md §2).
// running = charts, oval, dots, bars. runningStrong = anything that is text or carries text (links,
// active tab, the main button): white on running is only 4.2:1. Checked by tokens.check.ts.
export const palette = {
  page:            '#F2F2F7',
  card:            '#FFFFFF',
  ink:             '#1C1C1E',
  inkSecondary:    '#6E6E73',
  inkTertiary:     '#86868B',
  inkQuaternary:   '#AEAEB2',
  separator:       '#E5E5EA',
  separatorStrong: '#D1D1D6',
  fill:            '#E3E3E8',
  fillSoft:        '#EFEFF4',
  running:         '#E2401F',
  runningStrong:   '#C8361A',
  runningSoft:     '#F08A70',
  runningPale:     '#F6C4B6',
  runningTint:     '#FBE3DC',
  runningDeep:     '#8F2412',
  onRunning:       '#FFFFFF',
  gold:            '#C99A06',
  goldFill:        '#FBF0CC',
  goldText:        '#9A7400',
  danger:          '#D70015',
  success:         '#1F7A36',
  routeStart:      '#1F7A36',
  routeEnd:        '#D70015',
} as const

const num = { fontVariant: ['tabular-nums'] as ('tabular-nums')[] }   // digits keep their width, so numbers don't jump

/** For names listed under each other ("15 min", "5 min"): with equal-width digits a leading 1 looks pushed to the right. */
export const listDigits = { fontVariant: ['proportional-nums'] as ('proportional-nums')[] }

// Type scale (spec §3). The system font needs no fontFamily.
export const font = {
  hero:       { fontSize: 34, fontWeight: '700', color: palette.ink, ...num },
  number:     { fontSize: 28, fontWeight: '600', color: palette.ink, ...num },
  stat:       { fontSize: 20, fontWeight: '600', color: palette.ink, ...num },
  section:    { fontSize: 20, fontWeight: '600', color: palette.ink },
  body:       { fontSize: 17, color: palette.ink, ...num },
  bodyStrong: { fontSize: 17, fontWeight: '600', color: palette.ink, ...num },
  support:    { fontSize: 15, color: palette.inkSecondary, ...num },
  caption:    { fontSize: 13, color: palette.inkSecondary, ...num },
  chart:      { fontSize: 11, color: palette.inkSecondary, ...num },
  link:       { fontSize: 15, fontWeight: '600', color: palette.runningStrong },
} as const

// Shapes (spec §4): flat white cards on the grey page, no border, no shadow.
export const shape = {
  screen: { flex: 1, backgroundColor: palette.page },
  content: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  card:   { backgroundColor: palette.card, borderRadius: 14, padding: 16 },
  field:  { backgroundColor: palette.card, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, fontSize: 17, color: palette.ink },
  fieldInCard: { backgroundColor: palette.fillSoft, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, fontSize: 17, color: palette.ink },
  divider: { height: 0.5, backgroundColor: palette.separatorStrong },
} as const

// Run data. *Text = coloured numbers in tables; the others fill chart shapes.
export const runColors = { hr: '#d74f49', elevation: '#3bac68', warn: '#dc6600' } as const
export const runText = { distance: palette.ink, time: palette.ink, pace: '#AD5000', hr: '#C93A34', warn: '#AD5000' } as const

// Splits as bars: the blues of the pace chart; the fastest is darker.
export const splitBlue = { fast: '#2f6fe0', rest: '#7db0ff' } as const

// Heatmap: no run, then four steps of distance. White text from step 3 on.
export const heatColors = [palette.fill, palette.runningPale, palette.runningSoft, palette.runningStrong, palette.runningDeep] as const
// Pace on the live map, slow → fast: one hue, only darker, so colour-blind users can read it. No green or red: those are start and end.
export const paceColors = ['#6DB3EE', '#4596E0', '#2679CB', '#175AA6', '#0B3A7E'] as const
// RA-79 how hard a run felt, 1 → 10. The number on it: effortInk().
export const effortColors = ['#7CCB8B', '#63BF76', '#8CC63F', '#D9CB2E', '#F5B921', '#F79A1F', '#F47B20', '#EE5A24', '#DD3A22', '#B71C2E'] as const
export const effortInk = (rpe: number): string => (rpe > 8 ? palette.onRunning : palette.ink)

// RA-69 the recap as a story: what is around the card, and the round buttons on it.
export const story = { ground: '#000000', control: '#3A3A3C' } as const
// RA-69 year recap cards. best = what a card is about; quiet = the other bars; idle = days without a run (their size says it too).
// tile = the boxes of the summary card. Bold changes its ground from card to card.
export const recapGrounds = {
  bold: [
    { fill: palette.runningDeep, ink: palette.card, soft: palette.runningPale, best: '#FFD25E', quiet: palette.runningSoft, idle: '#D9735B', tile: '#75190B' },
    { fill: palette.ink, ink: palette.card, soft: palette.runningPale, best: '#FFD25E', quiet: palette.running, idle: '#6E6E73', tile: '#3A3A3C' },
  ],
  light: [{ fill: palette.card, ink: palette.ink, soft: palette.inkSecondary, best: palette.runningStrong, quiet: palette.runningSoft, idle: palette.inkQuaternary, tile: palette.page }],
} as const

// RA-68 the wall calendar: the one place with shading. roll = the back of the turning page, top → bottom; ring = left → right.
export const paper = { edge: '#D1D1D6', under: '#E9E9EE', shade: '#000000', roll: ['#FFFFFF', '#F4F4F6', '#C6C6CC', '#E8E8EC'], ring: ['#77777C', '#F0F0F2', '#8B8B90'] } as const

// RA-67 the race page: the light at the start. ground carries white text; tint lies over the city's picture.
export const skies = {
  night: { ground: '#1B1B4B', tint: 'rgba(20,16,80,0.52)' },
  dawn:  { ground: '#A9533F', tint: 'rgba(255,130,70,0.24)' },
  day:   { ground: '#2F6CA3', tint: 'rgba(0,0,0,0)' },
  dusk:  { ground: '#7B4A78', tint: 'rgba(190,70,110,0.30)' },
} as const

// RA-65: a run type's colour is one number, RunType.hue: 0-359 normal, +360 light, +720 dark (yellow = 95 + 360).
// Hues repeat every 360, so an app version that doesn't know the shades shows the same hue at normal brightness.
const SHADES = [[0.66, 0.17], [0.83, 0.16], [0.43, 0.12]] as const   // oklch lightness, chroma
const DARK = 2
const shadeOf = (hue: number) => { const i = Math.floor(hue / 360); return i > 0 && i < SHADES.length ? i : 0 }
/** Text on a run type's colour. */
export const runTypeInk = (hue: number): string => (shadeOf(hue) === DARK ? palette.onRunning : palette.ink)
/** The colours to choose from, in the order shown. The names are for VoiceOver. */
export const typePalette: readonly { hue: number; name: string }[] = ([
    [20, 'Red'], [45, 'Orange'], [70, 'Amber'], [95, 'Mustard'], [120, 'Moss green'], [145, 'Green'], [170, 'Jade'],
    [195, 'Teal'], [220, 'Cyan'], [245, 'Blue'], [270, 'Indigo'], [295, 'Violet'], [320, 'Purple'], [350, 'Magenta'],
    [360 + 20, 'Pink'], [360 + 60, 'Light orange'], [360 + 95, 'Yellow'], [360 + 125, 'Lime'], [360 + 165, 'Mint'], [360 + 230, 'Sky blue'], [360 + 310, 'Lilac'],
    [720 + 20, 'Dark red'], [720 + 55, 'Brown'], [720 + 110, 'Olive'], [720 + 150, 'Forest green'], [720 + 215, 'Petrol'], [720 + 265, 'Navy'], [720 + 320, 'Plum'],
  ] as const).map(([hue, name]) => ({ hue, name }))

// oklch → hex. React Native can't read oklch().
export function runTypeColor(hue: number): string {
  const [light, chroma] = SHADES[shadeOf(hue)]
  const a = chroma * Math.cos(hue * Math.PI / 180), b = chroma * Math.sin(hue * Math.PI / 180)
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map(x => Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)))
  return '#' + rgb.map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')
}

// Heart rate zones 1-5, yellow → red (Bar, 2026-12-18).
export const ZONE_COLORS = ['#e8c200', '#e89a00', '#e06f00', '#dc4a28', '#d21f1f']
export const zoneColor = (i: number): string => ZONE_COLORS[i] ?? palette.inkTertiary

// Button hierarchy: one filled Tartan button per screen or card; every other action is plain Tartan text.
export const buttons = {
  primary:     { backgroundColor: palette.runningStrong, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 15, fontWeight: '600', color: palette.onRunning },
  link:        { paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  linkText:    { fontSize: 15, fontWeight: '600', color: palette.runningStrong },
} as const

// Health groups (spec §2): one colour per category, on the category name, icon and small chart.
export const groupColors = {
  heart:    '#FF2D78',
  fitness:  '#34C759',
  form:     palette.running,   // running form is running
  sleep:    '#32ADE6',
  body:     '#AF52DE',
  activity: '#5E5CE6',
} as const

// Label text: darker shades of groupColors so 10-13 pt labels stay readable (>= 4.5:1 on white).
export const groupLabelColors = {
  heart:    '#C9004E',
  fitness:  '#1F7A36',
  form:     palette.runningStrong,
  sleep:    '#0B6E99',
  body:     '#8E3FB8',
  activity: '#4B49C9',
} as const

// RA-37 badges. locked = not earned yet; gold / silver / bronze = podium places.
export const badgeColors = {
  distance: palette.running, longest: runColors.elevation, week: '#ff8a2b', month: '#f0567a', total: '#2cc3d4', locked: '#AEAEB2',
  gold: '#f0c040', silver: '#b9bfcc', bronze: '#cd7f45',
} as const

// Sleep stages on the Sleep card (sky shades).
export const sleepColors = { awake: palette.separatorStrong, rem: '#A6D8F5', core: '#32ADE6', deep: '#0B6E99' } as const

// RA-8 shoe colours (keys in src/shoes/shoes.ts COLOR_KEYS). 'multi' is drawn as a split dot.
export const shoeColors = {
  black: '#1a1a1a', white: '#f2f2f2', grey: '#8c8c8c', red: '#d74f49', orange: '#dc6600', yellow: '#e8c200',
  green: '#3bac68', blue: '#3d7be0', purple: '#9e6ce7', pink: '#d63f7a', multi: '#c4a3ff',
} as const
