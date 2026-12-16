import { test } from 'node:test'
import assert from 'node:assert/strict'
import { worldChecks, dropOnRing, countByKind } from './worldCheck'
import { applyFixes } from './preSend'

const sq = (x: number, z: number, s: number) => [x - s, z - s, x + s, z - s, x + s, z + s, x - s, z + s]
const road = { id: 'r', half: 3, line: [-100, 0, 100, 0] }
const house = (id: string, x: number, z: number, s = 4) => ({ id, x, z, prefab: 'H', corners: sq(x, z, s) })

test('house slightly in the corridor is pushed, deep one dropped', () => {
  const iss = worldChecks({ houses: [house('a', 0, 7.5), house('b', 50, 1)], roads: [road], zones: [] })
  const a = iss.find((i) => i.kind === 'houseOnRoad' && i.fix?.op === 'move')
  const b = iss.find((i) => i.kind === 'houseOnRoad' && i.fix?.op === 'drop')
  assert.ok(a && b)
})

test('zone box on road is shrunk or dropped; applyFixes handles it', () => {
  const zones = [{ id: 'z', entities: [], boxes: [{ corners: sq(0, 2, 5), role: 'yard' }] }]
  const iss = worldChecks({ houses: [], roads: [road], zones })
  const it = iss.find((i) => i.kind === 'zoneOnRoad')
  assert.ok(it && (it.fix?.op === 'shrink' || it.fix?.op === 'dropBox'))
  applyFixes([it!.fix!], [], zones)
  assert.ok(zones[0].boxes.length === 0 || zones[0].boxes[0].corners[1] > -3)
})

test('objects on water dropped, road on lake flagged', () => {
  const isLake = (x: number) => x > 0
  const iss = worldChecks({ houses: [house('w', 50, 30)], roads: [road], zones: [], isWater: isLake, isLake })
  const k = countByKind(iss)
  assert.ok(k.onWater >= 1 && k.roadOnWater >= 1)
})

test('short loose power line dropped', () => {
  const power: unknown[] = [{ id: 'p', path: [500, 500, 520, 500] }]
  const iss = worldChecks({ houses: [], roads: [], zones: [], power: power as never, stations: [] })
  const it = iss.find((i) => i.kind === 'powerLoose')
  assert.ok(it?.fix)
  applyFixes([it!.fix!], [], [], power)
  assert.equal(power.length, 0)
})

test('dropOnRing removes houses on the roundabout', () => {
  const ring = { id: 'rb', type: 'asphalt', pts: [10, 0, 0, 10, -10, 0, 0, -10] } as never
  const out = dropOnRing([house('in', 9, 0, 2), house('out', 40, 0, 2)], 0, 0, ring)
  assert.deepEqual(out.map((h) => h.id), ['out'])
})
