import test from 'node:test'
import assert from 'node:assert/strict'
import { traceSatRiver } from '../src/modules/satwater.ts'

// 300 x 300 px, 2 m per pixel: a dark winding river on green ground, 20 m wide then 40 m, a pond behind a dyke
const S = 300, M = 2, axis = (x: number) => 300 + 80 * Math.sin(x / 90), half = (x: number) => (x < 300 ? 10 : 20)
function photo(pond = false) {
  const data = new Uint8ClampedArray(S * S * 4)
  let s = 7
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = (x + 0.5) * M, Z = (S - y - 0.5) * M, slope = (80 / 90) * Math.cos(X / 90)
    const d = Math.abs(Z - axis(X)) / Math.hypot(1, slope)
    const wet = d < half(X) || (pond && X > 120 && X < 200 && Z < axis(X) - 30 && Z > axis(X) - 110)
    s = (Math.imul(s, 1103515245) + 12345) >>> 0
    const n = (s >>> 16) % 9, c = wet ? [48, 52, 62] : [105, 125, 80], i = (y * S + x) * 4
    data[i] = c[0] + n; data[i + 1] = c[1] + n; data[i + 2] = c[2] + n; data[i + 3] = 255
  }
  return { width: S, height: S, data }
}
const E = { minX: 0, minZ: 0, maxX: S * M, maxZ: S * M }
const clicks = [20, 150, 290, 430, 580].flatMap((x) => [x, axis(x) + 4])

for (const pond of [false, true]) test(`river follows the water and gets its width${pond ? ', pond next to it left out' : ''}`, () => {
  const r = traceSatRiver(photo(pond), clicks, E)!
  assert.equal(r.widths.length, r.pts.length / 2)
  assert.ok(r.doubt < 0.05)
  for (let i = 0; i < r.widths.length; i++) {
    const x = r.pts[i * 2], z = r.pts[i * 2 + 1]
    if (x < 40 || x > 560) continue
    assert.ok(Math.abs(z - axis(x)) < 12, `off the water at ${x}`)
    if (Math.abs(x - 300) > 50) assert.ok(Math.abs(r.widths[i] - 2 * half(x)) <= 8, `width ${r.widths[i]} at ${x}`)
  }
})
test('keeps the order of the clicks (flow direction)', () => {
  const rev: number[] = []
  for (let i = clicks.length - 2; i >= 0; i -= 2) rev.push(clicks[i], clicks[i + 1])
  const r = traceSatRiver(photo(), rev, E)!
  assert.ok(r.pts[0] > r.pts[r.pts.length - 2])
})
test('a point outside the photo or a single point gives nothing', () => {
  assert.equal(traceSatRiver(photo(), [20, 300, 900, 300], E), null)
  assert.equal(traceSatRiver(photo(), [20, 300], E), null)
})
