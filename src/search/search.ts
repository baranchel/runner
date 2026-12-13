// RA-35 run search. Pure — `node src/search/search.check.ts` imports it.
// A typed term → candidate tokens (one per metric it could mean) → chips with match counts.
// Pills are tokens; a run must match every one. Spec: docs/superpowers/specs/2026-11-29-search-design.md
import type { Run } from '../types/index.ts'
import { fmtTemp } from '../utils/format.ts'
import { miToKm, parseTempInput, type DistUnit, type TempUnit } from '../utils/units.ts'

export type Metric =
  | 'km' | 'min' | 'pace' | 'time' | 'bpm' | 'spm' | 'climb' | 'kcal' | 'temp'
  | 'month' | 'year' | 'day' | 'text'
export interface Token { metric: Metric; value: number; month?: number; text?: string; label: string }
/** The user's distance + temperature units: what a typed number means and how chips read. Token values stay km / s per km / °C. */
export interface UnitCtx { dist: DistUnit; temp: TempUnit }
const KM: UnitCtx = { dist: 'km', temp: 'c' }
export interface Chip { token: Token; count: number }
export interface Ctx { typeName: (typeId: string | null) => string | null; subLabel: (runId: string) => string | null }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december']
// Table order = chip order: most commonly searched first (km before °), never by match count.
const NUMBER_LABEL: [Metric, string][] = [
  ['km', ''], ['min', ' min'], ['bpm', ' bpm'], ['spm', ' spm'], ['climb', ' m climb'], ['kcal', ' kcal'], ['temp', ''],
]
// Typed unit → metric ("150bpm", "10 km"). Bare "m" is left out: it could be metres of distance or climb.
const ALIAS: Record<string, Metric> = {
  km: 'km', k: 'km', mi: 'km', mile: 'km', miles: 'km', min: 'min', bpm: 'bpm', hr: 'bpm', spm: 'spm', kcal: 'kcal', cal: 'kcal',
  '°': 'temp', c: 'temp', '°c': 'temp', f: 'temp', '°f': 'temp',
}
const ALIAS_MI = new Set(['mi', 'mile', 'miles'])
const ALIAS_F = new Set(['f', '°f'])
const UNITS = Object.keys(ALIAS)
const isAlias = (w: string) => Object.prototype.hasOwnProperty.call(ALIAS, w)
// A trailing "." / "," is allowed: iOS turns a double space into ". ", and "10." is still being typed.
const NUMBER = /^\d+(?:[.,]\d*)?$/

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const clock = (s: string) => s.split(':').reduce((t, p) => t * 60 + Number(p), 0)
const monthOf = (word: string) => (word.length >= 3 ? MONTHS.findIndex(m => m.startsWith(word.toLowerCase())) + 1 : 0)
const within = (a: number | null | undefined, v: number, tol: number) => a != null && Math.abs(a - v) <= tol

export const textToken = (term: string): Token => {
  const t = term.trim().toLowerCase()
  return { metric: 'text', value: 0, text: t, label: `"${t}"` }
}

/** Every reading of a term, in table order (no run data needed). */
export function candidates(term: string, u: UnitCtx = KM): Token[] {
  const t = term.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!t) return []

  const day = t.match(/^(\d{1,2}) ([a-z]+)$/)
  if (day) {
    const d = Number(day[1]), m = monthOf(day[2])
    if (m && d >= 1 && d <= 31) return [{ metric: 'day', value: d, month: m, label: `${d} ${cap(MONTHS[m - 1].slice(0, 3))}` }]
  }
  const mss = t.match(/^\d{1,2}:\d{0,2}$/)  // "5:" and "5:3" are still being typed → read as 5:00 / 5:30
  if (mss) {
    const full = t.padEnd(t.indexOf(':') + 3, '0')
    const sec = clock(full)
    return [{ metric: 'pace', value: u.dist === 'mi' ? sec / miToKm(1) : sec, label: `${full} /${u.dist}` }, { metric: 'time', value: sec, label: `${full} time` }]
  }
  if (/^\d{1,2}:\d{2}:\d{2}$/.test(t)) return [{ metric: 'time', value: clock(t), label: `${t} time` }]

  const num = t.match(/^(\d+(?:[.,]\d*)?) ?([a-z°]*)$/)
  if (num) {
    const n = Number(num[1].replace(',', '.'))
    const only = num[2] && isAlias(num[2]) ? ALIAS[num[2]] : undefined
    // a suffix still being typed ("150 b", "10 mi") keeps every number reading, so the list doesn't flash empty
    const typing = !!num[2] && !only && (UNITS.some(u => u.startsWith(num[2])) || MONTHS.some(m => m.startsWith(num[2])))
    if (num[2] && !only && !typing) return [textToken(t)]
    const out: Token[] = []
    if (!only && /^(19|20)\d\d$/.test(num[1])) out.push({ metric: 'year', value: n, label: num[1] })
    // a typed unit wins over the user's setting ("10 mi" in km mode, "70 f" in °C mode)
    const distU: DistUnit = ALIAS_MI.has(num[2]) ? 'mi' : num[2] === 'km' || num[2] === 'k' ? 'km' : u.dist
    const tempU: TempUnit = ALIAS_F.has(num[2]) ? 'f' : num[2] === 'c' || num[2] === '°c' ? 'c' : u.temp
    for (const [metric, suffix] of NUMBER_LABEL) {
      if (only && metric !== only) continue
      out.push(metric === 'km' ? { metric, value: distU === 'mi' ? miToKm(n) : n, label: `${n} ${distU}` }
        : metric === 'temp' ? { metric, value: parseTempInput(n, tempU), label: `${n}°${tempU === u.temp ? '' : tempU.toUpperCase()}` }
        : { metric, value: n, label: `${n}${suffix}` })
    }
    return out
  }

  const m = monthOf(t)
  return m ? [{ metric: 'month', value: m, label: cap(MONTHS[m - 1]) }, textToken(t)] : [textToken(t)]
}

export function matches(run: Run, token: Token, ctx: Ctx): boolean {
  const v = token.value
  switch (token.metric) {
    case 'km':    return within(run.distanceKm, v, v * 0.05)
    case 'min':   return within(run.timeSec / 60, v, v * 0.05)
    case 'pace':  return run.distanceKm > 0 && within(run.timeSec / run.distanceKm, v, 10)
    case 'time':  return within(run.timeSec, v, v * 0.05)
    case 'bpm':   return within(run.avgHr, v, 5)
    case 'spm':   return within(run.cadence, v, 5)
    case 'climb': return within(run.elevGain, v, v * 0.2)
    case 'kcal':  return within(run.calories, v, v * 0.1)
    case 'temp':  return within(run.weather?.tempC, v, 2)
    case 'month': return Number(run.date.slice(5, 7)) === v
    case 'year':  return Number(run.date.slice(0, 4)) === v
    case 'day':   return Number(run.date.slice(5, 7)) === token.month && Number(run.date.slice(8, 10)) === v
    case 'text': {
      const hay = [run.name, run.notes, ctx.typeName(run.typeId), ctx.subLabel(run.id)]
        .filter(Boolean).join(' ').toLowerCase()
      return hay.includes(token.text ?? '')
    }
  }
}

export const search = (runs: Run[], tokens: Token[], ctx: Ctx): Run[] =>
  tokens.length ? runs.filter(r => tokens.every(t => matches(r, t, ctx))) : runs

/** Chips for the term being typed: only readings with ≥ 1 run, in table order (most commonly searched first). */
export function suggest(term: string, runs: Run[], ctx: Ctx, u: UnitCtx = KM): Chip[] {
  return candidates(term, u)
    .map(token => ({ token, count: runs.filter(r => matches(r, token, ctx)).length }))
    .filter(c => c.count > 0)
}

// A number + the word after it stay one term while that word could still be a unit, or a month after a day 1–31
// ("10 k", "14 n"); "2026 nov" splits, so the year becomes its own pill.
const joins = (num: string, next: string, typing: boolean) => {
  const w = next.toLowerCase()
  const day = /^\d{1,2}$/.test(num) && Number(num) >= 1 && Number(num) <= 31
  return typing
    ? w === '' || (day && MONTHS.some(m => m.startsWith(w))) || UNITS.some(u => u.startsWith(w))
    : (day && monthOf(w) > 0) || isAlias(w)
}

/** Splits the box text at typed spaces: finished terms (→ pills) and the term still being typed. */
export function splitDraft(text: string): { commits: string[]; rest: string } {
  const words = text.replace(/^\s+/, '').split(/\s+/)  // a trailing space leaves a last ''
  const commits: string[] = []
  let i = 0
  while (i < words.length - 1) {
    const w = words[i], next = words[i + 1], typing = i + 1 === words.length - 1
    if (NUMBER.test(w) && joins(w, next, typing)) {
      if (typing) break
      commits.push(`${w} ${next}`)
      i += 2
    } else {
      commits.push(w)
      i += 1
    }
  }
  return { commits, rest: words.slice(i).join(' ') }
}

/** Extra card line for a matched metric the run card doesn't show (HR, cadence, climb, kcal, temperature). */
export function matchedValue(run: Run, tokens: Token[], unit: TempUnit = 'c'): string | null {
  for (const t of tokens) {
    if (t.metric === 'bpm' && run.avgHr != null) return `avg HR ${Math.round(run.avgHr)}`
    if (t.metric === 'spm' && run.cadence != null) return `cadence ${Math.round(run.cadence)} spm`
    if (t.metric === 'climb' && run.elevGain != null) return `climb ${Math.round(run.elevGain)} m`
    if (t.metric === 'kcal' && run.calories != null) return `${Math.round(run.calories)} kcal`
    if (t.metric === 'temp' && run.weather) return fmtTemp(run.weather.tempC, unit)
  }
  return null
}
