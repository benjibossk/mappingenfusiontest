import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withSlopeTilt } from '../src/modules/slopeAlign.ts'

const wall = '{20304FC74D23C37F}Prefabs/Structures/Walls/Stone/StoneWall_01/StoneWall_01_4m_A.et'
const at = (x: number, z: number) => 0.2 * x + 0.4 * z // rises to the east and, steeper, to the north

test('a wall follows the ground along its length and never leans sideways', () => {
  for (const yaw of [0, 45, 90, 188, 278]) {
    const [e] = withSlopeTilt([{ id: 'W', prefab: wall, x: 50, z: 50, yaw }], at), r = yaw * Math.PI / 180
    assert.equal(e.pitch ?? 0, 0, `yaw ${yaw}`)
    const rise = 0.2 * Math.cos(r) - 0.4 * Math.sin(r)
    assert.ok(Math.abs((e.roll ?? 0) + Math.atan(rise) * 180 / Math.PI) <= 1, `yaw ${yaw}: roll ${e.roll}`)
  }
})
