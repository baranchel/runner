// Run: node src/races/countdown.check.ts
import assert from 'node:assert/strict'
import { dayOver, left, moment } from './countdown.ts'

assert.equal(moment('2027-04-19', null, 'America/New_York'), Date.UTC(2027, 3, 19, 4), 'Boston midnight = 04:00 UTC')
assert.equal(moment('2027-02-26', '06:00', 'Asia/Jerusalem'), Date.UTC(2027, 1, 26, 4), 'Tel Aviv in winter: UTC+2')
assert.equal(moment('2027-04-30', '06:45', 'Asia/Jerusalem'), Date.UTC(2027, 3, 30, 3, 45), 'Caesarea in summer: UTC+3')
assert.equal(moment('2027-03-14', '07:00', 'America/New_York'), Date.UTC(2027, 2, 14, 11), 'the morning the clocks change')
assert.equal(moment('2027-08-29', '00:00', 'Australia/Sydney'), Date.UTC(2027, 7, 28, 14), 'ahead of UTC: the day before')
assert.equal(moment('2027-01-08', '07:00', null), new Date(2027, 0, 8, 7).getTime(), 'by hand: this phone')
assert.equal(moment('2027-01-08', '07:00', 'No/Where'), new Date(2027, 0, 8, 7).getTime(), 'unknown zone: this phone')

assert.deepEqual(left(90_061_000, 0), { days: 1, h: 1, m: 1, s: 1 })
assert.deepEqual(left(1500, 0), { days: 0, h: 0, m: 0, s: 2 }, 'a started second still counts')
assert.equal(left(1000, 1000), null, 'exactly at the start')
assert.equal(left(1000, 5000), null)

assert.equal(dayOver('2027-04-19', 'America/New_York', Date.UTC(2027, 3, 20, 3, 59)), false, 'still race day in Boston')
assert.equal(dayOver('2027-04-19', 'America/New_York', Date.UTC(2027, 3, 20, 4)), true)
assert.equal(dayOver('2027-12-31', 'Asia/Jerusalem', Date.UTC(2027, 11, 31, 22)), true, 'the last day of a year')
console.log('countdown.check: all passed')
