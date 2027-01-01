import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeWw2Coast, northShore } from '../src/modules/ww2Coast'

// sea to the north of z=600, beach rising to a 6 m dune belt then flat land
const ground = (_x: number, z: number) => (z > 600 ? (600 - z) * 0.02 : Math.min(6, (600 - z) * 0.05))

test('north shore found', () => { assert.ok(Math.abs(northShore(ground, 100, 0, 1000)! - 600) <= 2) })
test('ww2 coast belt', () => {
  const e = makeWw2Coast(ground, { min: 0, max: 1000, strongpointEvery: 400 })
  const by = (k: string) => e.filter((x) => x.prefab.includes(k))
  // rows on the foreshore, plus a few dragged up on the dry sand (at most 24 m from the high-water line)
  const hogs = by('CzechHedgehog'), wet = hogs.filter((h) => h.z > 600)
  assert.ok(wet.length > hogs.length * 0.7, `hedgehogs on the foreshore: ${wet.length} of ${hogs.length}`)
  assert.ok(hogs.every((h) => h.z > 574), 'no hedgehog inland of the beach')
  assert.ok(by('Trench').length > 10 && by('Trench').every((t) => t.z < 600), 'trenches inland')
  assert.ok(by('Bunker').length >= 1)
  assert.equal(new Set(e.map((x) => x.id)).size, e.length)
})
test('seawall stands at the foot of the dune, not on the flats', () => {
  // La Madeleine: 130 m of sand under +1.2 m, then the dune
  const flats = (_x: number, z: number) => (z > 600 ? (600 - z) * 0.02 : z > 470 ? (600 - z) * 0.009 : 1.17 + (470 - z) * 0.1)
  const road = (x: number, _z: number, r: number) => Math.abs(x - 500) < 4 + r
  const e = makeWw2Coast(flats, { min: 0, max: 1000, strongpointEvery: 400, blocked: road })
  assert.ok(e.every((x) => !/USSR/.test(x.prefab)), 'no post-war panel fence')
  const w = e.filter((x) => x.prefab.includes('RetainingWall'))
  assert.ok(w.length > 100 && w.every((p) => Math.abs(flats(p.x, p.z) - 2.4) < 0.3 && p.yaw === 0), 'on the +2.4 m line, facing the sea')
  const line = w[0].z
  const post = e.filter((x) => /Bunker|Trench|DirtCover|Sandbag_MG/.test(x.prefab))
  assert.ok(post.length > 40 && post.every((p) => p.z < line - 3), 'pillbox, nests and trenches all behind the wall')
  assert.ok(e.every((x) => !/BarbedTape_Coil|Bunker_SPS/.test(x.prefab)), 'no wire spool, no post-war turret post')
  const gaps = w.slice(1).map((p, i) => p.x - w[i].x)
  assert.ok(gaps.every((g) => g >= 7.99), 'no overlap'); assert.equal(gaps.filter((g) => g > 8.01).length, 1)
  // a hinterland that never rises: no wall in the fields
  assert.equal(makeWw2Coast((_x, z) => Math.min(1, (600 - z) * 0.02), { min: 0, max: 1000 }).filter((x) => x.prefab.includes('RetainingWall')).length, 0)
})
test('the concertina behind the seawall lies along the shore, end to end', () => {
  const e = makeWw2Coast(ground, { min: 0, max: 1000, strongpointEvery: 0 })
  const wall = e.filter((x) => x.prefab.includes('RetainingWall'))[0].z
  // the model is 3.45 m long on its local Z: a quarter turn lays it along a west-east shore
  const belt = e.filter((x) => x.prefab.includes('Triple_noStake') && Math.abs(x.z - (wall - 3)) < 0.5 && x.yaw % 180 === 90).sort((a, b) => a.x - b.x)
  assert.ok(belt.length > 300, `pieces in the belt: ${belt.length}`)
  assert.ok(belt.slice(1).every((p, i) => p.x - belt[i].x < 3.45), 'no hole between two pieces')
})

test('no wire piece lies across the shore, the single ones on the upper beach included', () => {
  const e = makeWw2Coast(ground, { min: 0, max: 1000, strongpointEvery: 0 }).filter((x) => x.prefab.includes('Triple_noStake'))
  const across = e.filter((x) => Math.abs((x.yaw % 180) - 90) > 12)
  assert.ok(e.some((x) => x.yaw % 180 !== 90), 'the single pieces are there')
  assert.equal(across.length, 0, JSON.stringify(across.slice(0, 3)))
})
