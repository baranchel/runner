import { cToF, fToC, kgToLb, lbToKg, cmToFtIn, ftInToCm, kmToMi, miToKm, parseDist, parseTempInput,
  regionDefaults, regionOf, weekStartDate, distIn } from './units.ts'

let fails = 0
const eq = (a: unknown, b: unknown, msg: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.error('FAIL', msg, a, '≠', b) }
}
const near = (a: number, b: number, tol: number, msg: string) => { if (Math.abs(a - b) > tol) { fails++; console.error('FAIL', msg, a, b) } }

// conversions
near(kmToMi(10), 6.21371, 1e-5, '10 km → mi')
near(miToKm(1), 1.609344, 1e-9, '1 mi → km')
eq(cToF(20), 68, '20 °C → 68 °F')
near(fToC(70), 21.11, 0.01, '70 °F → °C')
near(lbToKg(kgToLb(70)), 70, 1e-9, 'kg round trip')
eq(cmToFtIn(180), { ft: 5, in: 11 }, '180 cm → 5′11″')
eq(cmToFtIn(182.88), { ft: 6, in: 0 }, '6 ft exactly, no "5′12″"')
near(ftInToCm(5, 11), 180.34, 0.01, '5′11″ → cm')
eq(distIn(1.609344, 'mi'), 1, 'distIn mi')

// parsers: typed in the user's unit → km / °C, null when bad
eq(parseDist('10', 'km'), 10, 'km as typed')
near(parseDist('6,2', 'mi')!, 9.978, 0.001, 'mi with comma → km')
eq(parseDist('', 'mi'), null, 'empty')
eq(parseDist('-3', 'km'), null, 'negative')
near(parseTempInput(70, 'f'), 21.11, 0.01, '70 °F typed → °C')
eq(parseTempInput(21, 'c'), 21, '°C unchanged')

// region
eq(regionOf('en-US'), 'US', 'region from en-US')
eq(regionOf('he-IL'), 'IL', 'region from he-IL')
eq(regionOf('en'), null, 'no region')
eq(regionOf('en-u-ca-gregory'), null, 'extension singleton cuts the scan')
eq(regionOf('en-US-u-fw-sun'), 'US', 'region before extension')
eq(regionOf('zh-Hant-TW'), 'TW', 'script subtag skipped')
eq(regionDefaults('US'), { dist: 'mi', temp: 'f', weight: 'lb', height: 'ftin', weekStart: 0 }, 'US')
eq(regionDefaults('GB'), { dist: 'mi', temp: 'c', weight: 'kg', height: 'cm', weekStart: 1 }, 'GB')
eq(regionDefaults('IL'), { dist: 'km', temp: 'c', weight: 'kg', height: 'cm', weekStart: 0 }, 'IL: Sunday')
eq(regionDefaults('DE'), { dist: 'km', temp: 'c', weight: 'kg', height: 'cm', weekStart: 1 }, 'DE')
eq(regionDefaults(null), { dist: 'km', temp: 'c', weight: 'kg', height: 'cm', weekStart: 1 }, 'no region')

// week start: 2026-12-01 is a Tuesday
eq(weekStartDate('2026-12-01', 1), '2026-11-30', 'Monday week across a month edge')
eq(weekStartDate('2026-12-01', 0), '2026-11-29', 'Sunday week across a month edge')
eq(weekStartDate('2026-11-29', 0), '2026-11-29', 'a Sunday starts its own Sunday week')
eq(weekStartDate('2026-11-29', 1), '2026-11-23', 'a Sunday ends a Monday week')

if (fails) { console.error(`${fails} failed`); process.exit(1) }
console.log('units.check: all passed')
