import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gridSize } from '../src/modules/island.ts'
import { paintMasks } from '../src/shared/maskPaint.mjs'

test('the masks cover the whole relief grid, whatever the size field says', () => {
  assert.equal(gridSize({ cols: 2049, step: 2.125 }), 4352)
  assert.equal(gridSize({ cols: 2049, step: 8 }), 16384)
  // east half of a 4352 m map under grass, west half sand: the limit stays in the middle of the picture
  const g = { minX: 0, minZ: 0, step: 272, cols: 17, rows: 17 }
  const w = (east: boolean) => Array.from({ length: 289 }, (_, k) => (k % 17 > 8 === east ? 1 : 0))
  const side = 253, { names, bytes } = paintMasks(side, gridSize(g), [{ name: 'Sand', ...g, weights: w(false) }, { name: 'Grass', ...g, weights: w(true) }], [])
  const grass = bytes[names.indexOf('Grass')], row = 126 * side
  assert.ok(grass[row + 110] < 64)
  assert.ok(grass[row + 145] > 192)
})
