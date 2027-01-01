// What the race page says about signing up. The facts come from the races' own sites (supabase/race-data/details.json). Pure. Check: node src/races/facts.check.ts
import { MONTHS } from '../utils/format.ts'

export interface Price { km: number; amount: number; currency: string; until?: string }   // until = the last day of this price
/** Everything is optional: what a site doesn't say clearly is left out, never guessed. */
export interface Details {
  checked_on: string
  register_url?: string; reg_status?: 'open' | 'not_open' | 'closed' | 'lottery' | 'sold_out'; reg_opens?: string; reg_closes?: string
  prices?: Price[]; kit?: { place: string; when: string }[]
  start_place?: string; finish_place?: string; gates?: string
  limits?: Record<string, string>   // km → "5:50"
}

/** "Jan 20", with the year when it isn't this one. */
export const shortDay = (date: string, today: string): string =>
  `${MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3)} ${Number(date.slice(8))}${date.slice(0, 4) === today.slice(0, 4) ? '' : `, ${date.slice(0, 4)}`}`

/** Dates win over what the site said on the day it was read, so the line doesn't get old. null = not known. */
export function regText(d: Details, today: string): string | null {
  if (d.reg_status === 'sold_out') return 'Sold out'
  if (d.reg_status === 'closed' || (d.reg_closes && d.reg_closes < today)) return 'Closed'
  if (d.reg_opens && d.reg_opens > today) return `Opens ${shortDay(d.reg_opens, today)}`
  if (d.reg_status === 'lottery') return 'By lottery'
  if (d.reg_status === 'open' || d.reg_opens) return d.reg_closes ? `Open until ${shortDay(d.reg_closes, today)}` : 'Open'
  if (d.reg_status === 'not_open') return 'Not open yet'
  return d.reg_closes ? `Until ${shortDay(d.reg_closes, today)}` : null
}

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount)

/** One line per distance, longest first: "₪200 until Jan 20, then ₪220". Today's price and the next one; those that have ended are left out. */
export function priceLines(d: Details, today: string): { km: number; text: string }[] {
  const now = (d.prices ?? []).filter(p => !p.until || p.until >= today)
  return [...new Set(now.map(p => p.km))].sort((a, b) => b - a).map(km => {
    const [p, next] = now.filter(x => x.km === km)
    return { km, text: money(p.amount, p.currency) + (p.until ? ` until ${shortDay(p.until, today)}` : '') + (next ? `, then ${money(next.amount, next.currency)}` : '') }
  })
}
