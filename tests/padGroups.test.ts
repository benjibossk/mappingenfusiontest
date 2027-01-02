import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPads } from '../src/modules/pads'

// a street of 7 m houses up a 5 % slope, in touching rows (two houses, then four each) with 8 m between the rows
const n = 161, g = { cols: n, rows: n, step: 2, minX: 0, minZ: 0 } as never
const ground = () => Array.from({ length: n * n }, (_, i) => 20 + (i % n) * 2 * 0.05)
const box = (x: number, z: number, w: number, d: number) => [x - w / 2, z - d / 2, x + w / 2, z - d / 2, x + w / 2, z + d / 2, x - w / 2, z + d / 2]
const street = Array.from({ length: 28 }, (_, i) => box(20 + i * 7 + Math.floor((i + 2) / 4) * 8, 160, 7, 9))
const at = (h: number[], x: number, z: number) => h[Math.round(z / 2) * n + Math.round(x / 2)]

test('a street on a slope steps between its rows, never inside one', () => {
  const h = ground(); applyPads(h, g, street)
  for (const [i, c] of street.entries()) {
    const ys = [0, 2, 4, 6].map((k) => at(h, c[k], c[k + 1]))
    assert.ok(Math.max(...ys) - Math.min(...ys) < 0.15, `house ${i}: ${ys.map((v) => v.toFixed(2))}`)
  }
  // and it stays a series of terraces, close to the slope
  assert.ok(at(h, 234, 160) - at(h, 22, 160) > 6)
})
