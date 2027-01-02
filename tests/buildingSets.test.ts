import test from 'node:test'
import assert from 'node:assert/strict'
import { readPack } from '../src/modules/buildingPack'
import { fitSets, poseOnOutline, readSets, setParts } from '../src/modules/buildingSets'
import { osmBuildings } from '../src/modules/realBuildings'
import { applyPads } from '../src/modules/pads'

const path = (n: string) => `{0123456789ABCDEF}Prefabs/${n}.et`
const part = (n: string, x: number, z: number, yaw: number, w: number, d = 7) => ({ prefab: [path(n), path(n + '_v2')], x, z, yaw, w, d })
// an L: a 20 m range along X, a 10 m wing on its left end towards +Z
const L = { set: 'L', parts: [part('House', 5, 0, 0, 10), part('Corner', -5, 0, 0, 10), part('Wing', -6.5, 8.5, 90, 10)] }
const single = { prefab: path('Small'), w: 10, d: 7, cat: 'farm', use: 'country' }
const pack = [single, L]
const ringL = [-10, -3.5, 10, -3.5, 10, 3.5, -3, 3.5, -3, 13.5, -10, 13.5]
const turn = (p: number[], yaw: number, x: number, z: number) => { const a = (yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return p.map((v, i) => (i % 2 ? z - p[i - 1] * s + v * c : x + v * c + p[i + 1] * s)) }

test('a pack file holds models and sets, a damaged set is refused', () => {
  assert.equal(readPack(pack).length, 1); assert.equal(readSets(pack).length, 1)
  assert.throws(() => readPack([single, { set: 'x', parts: [] }])); assert.throws(() => readPack([single, { set: 'x', parts: [{ ...part('a', 0, 0, 0, 5), prefab: 'a.et' }] }]))
})

test('an L footprint turned any way gets the L, its wing on the real wing', () => {
  for (const yaw of [0, 37, 118, 250]) {
    const ring = turn(ringL, yaw, 500, 300), best = fitSets(ring, readSets(pack), yaw)[0]
    assert.ok(best.iou > 0.95, `${yaw}: ${best.iou}`)
    const wing = setParts(best).find((p) => p.prefab.includes('Wing'))!, [x, z] = turn([-6.5, 8.5], yaw, 500, 300)
    assert.ok(Math.hypot(wing.x - x, wing.z - z) < 0.5)
  }
})

test('the mirrored L is not accepted as a good match', () => {
  const b = fitSets(ringL.map((v, i) => (i % 2 ? v : -v)), readSets(pack), 0, 0.9)
  assert.equal(b.length, 0)
})

test('a lone farm takes the set, one look for all its parts, and nothing else stands on it', () => {
  const b = osmBuildings([turn(ringL, 20, 0, 0)], readPack(pack), [], new Set(), undefined, readSets(pack))
  assert.equal(b.sets, 1); assert.equal(b.placed.length, 3)
  assert.equal(new Set(b.placed.map((p) => p.set)).size, 1)
  assert.ok([0, 3].includes(b.placed.filter((p) => p.prefab.includes('_v2')).length))
})

test('a set with an outline goes on that footprint only, at its exact place', () => {
  const s = readSets([{ ...L, outline: ringL }])[0]
  const p = poseOnOutline(turn(ringL, 73, 900, -40), s)!
  assert.ok(Math.abs(p.x - 900) < 0.01 && Math.abs(p.z + 40) < 0.01 && Math.abs(p.yaw - 73) < 0.01)
  assert.equal(poseOnOutline(turn(ringL.map((v, i) => (i % 2 ? v * 1.2 : v)), 73, 900, -40), s), null)
  assert.equal(fitSets(ringL, [s], 0).length, 0)
})

test('the parts of one building share one level on a steep slope', () => {
  const n = 41, g = { cols: n, rows: n, step: 2, minX: -40, minZ: -40 } as never
  const h = Array.from({ length: n * n }, (_, i) => 50 + (i % n) * 2 * 0.2)
  const b = setParts(fitSets(ringL, readSets(pack), 0)[0])
  const level = (sets?: string[]) => { const f = applyPads(h.slice(), g, b.map((p) => p.corners), [], sets)!; return b.map((p) => f.own[Math.round((p.z + 40) / 2) * n + Math.round((p.x + 40) / 2)]) }
  const own = level(['a', 'a', 'a'])
  assert.ok(Math.max(...own) - Math.min(...own) < 1e-3)
  assert.ok(Math.max(...level()) - Math.min(...level()) > 0.5)
})

test('a church modelled from its own footprint stands there, the other churches keep the church models', () => {
  const church = { prefab: path('Chapel'), w: 20, d: 7, cat: 'civic', use: 'church', door: 270 }
  const mine = turn(ringL, 20, 0, 0), other = turn([-10, -3.5, 10, -3.5, 10, 3.5, -10, 3.5], 20, 200, 0), rings = [mine, other]
  const b = osmBuildings(rings, readPack([single, church]), [], new Set(rings), undefined, readSets([{ set: 'own', outline: ringL, parts: [part('OwnChapel', 0, 0, 0, 20)] }]))
  const at = (x: number) => b.placed.filter((p) => Math.abs(p.x - x) < 20).map((p) => p.prefab.match(/Prefabs\/([A-Za-z]+)/)![1])
  assert.deepEqual(at(0), ['OwnChapel']); assert.deepEqual(at(200), ['Chapel'])
})
