import test from 'node:test'
import assert from 'node:assert/strict'
import { footprintOnRoad, roadIndex } from '../src/modules/townStreets'
import type { Road } from '../src/modules/roads'

const road = (id: string, pts: number[], width: number) => ({ id, type: 'gravel', pts, width }) as Road
const house = [0, 0, 20, 0, 20, 10, 0, 10]

test('a road that cuts a wall between its corner and its middle is seen', () => {
  assert.equal(footprintOnRoad(roadIndex([road('a', [5, -40, 5, 40], 3)]), house), true)
  assert.equal(footprintOnRoad(roadIndex([road('a', [-4, -40, -4, 40], 3)]), house), false)
})

test('a wide road counts even when a narrow lane is closer', () => {
  const lane = road('lane', [-3, -40, -3, 40], 2), wide = road('wide', [-5, -40, -5, 40], 12)
  assert.equal(footprintOnRoad(roadIndex([lane]), house), false)
  assert.equal(footprintOnRoad(roadIndex([lane, wide]), house), true)
})
