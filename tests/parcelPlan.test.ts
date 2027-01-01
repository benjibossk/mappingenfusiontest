import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parcelsOnCoast, readPlan } from '../src/modules/parcelPlan'
import { makeWw2Coast } from '../src/modules/ww2Coast'
import { boxCorners } from '../src/modules/gen-common'
import type { ZoneItem } from '../src/modules/zones'

const ground = (_x: number, z: number) => (z > 600 ? (600 - z) * 0.02 : Math.min(6, (600 - z) * 0.05))
const box = { x: 400, z: 530, hw: 60, hd: 50, yaw: 0 }
const zone = { id: 'P', kind: 'site', sub: 'parcel:ww2-defended-beach-exit-2', x: 400, z: 530, yaw: 0, seed: 1, boxes: [{ corners: boxCorners(box), role: 'area' }], shapes: [], entities: [], flat: [], plat: [], roads: [], warnings: [] } as unknown as ZoneItem

test('a plan keeps the usable entries only', () => {
  const a = { parcel: 'A', x: 1, z: 2 }, b = { parcel: 'B', x: 1, z: 2, yaw: 8 }
  assert.deepEqual(readPlan({ parcels: [a, b, { parcel: 'C', x: 1 }, { x: 1, z: 2 }, null, { parcel: 'D', x: 1, z: 2, yaw: 'n' }] }), [a, b])
  assert.deepEqual(readPlan([a]), [a])
  assert.deepEqual(readPlan('no'), [])
  assert.deepEqual(readPlan(null), [])
})

test('the coast belt leaves the ground of a placed parcel free, and builds no strongpoint beside it', () => {
  const o = { min: 0, max: 1000, strongpointEvery: 400 }, own = parcelsOnCoast([zone])
  const before = makeWw2Coast(ground, o), after = own.trim(makeWw2Coast(ground, { ...o, held: own.held }))
  const inside = (e: { x: number; z: number }) => Math.abs(e.x - 400) < 62 && Math.abs(e.z - 530) < 52
  assert.ok(before.some(inside))
  assert.ok(!after.some(inside))
  const bunkers = (l: typeof before) => l.filter((e) => e.prefab.includes('Bunker_01')).map((e) => e.x)
  assert.ok(bunkers(before).some((x) => Math.abs(x - 400) < 190))
  assert.ok(bunkers(after).every((x) => Math.abs(x - 400) > 120))
  assert.ok(after.some((e) => e.prefab.includes('ConcreteRetainingWall') && e.x < 330) && after.some((e) => e.prefab.includes('ConcreteRetainingWall') && e.x > 470))
})

test('no parcel: the belt is untouched', () => {
  const o = { min: 0, max: 1000, strongpointEvery: 400 }, own = parcelsOnCoast([]), e = makeWw2Coast(ground, o)
  assert.deepEqual(own.trim(makeWw2Coast(ground, { ...o, held: own.held })), e)
})
