import test from 'node:test'
import assert from 'node:assert/strict'
import { carveWater, type Water } from '../src/modules/water.ts'

// flat ground, a 24 m river running across the 2 m grid at an angle
const grid = { minX: 0, minZ: 0, step: 2, cols: 201, rows: 201 }
const river = (soft: boolean): Water => ({ id: 'R', type: 'river', pts: [20, 60, 200, 130, 380, 200], width: 24, widths: [24, 24, 24], depth: 1.5, carve: false, wetEdge: true, ...(soft ? { softBank: true } : {}) })
/** distance from the axis to the water line on every grid edge it crosses: mean and spread */
function waterLine(soft: boolean) {
  const h = new Array<number>(grid.cols * grid.rows).fill(10), { level } = carveWater(h, grid, [river(soft)])
  const L = Math.hypot(360, 140), dist = (x: number, z: number) => Math.abs((x - 20) * 140 - (z - 60) * 360) / L, ds: number[] = []
  for (let r = 0; r < grid.rows; r++) for (let c = 60; c < 140; c++) for (const [dc, dr] of [[1, 0], [0, 1]]) {
    if (r + dr >= grid.rows) continue
    const i = r * grid.cols + c, j = (r + dr) * grid.cols + c + dc, a = h[i] - level[i], b = h[j] - level[j]
    if (!(a < 0 !== b < 0)) continue
    const t = a / (a - b)
    ds.push(dist((c + dc * t) * 2, (r + dr * t) * 2))
  }
  const mean = ds.reduce((s, v) => s + v, 0) / ds.length
  return { n: ds.length, mean, sd: Math.sqrt(ds.reduce((s, v) => s + (v - mean) ** 2, 0) / ds.length) }
}
test('soft bank: the water line is smooth and stays at the traced width', () => {
  const hard = waterLine(false), soft = waterLine(true)
  assert.ok(soft.n > 50)
  assert.ok(Math.abs(soft.mean - 12) < 0.4, `mean ${soft.mean}`)
  assert.ok(soft.sd < 0.2 && soft.sd < hard.sd / 2, `spread ${soft.sd}, was ${hard.sd}`)
})
