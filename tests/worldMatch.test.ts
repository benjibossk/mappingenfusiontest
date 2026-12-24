import test from 'node:test'
import assert from 'node:assert/strict'
// @ts-expect-error plain JS module of the bridge
import { worldMismatch, worldStem } from '../bridge/world-match.mjs'

test('world names are compared without addon, folder, case and extension', () => {
  assert.equal(worldStem('$Mapgenerator:Worlds/WW2_A.ent'), 'ww2_a')
  assert.equal(worldStem('C:\\addons\\Mapgenerator\\Worlds\\WW2_A.ent'), 'ww2_a')
  assert.equal(worldMismatch('$Mapgenerator:Worlds/WW2_A.ent', 'Worlds/WW2_A'), '')
})
test('another open world refuses the mask export, no open world does not', () => {
  assert.match(worldMismatch('$Mapgenerator:Worlds/WW2_A.ent', 'Worlds/MG_Test'), /MG_Test.*WW2_A/)
  assert.equal(worldMismatch('', 'Worlds/MG_Test'), '')
  assert.equal(worldMismatch(undefined, 'Worlds/MG_Test'), '')
})
