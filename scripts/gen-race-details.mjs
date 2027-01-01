// Run: node scripts/gen-race-details.mjs
// supabase/race-data/details.json (with the pages each fact was read on) → src/races/details.json (what the app shows). A bad row stops the script.
import { readFileSync, writeFileSync } from 'node:fs'

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))
const races = new Map(read('../supabase/race-data/races.json').map(r => [r.id, r])), all = read('../supabase/race-data/details.json'), out = {}
const day = /^\d{4}-\d\d-\d\d$/, time = /^([01]\d|2[0-3]):[0-5]\d$/, url = /^https?:\/\/[^\s/]+\.[^\s]+$/
const KEYS = ['checked_on', 'register_url', 'reg_status', 'reg_opens', 'reg_closes', 'prices', 'kit', 'start_place', 'finish_place', 'gates', 'limits']
for (const [id, d] of Object.entries(all)) {
  const r = races.get(id), ok = (x, why) => { if (!x) throw new Error(`${id}: ${why}`) }
  ok(r, 'no such race')
  const has = km => (r.distances_km ?? []).includes(Number(km)), text = t => typeof t === 'string' && t.trim() && t.length <= 90
  for (const k of Object.keys(d)) ok([...KEYS, 'sources'].includes(k), `unknown field ${k}`)
  ok(day.test(d.checked_on), 'checked_on')
  ok(d.sources?.length && d.sources.every(s => url.test(s)), 'facts without a source')
  ok(!d.register_url || url.test(d.register_url), 'register_url')
  ok(!d.reg_status || ['open', 'not_open', 'closed', 'lottery', 'sold_out'].includes(d.reg_status), 'reg_status')
  for (const k of ['reg_opens', 'reg_closes']) ok(!d[k] || (day.test(d[k]) && d[k] <= r.date), `${k} ${d[k]}`)
  ok(!d.gates || time.test(d.gates), 'gates')
  for (const k of ['start_place', 'finish_place']) ok(d[k] == null || text(d[k]), k)
  for (const p of d.prices ?? []) ok(has(p.km) && p.amount >= 0 && /^[A-Z]{3}$/.test(p.currency) && (!p.until || (day.test(p.until) && p.until <= r.date)), `price ${JSON.stringify(p)}`)
  for (const k of d.kit ?? []) ok(text(k.place) && text(k.when), `kit ${JSON.stringify(k)}`)
  for (const [km, t] of Object.entries(d.limits ?? {})) ok(has(km) && /^\d{1,2}:[0-5]\d$/.test(t), `limit ${km} ${t}`)
  out[id] = Object.fromEntries(KEYS.filter(k => d[k] != null).map(k => [k, d[k]]))
}
writeFileSync(new URL('../src/races/details.json', import.meta.url), `{\n${Object.entries(out).map(([id, d]) => `  ${JSON.stringify(id)}: ${JSON.stringify(d)}`).join(',\n')}\n}\n`)
console.log(`${Object.keys(out).length} races with details`)
