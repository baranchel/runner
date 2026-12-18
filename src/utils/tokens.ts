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
  onRunning:       '#FFFFFF',
  gold:            '#C99A06',
  goldFill:        '#FBF0CC',
  goldText:        '#9A7400',
  danger:          '#D70015',
  success:         '#1F7A36',
} as const

// The old dark-theme names stay so every screen keeps compiling; they now point at light roles.
// New code uses `palette` directly. The old names go screen by screen in phase 3.
export const colors = {
  bgApp:          palette.page,
  bgCard:         palette.card,
  bgSurface:      palette.card,        // cards
  bgElevated:     palette.fillSoft,    // tiles, pills inside cards
  bgChart:        palette.card,

  borderSubtle:   palette.separator,
  borderDefault:  palette.separator,
  borderStrong:   palette.separatorStrong,
  borderFocus:    '#C7C7CC',

  textPrimary:    palette.ink,
  textSecondary:  palette.inkSecondary,
  textMuted:      palette.inkSecondary,
  textDim:        palette.inkTertiary,
  textFaint:      palette.inkTertiary,
  textGhost:      palette.inkTertiary,

  accent:         palette.runningStrong, // links, active tab, selected states, fills
  lime:           palette.runningStrong, // old highlight colour: outlines, highlight text, chart max bar
  highlight:      palette.card,          // former lime / lavender highlight cards are white cards now
  ink:            palette.ink,           // text on white cards
  onAccent:       palette.onRunning,     // text and icons on a Tartan fill
  accentBg:       palette.runningStrong,
  accentHover:    palette.running,
  accentDim:      palette.runningTint,
  accentMuted:    palette.runningPale,

  danger:         palette.danger,
  hrLine:         '#d74f49',   // run screen HR line stays red (spec §2)
  elevLine:       '#3bac68',   // elevation stays green

  iconGold:    '#e8a900',   // run stat icon tints: checked on white in phase 3
  iconTeal:    '#00a6b8',
  iconOrange:  '#dc6600',
  iconSky:     '#6db8e8',

  zone1: '#e8c200',   // zones keep yellow → red (Bar, 2026-12-18)
  zone2: '#e89a00',
  zone3: '#e06f00',
  zone4: '#dc4a28',
  zone5: '#d21f1f',
} as const

// Run type color — oklch(0.66 0.17 <hue>) per hue value.
// Precomputed hex for the HUE_SWATCHES values.
const RUN_TYPE_HEX: Record<number, string> = {
  300: '#9e6ce7',   // purple   — Long Run
  225: '#0061dd',   // blue     — Easy
  155: '#00a85a',   // green    — Recovery
   55: '#dc6600',   // orange   — Tempo
   20: '#e5565d',   // red      — Intervals
   95: '#6cb800',   // lime     — Fartlek
  340: '#d63f7a',   // pink     — Hills
  270: '#6b6fd4',   // indigo
   10: '#e86050',   // red-orange
  190: '#00a6b8',   // teal
}

export const runTypeColor = (hue: number): string =>
  RUN_TYPE_HEX[hue] ?? '#888898'

export const ZONE_COLORS = [
  colors.zone1, colors.zone2, colors.zone3, colors.zone4, colors.zone5,
]
export const zoneColor = (i: number): string => ZONE_COLORS[i] ?? colors.textGhost

export const HUE_SWATCHES = [300, 225, 155, 55, 20, 95, 340, 270, 10, 190]

// SF Pro, the iPhone system font (spec §3). Inter / JetBrains Mono were never loaded, so screens
// already fell back to it; tabular figures for numbers come with the phase 3 screen polish.
export const fonts = {
  body: 'System',
  mono: 'System',
} as const

export const spacing = {
  screenH: 18,
  gap:     20,
  cardP:   14,
  radius:  10,
} as const

// Button hierarchy: one solid Tartan primary per screen; everything else tappable is a Tartan outline.
// Icon-only buttons (back, compare icon) are white bgSurface squares.
export const buttons = {
  primary:     { backgroundColor: colors.lime, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: fonts.body, fontSize: 13, fontWeight: '700', color: colors.onAccent },
  outline:     { borderWidth: 1, borderColor: colors.lime, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  outlineText: { fontFamily: fonts.body, fontSize: 11, fontWeight: '600', color: colors.lime },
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
  distance: palette.running, longest: colors.elevLine, week: '#ff8a2b', month: '#f0567a', total: '#2cc3d4', locked: '#AEAEB2',
  gold: '#f0c040', silver: '#b9bfcc', bronze: '#cd7f45',
} as const

// Sleep stages on the Sleep card (sky shades).
export const sleepColors = { awake: '#3a4a6b', core: '#4f86b8', deep: '#6db8e8', rem: '#a6d8f5' } as const

// RA-8 shoe colours (keys in src/shoes/shoes.ts COLOR_KEYS). 'multi' is drawn as a split dot.
export const shoeColors = {
  black: '#1a1a1a', white: '#f2f2f2', grey: '#8c8c8c', red: '#d74f49', orange: '#dc6600', yellow: '#e8c200',
  green: '#3bac68', blue: '#3d7be0', purple: '#9e6ce7', pink: '#d63f7a', multi: '#c4a3ff',
} as const
