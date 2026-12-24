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
