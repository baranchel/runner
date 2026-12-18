// Run: node src/routes/place.check.ts
import assert from 'node:assert/strict'
import { placeName, samples } from './place.ts'
import { WORLD } from './route.ts'

const il = (city?: string, area?: string) => ({ city, area, country: 'Israel' })
assert.equal(placeName([il('Tel Aviv', 'Tel Aviv District'), il('Tel Aviv', 'Tel Aviv District')]), 'Tel Aviv, Israel')
assert.equal(placeName([il('Tel Aviv', 'Tel Aviv District'), il(), {}]), 'Tel Aviv, Israel', 'missing parts do not count against a match')
assert.equal(placeName([il('Tel Aviv', 'Tel Aviv District'), il('Ramat Gan', 'Tel Aviv District')]), 'Tel Aviv District, Israel', 'several cities')
assert.equal(placeName([il(undefined, 'North District')]), 'North District, Israel', 'no city known')
assert.equal(placeName([il('Tel Aviv', 'Tel Aviv District'), il('Rishon LeZion', 'Center District')]), 'Israel', 'several areas')
assert.equal(placeName([il()]), 'Israel', 'no area known')
assert.equal(placeName([{ city: 'Annemasse', country: 'France' }, { city: 'Geneva', country: 'Switzerland' }, { city: 'Annemasse', country: 'France' }]),
  'France · Switzerland', 'several countries, in route order')
assert.equal(placeName([{ city: 'Singapore', country: 'Singapore' }]), 'Singapore', 'same name only once')
assert.equal(placeName([{}, {}]), '', 'nothing found')

// Samples follow the length of the line, not the number of points
const w = (x: number, y: number) => [x / WORLD, y / WORLD]
assert.deepEqual(samples([[0, 0], [10, 0], [20, 0], [400, 0]]), [w(0, 0), w(100, 0), w(200, 0), w(300, 0), w(400, 0)])
assert.deepEqual(samples([[0, 0], [100, 0], [0, 0]], 3), [w(0, 0), w(100, 0), w(0, 0)], 'out and back')
console.log('place.check: all passed')
