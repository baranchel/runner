// Run: node src/races/facts.check.ts
import assert from 'node:assert/strict'
import { priceLines, regText, shortDay, type Details } from './facts.ts'

const t = '2027-01-01', d = (x: Partial<Details>): Details => ({ checked_on: t, ...x })
assert.equal(shortDay('2027-01-20', t), 'Jan 20')
assert.equal(shortDay('2028-02-03', t), 'Feb 3, 2028')

assert.equal(regText(d({}), t), null, 'nothing known, nothing said')
assert.equal(regText(d({ reg_status: 'open', reg_closes: '2027-02-20' }), t), 'Open until Feb 20')
assert.equal(regText(d({ reg_status: 'open', reg_closes: '2027-02-20' }), '2027-02-20'), 'Open until Feb 20', 'the last day counts')
assert.equal(regText(d({ reg_status: 'open', reg_closes: '2027-02-20' }), '2027-02-21'), 'Closed', 'the date wins over an old "open"')
assert.equal(regText(d({ reg_status: 'not_open', reg_opens: '2027-02-01' }), t), 'Opens Feb 1')
assert.equal(regText(d({ reg_status: 'not_open', reg_opens: '2027-02-01' }), '2027-02-01'), 'Open')
assert.equal(regText(d({ reg_status: 'not_open' }), t), 'Not open yet')
assert.equal(regText(d({ reg_status: 'sold_out', reg_closes: '2027-02-20' }), t), 'Sold out')
assert.equal(regText(d({ reg_status: 'lottery' }), t), 'By lottery')

const prices = [{ km: 10, amount: 155, currency: 'ILS' }, { km: 21.0975, amount: 200, currency: 'ILS', until: '2027-01-20' }, { km: 21.0975, amount: 220.5, currency: 'ILS' }]
assert.deepEqual(priceLines(d({ prices }), t), [{ km: 21.0975, text: '₪200 until Jan 20, then ₪220.50' }, { km: 10, text: '₪155' }])
assert.deepEqual(priceLines(d({ prices }), '2027-01-21')[0], { km: 21.0975, text: '₪220.50' }, 'an old price is gone')
const steps = [1, 2, 3].map(n => ({ km: 5, amount: n * 10, currency: 'EUR', until: `2027-0${n}-28` }))
assert.deepEqual(priceLines(d({ prices: steps }), t), [{ km: 5, text: '€10 until Jan 28, then €20' }], 'only the next step')
assert.deepEqual(priceLines(d({}), t), [])
console.log('facts.check: all passed')
