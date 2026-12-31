import test from 'node:test'
import assert from 'node:assert/strict'
import { osmBuildings } from '../src/modules/realBuildings'
import { ADAPT_DEFAULTS, thinBuildings } from '../src/modules/adapt'
import { polyOverlap } from '../src/modules/validate'

const box = (x: number, z: number, w: number, d: number) => [x, z, x + w, z, x + w, z + d, x, z + d]

test('a terrace of narrow houses becomes a closed front', () => {
  const row = Array.from({ length: 8 }, (_, i) => box(100 + i * 8, 100, 8, 11))
  const r = osmBuildings(row)
  assert.equal(r.placed.length + r.merged + r.skipped, 8)
  assert.equal(r.skipped, 0)
  // widest hole along the 64 m front
  let hole = 0, run = 0
  for (let x = 100.5; x < 164; x++) {
    const hit = r.placed.some((p) => { const xs = p.corners.filter((_, i) => i % 2 === 0); return x >= Math.min(...xs) && x <= Math.max(...xs) })
    run = hit ? 0 : run + 1; hole = Math.max(hole, run)
  }
  assert.ok(hole <= 4, `hole of ${hole} m`)
})

test('neighbours share a wall at most, they never stand in each other', () => {
  const row = Array.from({ length: 8 }, (_, i) => box(100 + i * 8, 100, 8, 11))
  const { placed } = osmBuildings(row)
  const pull = (q: number[]) => { const cx = (q[0] + q[4]) / 2, cz = (q[1] + q[5]) / 2; return q.map((v, i) => { const c = i % 2 ? cz : cx; return c + (v - c) * 0.85 }) }
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) assert.ok(!polyOverlap(pull(placed[i].corners), pull(placed[j].corners)))
})

test('a 60 m range is built from several units', () => {
  const r = osmBuildings([box(100, 100, 60, 9)])
  assert.ok(r.placed.length >= 2)
  assert.equal(r.skipped, 0)
})

test('perCellHouses lifts the limit for houses only', () => {
  const houses = Array.from({ length: 6 }, (_, i) => box(401 + (i % 3) * 12, 401 + Math.floor(i / 3) * 12, 8, 9))
  const huts = Array.from({ length: 6 }, (_, i) => box(801 + i * 6, 801, 4, 4))
  const n = (o: object) => thinBuildings([...houses, ...huts], { ...ADAPT_DEFAULTS, ...o }).length
  assert.equal(n({}), 6)
  assert.equal(n({ perCellHouses: 10 }), 9)
})

test('church models stand on churches only, and a church is never thinned out', () => {
  const church = box(200, 200, 17, 36), barn = box(300, 200, 20, 34)
  const { placed } = osmBuildings([church, barn], undefined, [], new Set([church]))
  const at = (x: number) => placed.filter((p) => Math.abs(p.corners[0] - x) < 60)
  assert.equal(placed.filter((p) => /Church|Chapel/.test(p.prefab)).length, 1)
  assert.match(at(205)[0].prefab, /Church/)
  const crowd = Array.from({ length: 9 }, (_, i) => box(402 + i * 2, 402, 25, 25))
  assert.ok(thinBuildings([...crowd, church], ADAPT_DEFAULTS, new Set([church])).includes(church))
})
