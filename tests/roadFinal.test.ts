import { test } from 'node:test'
import assert from 'node:assert/strict'
import { finalizeRoadShape, roadGeometryIssues, sanitizeRoadFinal } from '../src/modules/roadSanitize'
import type { ProjectShape } from '../src/project'

const road = (points: number[], width = 10): ProjectShape => ({ id: 'r', kind: 'spline', closed: false, points, generator: 'Prefabs/WEGenerators/Roads/RG_Test.et', paramKeys: ['RoadWidth'], paramValues: [String(width)] } as ProjectShape)

test('right angle corner on a wide road: arc, no issue after final pass', () => {
  const out = finalizeRoadShape(road([0, 0, 100, 0, 100, 100], 10))
  assert.deepEqual(roadGeometryIssues(out), [])
  assert.equal(out.lift!.length, out.points.length / 2)
  assert.deepEqual(out.points.slice(0, 2), [0, 0]); assert.deepEqual(out.points.slice(-2), [100, 100])
})
test('5 m zigzag (old lift order) is cleaned', () => {
  const pts: number[] = []; for (let i = 0; i < 40; i++) pts.push(i * 5, i % 2 ? 4 : 0)
  assert.ok(roadGeometryIssues(road(pts, 12)).length > 0)
  assert.deepEqual(roadGeometryIssues(finalizeRoadShape(road(pts, 12))), [])
})
test('self crossing loop is cut', () => {
  const r = sanitizeRoadFinal([0, 0, 50, 0, 50, 30, 25, -30, 25, -80], 6)
  assert.ok(!roadGeometryIssues(road(r, 6)).some((i) => i.kind === 'self-cross'))
})
test('lift heights interpolated onto new points', () => {
  const sh = { ...road([0, 0, 50, 0], 6), lift: [0, 1] }
  const out = finalizeRoadShape(sh)
  const mid = out.points.length / 4 | 0
  assert.ok(Math.abs(out.lift![mid] - out.points[mid * 2] / 50) < 0.01)
})
test('acute junction flagged', () => {
  const main = road([0, 0, 200, 0], 6), spur = road([100, 0, 200, 20], 6)
  assert.ok(roadGeometryIssues(spur, [main]).some((i) => i.kind === 'acute-junction'))
  assert.ok(!roadGeometryIssues(road([100, 0, 100, 100]), [main]).some((i) => i.kind === 'acute-junction'))
})
test('random wiggly roads come out clean', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let n = 0; n < 50; n++) {
    const pts = [0, 0]; let a = 0
    for (let i = 0; i < 30; i++) { a += (rnd() - 0.5) * 2.5; pts.push(pts[pts.length - 2] + Math.cos(a) * (2 + rnd() * 15), pts[pts.length - 1] + Math.sin(a) * (2 + rnd() * 15)) }
    const w = 4 + rnd() * 10, out = finalizeRoadShape(road(pts, w))
    assert.deepEqual(roadGeometryIssues(out).map((i) => `${i.kind} ${i.value.toFixed(3)} w${w.toFixed(1)}`), [], `road ${n}`)
  }
})

test('a gentle curve gets even legs, not short and long ones in turn', () => {
  const pts: number[] = []
  for (let x = -110; x <= 110; x += 11) pts.push(x, 16 * (1 - (x / 110) ** 2))
  const sh = finalizeRoadShape(road(pts, 5.5)), P = sh.points, d: number[] = []
  for (let i = 2; i < P.length; i += 2) d.push(Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]))
  assert.deepEqual(roadGeometryIssues(sh), [])
  assert.ok(Math.max(...d) <= 5.01, `longest ${Math.max(...d)}`)
  for (let i = 1; i < d.length; i++) assert.ok(Math.max(d[i] / d[i - 1], d[i - 1] / d[i]) < 1.3, `${d[i - 1]} then ${d[i]}`)
})
