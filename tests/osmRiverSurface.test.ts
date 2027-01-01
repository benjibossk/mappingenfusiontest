import test from 'node:test'
import assert from 'node:assert/strict'
import { riverSurfaces } from '../src/modules/osm'

test('the surface of a river is carried by its line, ponds and lakes stay', () => {
  const ribbon = [0, 490, 1000, 490, 1000, 510, 0, 510], pond = [200, 480, 240, 480, 240, 520, 200, 520], alone = [0, 90, 1000, 90, 1000, 110, 0, 110]
  const plain = { pts: [0, 500, 1000, 500], width: 14 }, measured = { pts: [0, 500, 1000, 500], width: 10 }
  assert.deepEqual(riverSurfaces([ribbon, pond, alone], [plain]), [pond, alone])
  assert.ok(Math.abs(plain.width - 19.6) < 0.1, String(plain.width))
  assert.equal(riverSurfaces([ribbon], [measured], (r) => r === measured).length, 0)
  assert.equal(measured.width, 10)
})
