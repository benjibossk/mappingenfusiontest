import test from 'node:test'
import assert from 'node:assert/strict'
import { FLOOD_TILE, floodRects, floodShapes } from '../src/modules/flood'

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
