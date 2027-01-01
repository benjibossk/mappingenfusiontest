import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deckEnds, gapAt, gapsToDecks, parcelsOnCoast, planEnsembles, reachDecks, readPlan } from '../src/modules/parcelPlan'
import { ensembleToComposition, makeEnsemble } from '../src/modules/parcelDig'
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

test('a plan can carry its own ensembles', () => {
  const e = { name: 'Farm', items: [], bounds: [0, 0, 10, 10] }
  assert.deepEqual(planEnsembles({ ensembles: [e, { name: 'no bounds', items: [] }, null] }), [e])
  assert.deepEqual(planEnsembles([]), [])
  assert.deepEqual(planEnsembles(null), [])
})

test('a bridge goes to the middle of the nearest gap, its +X along the road', () => {
  const near = { id: 'a', from: [100, 100] as [number, number], to: [100, 80] as [number, number] }
  const far = { id: 'b', from: [300, 100] as [number, number], to: [320, 100] as [number, number] }
  const g = gapAt([far, near], 104, 92)!
  assert.equal(g.gap.id, 'a')
  assert.deepEqual([g.x, g.z, g.length], [100, 90, 20])
  const a = (g.yaw * Math.PI) / 180 // local +X in the world: (cos, -sin)
  assert.ok(Math.abs(Math.cos(a)) < 1e-9 && Math.abs(-Math.sin(a) + 1) < 1e-9)
  assert.equal(gapAt([far], 104, 92), null)
})

test('an ensemble piece can ask for level ground, whatever its model', () => {
  const item = { p: 'Prefabs/Other/Casemate.et', x: 5, z: 5, yaw: 0, w: 4, d: 6 }
  const feet = (pad?: boolean) => ensembleToComposition({ name: 'Battery', items: [{ ...item, pad }], bounds: [0, 0, 10, 10] })!.items[0].foot
  assert.deepEqual(feet(true), [4, 6, 0, 0])
  assert.equal(feet(), undefined)
})

test('with the surveyed bunkers on the map, no strongpoint is made up', () => {
  assert.equal(parcelsOnCoast([zone]).surveyed, false)
  assert.equal(parcelsOnCoast([zone, { ...zone, sub: 'parcel:ww2-casemate-3381' }]).surveyed, true)
  const o = { min: 0, max: 1000, strongpointEvery: 400 }, count = (every: number) => makeWw2Coast(ground, { ...o, strongpointEvery: every }).filter((e) => e.prefab.includes('Bunker')).length
  assert.ok(count(400) > 0)
  assert.equal(count(0), 0)
  assert.ok(makeWw2Coast(ground, { ...o, strongpointEvery: 0 }).length > 0) // the belt itself stays
})

test('a parcel with a level keeps that height whatever the ground, the others follow it', () => {
  const c = ensembleToComposition({ name: 'Lock', items: [{ p: 'Prefabs/A.et', x: 5, z: 5, yaw: 0 }, { p: 'Prefabs/B.et', x: 6, z: 5, y: -1.5, yaw: 0 }], bounds: [0, 0, 10, 10] })!
  const o = { id: 'S', parcel: c, x: 50, z: 50, yaw: 0 }
  const fixed = makeEnsemble(() => -2, { ...o, level: 3.2 }).entities
  assert.deepEqual(fixed.map((e) => [e.ycm, e.grel]), [[320, undefined], [170, undefined]])
  assert.deepEqual(makeEnsemble(() => -2, o).entities.map((e) => [e.ycm, e.grel]), [[undefined, undefined], [-350, -150]])
  assert.equal(readPlan([{ parcel: 'Lock', x: 1, z: 1, level: 'high' }]).length, 0)
})

test('roads cut short of a bridge parcel are drawn on to its deck', () => {
  const decks = [deckEnds({ w: 20 }, 100, 50, 0)], road = (points: number[]) => ({ closed: false, points })
  assert.deepEqual(decks[0], [[90, 50], [110, 50]])
  const [west, east, far, side] = reachDecks([road([0, 50, 89, 50]), road([111, 50, 200, 50]), road([0, 50, 65, 50]), road([0, 60, 89, 60])], decks)
  assert.deepEqual(west.points, [0, 50, 90.3, 50])
  assert.deepEqual(east.points, [109.7, 50, 200, 50])
  assert.deepEqual([far.points[2], side.points[2]], [65, 89])
  // a dropped leftover of 10 m: a new segment, the end of the road keeps its place
  assert.deepEqual(reachDecks([road([0, 50, 80, 50]), road([121, 51, 200, 60])], decks).map((r) => r.points), [[0, 50, 80, 50, 90.3, 50], [109.7, 50, 121, 51, 200, 60]])
})

test('a gap wider than the bridge parcel ends where the deck ends', () => {
  const gap = (x: number) => ({ id: 'R', from: [x - 14, 50] as [number, number], to: [x + 14, 50] as [number, number] })
  const [mine, other] = gapsToDecks([gap(100), gap(300)], [deckEnds({ w: 20 }, 100, 50, 0)])
  assert.deepEqual([mine.from, mine.to], [[90, 50], [110, 50]])
  assert.deepEqual(other, gap(300))
  assert.equal(gapsToDecks([gap(100)], [deckEnds({ w: 20 }, 100, 50, 0)], [5.1])[0].level, 5.1)
})
