import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ensembleToComposition, makeEnsemble, type EnsembleJson } from '../src/modules/parcelDig'
import { dropOnRoads, DROP_MAX, fitToRoads, followsRoad, suggestRoadSpots } from '../src/modules/parcelRoads'
import { toWorld } from '../src/modules/gen-common'
import { finalizeRoadShape, isRoadGenerator } from '../src/modules/roadSanitize'
import type { Road } from '../src/modules/roads'

const raw = JSON.parse(readFileSync(new URL('../public/parcels/ww2-normandy-ensembles.json', import.meta.url), 'utf8')) as EnsembleJson[]
const all = raw.map((p) => ensembleToComposition(p)!)
const by = (n: string) => all.find((c) => c.name === n)!
const road = (id: string, pts: number[], width = 6): Road => ({ id, type: 'gravel', pts, width })
const straight = [road('A', [0, 500, 1000, 500])]
const bend: number[] = []
for (let a = 0; a <= 60; a += 4) bend.push(500 + 250 * Math.sin((a - 30) * Math.PI / 180), 500 + 250 * Math.cos((a - 30) * Math.PI / 180) - 250)
const dist = (r: Road, x: number, z: number) => { let b = Infinity; for (let i = 2; i < r.pts.length; i += 2) { const ax = r.pts[i - 2], az = r.pts[i - 1], vx = r.pts[i] - ax, vz = r.pts[i + 1] - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); b = Math.min(b, Math.hypot(x - ax - t * vx, z - az - t * vz)) } return b }
const good = (f: ReturnType<typeof fitToRoads>) => { assert.ok(f?.ok, JSON.stringify(f && !f.ok && f.why)); return f }

test('on a straight road nothing is left out and no public road is brought', () => {
  for (const n of ['WW2 Village - street row 1', 'WW2 Road - hedged lane', 'WW2 Farm - long house', 'WW2 Road - German roadblock', 'WW2 Village - street row 4']) {
    const f = good(fitToRoads(by(n), straight, 500, 510))
    assert.equal(f.dropped, 0, n)
    assert.ok((f.parcel.roads ?? []).every((r) => r.width <= 3), n)
  }
})

test('objects keep their distance to the road edge in a bend', () => {
  const c = by('WW2 Road - hedged lane'), r = road('B', bend, 8), f = good(fitToRoads(c, [r], 500, 500))
  const trees = c.items.filter((i) => /\/[tb]_/.test(i.prefab)), before = trees.map((i) => Math.abs(i.z) - 2).sort((a, b) => a - b)
  const after = f.parcel.items.filter((i) => /\/[tb]_/.test(i.prefab)).map((i) => dist(r, ...toWorld(f.x, f.z, f.yaw, i.x, i.z)) - 4).sort((a, b) => a - b)
  assert.ok(Math.abs(before[before.length >> 1] - after[after.length >> 1]) < 0.5)
  assert.ok(after[0] > -0.4, `closest ${after[0]}`)
})

test('a farm goes to the side of the road that is pointed at', () => {
  const c = by('WW2 Farm - long house')
  assert.ok(good(fitToRoads(c, straight, 500, 520)).z > 505)
  assert.ok(good(fitToRoads(c, straight, 500, 480)).z < 495)
})

test('a crossroads needs real side streets, and follows their angle', () => {
  const c = by('WW2 Village - crossroads 1')
  assert.deepEqual(fitToRoads(c, straight, 500, 500), { ok: false, why: 'junction' })
  const slanted = [...straight, road('S', [540, 300, 460, 700], 4)]
  assert.ok(good(fitToRoads(c, slanted, 480, 505)).dropped < c.items.length * DROP_MAX)
})

test('another road through the plot is respected', () => {
  const c = by('WW2 Village - street row 1'), side = road('S', [520, 500, 520, 700], 5), f = fitToRoads(c, [...straight, side], 500, 500)
  if (f?.ok) { assert.ok(f.dropped > 0); for (const i of f.parcel.items) assert.ok(dist(side, ...toWorld(f.x, f.z, f.yaw, i.x, i.z)) > 2.1 || Math.abs(toWorld(f.x, f.z, f.yaw, i.x, i.z)[1] - 500) < 4, i.prefab) }
  else assert.equal(f?.why, 'crowded')
})

test('no road, too short a road, a hairpin: refused', () => {
  const c = by('WW2 Village - street row 1')
  assert.deepEqual(fitToRoads(c, [], 500, 500), { ok: false, why: 'noRoad' })
  assert.deepEqual(fitToRoads(c, [road('A', [450, 500, 550, 500])], 500, 500), { ok: false, why: 'short' })
  assert.deepEqual(fitToRoads(c, [road('A', [300, 500, 480, 500, 500, 520, 480, 540, 300, 540])], 490, 520), { ok: false, why: 'bend' })
})

test('a parcel without a road only gives way', () => {
  const c = all.find((q) => !followsRoad(q) && q.items.length > 60 && q.size.d > 40)!
  const f = dropOnRoads(c, straight, 500, 500, 0)
  assert.ok(!f.ok || f.dropped > 0)
  assert.equal(good(dropOnRoads(c, straight, 500, 900, 0)).dropped, 0)
})

test('every ensemble with a road fits somewhere simple, and the zone is built from it', () => {
  const cross = [road('A', [0, 500, 1000, 500]), road('N', [500, 500, 500, 1000], 4), road('S', [500, 0, 500, 500], 4)]
  const tee = cross.slice(0, 2), stag = [cross[0], road('N', [488, 500, 488, 900], 4), road('S', [512, 100, 512, 500], 4)]
  const no: string[] = []
  for (const c of all.filter(followsRoad)) {
    const f = [straight, tee, cross, stag].map((r) => fitToRoads(c, r, 500, 508)).find((q) => q?.ok)
    if (!f?.ok) { no.push(c.name); continue }
    const z = makeEnsemble(() => 10, { id: 'SITE_1', parcel: f.parcel, x: f.x, z: f.z, yaw: f.yaw })
    assert.ok(z.entities.every((e) => Number.isFinite(e.x) && Number.isFinite(e.yaw)), c.name)
  }
  assert.deepEqual(no, [])
  assert.ok(suggestRoadSpots(by('WW2 Farm - long house'), cross, { blocked: [] }).length >= 3)
})

test('nothing stands on the road a parcel brings, once the site has rounded it', () => {
  // on purpose: road blocks, beach obstacles, bridge pillars, the gate of a farm drive
  const meant = /CzechHedgehog|BarbedTape|VehicleObstacle|ConcreteBridge|BrickGate/
  const bad: string[] = []
  for (const c of all) {
    const z = makeEnsemble(() => 1, { id: 'x', parcel: c, x: 0, z: 0, yaw: 0 })
    const roads = z.shapes.filter((s) => isRoadGenerator(s.generator)).map((s): Road => ({ id: s.id, type: 'dirt', pts: finalizeRoadShape(s).points, width: Number(s.paramValues![1]) }))
    for (const o of z.entities) if (!meant.test(o.prefab) && roads.some((r) => dist(r, o.x, o.z) < r.width! / 2)) bad.push(`${c.name}: ${o.prefab.split('/').pop()} at ${o.x}, ${o.z}`)
  }
  assert.deepEqual(bad, [])
})
