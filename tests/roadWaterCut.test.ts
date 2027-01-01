import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitAtWater, type Water } from '../src/modules/water'

const river: Water = { id: 'R', type: 'river', pts: [0, 500, 500, 500, 1000, 500], width: 40, widths: [40, 120, 40], depth: 2.5, carve: false, wetEdge: true }

test('splitAtWater: a road leg hopping over a river (both vertices dry) is cut, with a gap for the bridge', () => {
  const road = { id: 'ROAD_1', kind: 'spline' as const, closed: false, points: [100, 300, 100, 700] }
  const { gaps, shapes } = splitAtWater([road as never], [river])
  assert.equal(gaps.length, 1)
  assert.equal(shapes.length, 2)
})

test('splitAtWater: a picture river is wet to its local traced width, not only its median', () => {
  const road = { id: 'ROAD_2', kind: 'spline' as const, closed: false, points: [500, 300, 500, 400, 500, 445, 500, 555, 500, 600, 500, 700] }
  const { gaps } = splitAtWater([road as never], [river])
  assert.equal(gaps.length, 1)
  const L = Math.hypot(gaps[0].to[0] - gaps[0].from[0], gaps[0].to[1] - gaps[0].from[1])
  assert.ok(L > 110, String(L))
})

test('splitAtWater: a dry road keeps its own vertices', () => {
  const road = { id: 'ROAD_3', kind: 'spline' as const, closed: false, points: [100, 100, 400, 100, 400, 300] }
  const { shapes } = splitAtWater([road as never], [river])
  assert.deepEqual(shapes[0].points, road.points)
})

test('roadsOutOfWater: a mask road cut at a lake is pulled back by the band reach, a dry end is kept', async () => {
  const { roadsOutOfWater } = await import('../src/modules/water')
  const lake: Water = { id: 'L', type: 'lake', pts: [200, 0, 400, 0, 400, 200, 200, 200], width: 0, depth: 3, carve: false } as never
  const pts = [0, 100, 100, 100, 300, 100]
  const road = { id: 'ROAD_9', pts }
  const shape = { id: 'ROAD_9', kind: 'spline' as const, closed: false, points: pts }
  const plain = roadsOutOfWater([road], [shape as never], [lake])
  const trimmed = roadsOutOfWater([road], [shape as never], [lake], 9)
  assert.equal(trimmed.length, 1)
  const endX = (r: { pts: number[] }) => r.pts[r.pts.length - 2]
  assert.ok(endX(plain[0]) <= 192, String(endX(plain[0])))
  assert.ok(Math.abs(endX(trimmed[0]) - (endX(plain[0]) - 9)) < 0.01, `${endX(trimmed[0])} vs ${endX(plain[0])}`)
  assert.equal(trimmed[0].pts[0], 0) // the dry start is not trimmed
  assert.ok(200 - endX(trimmed[0]) >= 4 + 5 + 3) // band (half 4 + shoulder 5) stops >= 3 m before the outline
})

test('splitAtWater: a crossing drawn as three roads end to end (the bridge is its own way) has one gap, bank to bank', () => {
  const r: Water = { id: 'R2', type: 'river', pts: [0, 500, 500, 500, 1000, 500], width: 10, depth: 1.5, carve: false }
  const piece = (id: string, points: number[]) => ({ id, kind: 'spline' as const, closed: false, points }) as never
  const { gaps, shapes } = splitAtWater([piece('ROAD_A', [300, 300, 300, 495]), piece('ROAD_B', [300, 505, 300, 495]), piece('ROAD_C', [300, 505, 300, 700])], [r])
  assert.equal(shapes.length, 2)
  assert.equal(gaps.length, 1)
  const z = [gaps[0].from[1], gaps[0].to[1]].sort((a, b) => a - b)
  assert.ok(Math.abs(z[0] - 491) < 0.5 && Math.abs(z[1] - 509) < 0.5, String(z))
  // a road that stops in the water has no bank across: no gap
  assert.equal(splitAtWater([piece('ROAD_D', [300, 300, 300, 500])], [r]).gaps.length, 0)
})
