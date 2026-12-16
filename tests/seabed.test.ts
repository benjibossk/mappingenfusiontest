import { test } from 'node:test'
import assert from 'node:assert'
import { seaBed, seaDistance } from '../src/modules/dem.ts'

test('sea bed: gentle tidal flat then deeper, clamped', () => {
  assert.ok(seaBed(0) > -1 && seaBed(300) > -3)
  assert.ok(seaBed(1500) < seaBed(400))
  assert.equal(seaBed(1e6), -12)
})

test('sea distance grows away from land', () => {
  const sea = new Uint8Array([0, 1, 1, 1])
  const d = seaDistance(sea, 4, 1, 10)
  assert.deepEqual([...d], [0, 10, 20, 30])
})
