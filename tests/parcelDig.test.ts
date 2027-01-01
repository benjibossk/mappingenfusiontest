import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clearUnderParcel, digAt, digPatches, ensembleToComposition, makeEnsemble, wetShare, WET_MAX, type EnsembleJson } from '../src/modules/parcelDig'
import { rebaseRocks } from '../src/modules/cliffRocks'
import { applyPads } from '../src/modules/pads'
import { buildingFootprints } from '../src/modules/worldgen'

const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/parcels/${f}.json`, import.meta.url), 'utf8')) as EnsembleJson[]
const raw = [...load('ww2-normandy'), ...load('ww2-normandy-ensembles')]
const all = raw.map(ensembleToComposition)
const byName = (n: RegExp) => all.find((c) => n.test(c!.name))!
const g = { minX: 0, minZ: 0, step: 8, cols: 129, rows: 129 } as never
const slope = (x: number, z: number) => 10 + x * 0.02 + z * 0.01
const hAt = (p: ReturnType<typeof digPatches>, x: number, z: number) => {
  const q = p.find((q) => x >= q.minX && z >= q.minZ && x <= q.minX + (q.cols - 1) * q.step && z <= q.minZ + (q.rows - 1) * q.step)
  return q ? q.heights[Math.round(z - q.minZ) * q.cols + Math.round(x - q.minX)] : null
}

test('every shipped parcel converts, unique ids, inside its centred footprint', () => {
  assert.ok(all.every(Boolean))
  assert.equal(new Set(all.map((c) => c!.id)).size, raw.length)
  for (const c of all) assert.ok(c!.items.every((i) => Math.abs(i.x) < c!.size.w && Math.abs(i.z) < c!.size.d), c!.name)
})

test('roads, cuts and craters all reach the zone', () => {
  let r = 0, k = 0, h = 0
  for (const c of all) { const zn = makeEnsemble(slope, { id: 'SITE_1', parcel: c!, x: 500, z: 500, yaw: 30 }); r += zn.roads.length; k += zn.dig?.cuts.length ?? 0; h += zn.dig?.craters.length ?? 0; assert.equal(zn.flat.length + zn.plat.length, 0) }
  const n = (f: 'roads' | 'cuts' | 'craters') => raw.reduce((s, p) => s + (p[f]?.length ?? 0), 0)
  assert.deepEqual([r, k, h], [n('roads'), n('cuts'), n('craters')])
})

test('patches: dug at the centre, untouched on their border, never overlapping', () => {
  for (const c of all.filter((c) => c!.cuts || c!.craters)) {
    const zn = makeEnsemble(slope, { id: 'SITE_1', parcel: c!, x: 500, z: 500, yaw: 37 }), p = digPatches(slope, g, [zn.dig!])
    assert.ok(p.length, c!.name)
    for (const q of p) for (let i = 0; i < q.cols; i++) for (const r of [0, q.rows - 1]) {
      const x = q.minX + i, z = q.minZ + r
      assert.ok(Math.abs(q.heights[r * q.cols + i] - slope(x, z)) < 0.011, `${c!.name}: step at the patch border`)
    }
    for (const a of p) for (const b of p) if (a !== b) assert.ok(a.minX > b.minX + b.cols - 1 || b.minX > a.minX + a.cols - 1 || a.minZ > b.minZ + b.rows - 1 || b.minZ > a.minZ + a.rows - 1)
    for (const q of zn.dig!.craters) { const x = Math.round(q.x), z = Math.round(q.z); assert.ok(hAt(p, x, z)! < slope(x, z) - q.r * 0.2, c!.name) }
  }
})

test('a ditch keeps its depth on its line and stops at its width', () => {
  const d = { cuts: [{ kind: 'ditch' as const, width: 6, depth: 2.5, pts: [0, 0, 40, 0] }], craters: [] }
  assert.equal(digAt(d, 20, 0), -2.5); assert.equal(digAt(d, 20, 3), 0); assert.ok(digAt(d, 20, 2) < 0)
})

test('water surfaces lie inside their cut: above the bed, below the banks', () => {
  for (const c of all.filter((c) => c!.cuts?.some((q) => q.kind !== 'ditch'))) {
    const zn = makeEnsemble(slope, { id: 'SITE_1', parcel: c!, x: 500, z: 500, yaw: 12 }), w = zn.shapes.filter((s) => s.id.includes('_WATER_'))
    assert.equal(w.length, c!.cuts!.filter((q) => q.kind !== 'ditch').length)
    for (const s of w) for (let i = 0; i < s.lift!.length; i++) {
      const x = s.points[i * 2], z = s.points[i * 2 + 1]
      assert.ok(s.lift![i] >= 0 && s.lift![i] + digAt(zn.dig!, x, z) <= 0.01, `${c!.name} ${s.id} ${s.lift![i]} ${digAt(zn.dig!, x, z)}`)
    }
  }
})

test('sunk and stacked objects keep their offset when sent, whatever the slope', () => {
  const zn = makeEnsemble(slope, { id: 'SITE_1', parcel: byName(/church square/), x: 500, z: 500, yaw: 90 })
  const trench = makeEnsemble(slope, { id: 'SITE_2', parcel: all.find((c) => c!.items.some((i) => i.y < -1))!, x: 500, z: 500, yaw: 90 })
  for (const e of [...zn.entities, ...trench.entities].filter((e) => e.grel)) {
    const out = rebaseRocks([e], slope)[0]
    assert.ok(Math.abs(out.ycm! / 100 - slope(e.x, e.z) - e.grel! / 100) < 0.02, e.prefab)
  }
})

test('nothing dry in the water', () => {
  const sea = (x: number) => (x > 500 ? 3 : -5), marsh = (x: number) => (x > 520 ? 0.4 : -1)
  const farm = byName(/Farm courtyard 1/), meadow = byName(/Marsh meadow.*1/), cause = byName(/marsh causeway$/), obst = byName(/Utah beach obstacles 1/)
  assert.ok(wetShare(farm, 500, 500, 0, sea) > WET_MAX)
  assert.equal(wetShare(farm, 300, 500, 0, sea), 0)
  assert.ok(wetShare(meadow, 600, 500, 0, sea) > WET_MAX, 'the fault of the first trial: meadow in open water')
  assert.ok(wetShare(meadow, 900, 500, 0, marsh) > WET_MAX)
  assert.equal(wetShare(meadow, 500, 500, 0, marsh), 0)
  assert.equal(wetShare(cause, 900, 500, 0, marsh), 0)
  assert.ok(wetShare(obst, 900, 500, 0, sea) > WET_MAX, 'deep water')
})

test('hedges, fields and houses under an ensemble go, roads and the rest stay', () => {
  const zn = makeEnsemble(slope, { id: 'S1', parcel: byName(/Farm courtyard 1/), x: 500, z: 500, yaw: 0 })
  const hedge = [[300, 500], [700, 500]], far = [[300, 700], [700, 700]]
  const road = { id: 'R', type: 'dirt', pts: [300, 505, 700, 505] } as never
  const w = { roads: [road], settled: [{ x: 505, z: 500, corners: [500, 495, 510, 495, 510, 505, 500, 505], site: 'a' }, { x: 300, z: 300, corners: [295, 295, 305, 295, 305, 305, 295, 305], site: 'a' }] as never[],
    campaign: { fields: [[[450, 450], [550, 450], [550, 550], [450, 550], [450, 450]]], hedges: [hedge, far],
      shapes: [{ id: 'H', kind: 'spline', closed: false, points: hedge.flat(), generator: 'x' }] as never[] } }
  clearUnderParcel(w, zn)
  assert.equal(w.settled.length, 1)
  assert.equal(w.roads.length, 1)
  assert.equal(w.campaign.hedges.length, 3)
  for (const s of w.campaign.shapes as unknown as { points: number[] }[]) for (let i = 0; i < s.points.length; i += 2) assert.ok(Math.abs(s.points[i] - 500) > 30, 'hedge stops at the parcel edge')
  assert.ok(w.campaign.shapes.length === 2)
})

test('a house of an ensemble gets a pad: level ground under it on a 10 % slope, natural ground away from it', () => {
  const c = ensembleToComposition({ name: 'WW2 pad', cat: 'village', bounds: [-20, -20, 20, 20], items: [
    { p: '{0}Prefabs/Structures/Houses/Village/House_X.et', x: 2, z: 1, yaw: 90, w: 18, d: 10, c: [1, 0] },
    { p: '{0}Prefabs/Structures/Walls/Stone/StoneWall_02/StoneWall_02_4m_v1.et', x: -15, z: -15, yaw: 0, w: 4, d: 0.5 }] })!
  const zn = makeEnsemble(() => 50, { id: 'S', parcel: c, x: 100, z: 100, yaw: 0 })
  assert.equal(zn.feet?.length, 1, 'the wall gets none')
  const xs = zn.feet![0].filter((_, i) => i % 2 === 0), zs = zn.feet![0].filter((_, i) => i % 2)
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map(Math.round), [97, 107, 91, 109], 'turned with the house, centred on its footprint')
  const g = { minX: 0, minZ: 0, step: 2, cols: 101, rows: 101 }, h: number[] = []
  for (let r = 0; r < 101; r++) for (let q = 0; q < 101; q++) h.push(50 + q * 2 * 0.1)
  applyPads(h, g, buildingFootprints([], [zn]))
  const at = (x: number, z: number) => h[(z / 2) * 101 + x / 2]
  assert.ok(Math.abs(at(98, 100) - at(106, 100)) < 0.01, 'level under the house')
  assert.ok(Math.abs(at(20, 20) - 52) < 0.01, 'natural ground kept')
})

test('a fork made of three road ends is drawn without a hole', async () => {
  const { joinForks } = await import('../src/modules/parcelDig.ts')
  const r = (id: string, pts: number[], width: number) => ({ id, type: 'dirt', pts, width }) as any
  const fork = [r('a', [-55, 0, 0, 0], 5), r('b', [0, 0, 50, 26], 4), r('c', [0, 0, 50, -26], 4)], out = joinForks(fork)
  assert.equal(out[0].pts.length, 6); assert.ok(Math.abs(Math.hypot(out[0].pts[4], out[0].pts[5]) - 6) < 0.02)
  assert.deepEqual([fork[0].pts.length, out[1].pts, out[2].pts], [4, fork[1].pts, fork[2].pts])
  const tee = [r('a', [-55, 0, 0, 0, 55, 0], 5), r('b', [0, 0, 0, 50], 4)]
  assert.deepEqual(joinForks(tee).map((q) => q.pts), tee.map((q) => q.pts))
})
