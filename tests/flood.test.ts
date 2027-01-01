import test from 'node:test'
import assert from 'node:assert/strict'
import { FLOOD_TILE, floodRects, floodShapes, raiseBridgeEnds } from '../src/modules/flood'

// 1 km square at 4 m: marsh at 2.5 m, a road bank at 3.5 m along x = 500, low ground (1 m) east of x = 800
const g = { cols: 251, rows: 251, step: 4, minX: 0, minZ: 0 }
const H = new Float32Array(g.cols * g.rows)
for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) { const x = c * 4; H[r * g.cols + c] = Math.abs(x - 500) <= 4 ? 3.5 : x > 800 ? 1 : 2.5 }
const f = { id: 'A', level: 3, pts: [100, 100, 800, 100, 800, 900, 100, 900] }
const at = (x: number, z: number) => H[Math.round(z / 4) * g.cols + Math.round(x / 4)]

test('the sheets cover the flooded ground once and never the low ground outside', () => {
  const R = floodRects(f, H, g)
  const over = (x: number, z: number) => R.filter(([a, b, c, d]) => x > a && x < c && z > b && z < d).length
  for (let x = 121; x < 780; x += 20) for (let z = 121; z < 880; z += 20) assert.equal(over(x, z), 1, `${x},${z}`)
  for (let z = 50; z < 950; z += 20) assert.equal(over(830, z), 0)
  for (const [a, b, c, d] of R) assert.ok(c - a <= FLOOD_TILE && d - b <= FLOOD_TILE)
  assert.ok(R.length < 12, `${R.length} sheets`)
})

test('every point of a sheet lies at the water level, also under a bank, with at most 60 points', () => {
  const S = floodShapes([f], H, g, at)
  for (const s of S) {
    assert.ok(s.points.length / 2 <= 60)
    s.lift!.forEach((l, i) => assert.ok(Math.abs(at(s.points[i * 2], s.points[i * 2 + 1]) + l - 3) < 0.02))
  }
})

test('nothing is flooded when the ground is above the level', () => {
  assert.equal(floodRects({ ...f, level: 0.5 }, H, g).length, 0)
})

test('the road ends of a bridge in the flood stand above the water, the river bed between them is kept', () => {
  const B = H.slice(), low = (x: number, z: number) => B[Math.round(z / 4) * g.cols + Math.round(x / 4)]
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) if (Math.abs(c * 4 - 300) < 24) B[r * g.cols + c] = 0.5
  raiseBridgeEnds([f], B, g, [{ id: 'R', from: [288, 400], to: [312, 400] }, { id: 'R', from: [288, 40], to: [312, 40] }], () => 3)
  for (const x of [264, 276, 288, 312, 324, 336]) assert.ok(low(x, 400) >= 3.49, `${x}`)
  assert.equal(low(300, 400), 0.5); assert.equal(low(284, 440), 0.5)
  assert.equal(low(288, 40), 0.5) // a bridge outside the flood
})

test('a bridge between two roads of different heights gets one deck height and a ramp on each side', () => {
  const B = new Float32Array(g.cols * g.rows), lowAt = (x: number, z: number) => B[Math.round(z / 4) * g.cols + Math.round(x / 4)]
  // road 5 m high west of the river and 6 m high east of it; the banks are dug to 3.5 m over the last 10 m
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) { const x = c * 4; B[r * g.cols + c] = x > 290 && x < 310 ? 0.5 : x >= 276 && x <= 324 ? 3.5 : x < 300 ? 5 : 6 }
  raiseBridgeEnds([f], B, g, [{ id: 'R', from: [288, 400], to: [312, 400] }], () => 3)
  assert.ok(Math.abs(lowAt(288, 400) - lowAt(312, 400)) < 0.1)
  const line = [264, 268, 272, 276, 280, 284, 288].map((x) => lowAt(x, 400)), east = [312, 316, 320, 324, 328, 332].map((x) => lowAt(x, 400))
  for (const l of [line, east]) for (let i = 1; i < l.length; i++) assert.ok(Math.abs(l[i] - l[i - 1]) < 0.5, `step ${l}`)
  assert.equal(lowAt(300, 400), 0.5) // the river bed is left alone
})

test('a bridge parcel with its own deck height gets its ramps outside flooded land too', () => {
  const B = new Float32Array(g.cols * g.rows), lowAt = (x: number, z: number) => B[Math.round(z / 4) * g.cols + Math.round(x / 4)]
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) { const x = c * 4; B[r * g.cols + c] = x > 290 && x < 310 ? 0.5 : x >= 276 && x <= 324 ? 2.5 : 5 }
  raiseBridgeEnds([], B, g, [{ id: 'R', from: [288, 400], to: [312, 400], level: 5.1 }], () => 3)
  for (const x of [268, 272, 276, 280, 284, 288, 312, 316, 320, 324, 328]) assert.ok(Math.abs(lowAt(x, 400) - 5.05) < 0.2, `${x}: ${lowAt(x, 400)}`)
  assert.equal(lowAt(300, 400), 0.5)
})

test('the ground meets the deck at its very end on a slanted bridge', () => {
  const q = { cols: 101, rows: 101, step: 2.125, minX: 0, minZ: 0 }, a = 0.6, ux = Math.cos(a), uz = Math.sin(a), m = 106
  const B = new Float32Array(q.cols * q.rows)
  for (let r = 0; r < q.rows; r++) for (let c = 0; c < q.cols; c++) { const d = Math.abs((c * q.step - m) * ux + (r * q.step - m) * uz); B[r * q.cols + c] = d < 5 ? 1 : d < 14 ? 3.5 : 5 }
  raiseBridgeEnds([], B, q, [{ id: 'R', from: [m - 10 * ux, m - 10 * uz], to: [m + 10 * ux, m + 10 * uz], level: 5.1 }], () => 3)
  const at2 = (x: number, z: number) => { const u = x / q.step, v = z / q.step, c = Math.floor(u), r = Math.floor(v), e = u - c, f = v - r, k = r * q.cols + c; return (B[k] * (1 - e) + B[k + 1] * e) * (1 - f) + (B[k + q.cols] * (1 - e) + B[k + q.cols + 1] * e) * f }
  for (const d of [-25, -20, -15, -12, -10, 10, 12, 15, 20, 25]) assert.ok(Math.abs(at2(m + d * ux, m + d * uz) - 5.07) < 0.12, `${d}: ${at2(m + d * ux, m + d * uz)}`)
  assert.equal(at2(m, m), 1)
})
