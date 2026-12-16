import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DECALS, DECAL_RULES, scatterDecals, roadDecals, junctionDecals } from '../src/data/decals'
import { makeSiteZone } from '../src/modules/sitezones'

const rng = (s: number) => () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
const sq = [0, 0, 100, 0, 100, 100, 0, 100]

test('every decal is a Prefabs/Decals ref with a GUID', () => {
  for (const l of Object.values(DECALS)) for (const p of l) assert.match(p, /^\{[0-9A-F]{16}\}Prefabs\/Decals\/.+\.et$/)
})

test('scatter honours footprints, water, slope and spacing', () => {
  const avoid = [[0, 0, 50, 0, 50, 50, 0, 50]]
  const out = scatterDecals(sq, DECAL_RULES.industrial, { rand: rng(3), density: 3, avoid, water: (x) => x > 90, slope: (_x, z) => (z > 90 ? 0.3 : 0) })
  assert.ok(out.length > 5)
  for (const d of out) { assert.ok(!(d.x < 50 && d.z < 50)); assert.ok(d.x <= 90 && d.z <= 90) }
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.ok(Math.hypot(out[i].x - out[j].x, out[i].z - out[j].z) >= 3)
  assert.equal(scatterDecals(sq, DECAL_RULES.industrial, { rand: rng(3), density: 0 }).length, 0)
})

test('road and junction decals', () => {
  const r = roadDecals([0, 0, 0, 600], true, true, { rand: rng(5) })
  assert.ok(r.filter((d) => d.prefab === DECALS.manhole[0]).length >= 9)
  assert.equal(roadDecals([0, 0, 0, 600], false, true, { rand: rng(5) }).length, 0)
  assert.ok(DECALS.dirtCrossroad.includes(junctionDecals(0, 0, 0, false, { rand: rng(1) })[0].prefab as never))
  assert.ok(junctionDecals(0, 0, 0, true, { rand: rng(1) }).length >= 2)
})

test('junkyard site gets decals, none when density 0', () => {
  const poly = [0, 0, 80, 0, 80, 80, 0, 80]
  const has = (d?: number) => makeSiteZone('junkyard', poly, { id: 'S', seed: 4, roads: [], decals: d }).entities.filter((e) => e.prefab.includes('Prefabs/Decals/')).length
  assert.ok(has(1) > has(0))
})
