import { test } from 'node:test'
import assert from 'node:assert/strict'
import { floatingRocks, rebaseRocks } from '../src/modules/cliffRocks.ts'
import { pruneDanglingLines } from '../src/modules/powergrid.ts'

const STONE = '{FF262A7485FF0448}Prefabs/Rocks/Granite/GraniteStone_02_V2.et'

test('rebaseRocks: rock placed on the draft ground follows the final ground, none float', () => {
  const ground = (x: number) => x * 0.5 // slope
  const e = { id: 'r1', prefab: STONE, x: 10, z: 0, ycm: 2000 + 30, grel: 30 } as any
  const [r] = rebaseRocks([e], ground)
  assert.equal(r.grel, undefined)
  assert.ok(r.ycm <= 5 * 100 + 30 && r.ycm > 300)
  assert.equal(floatingRocks([r], ground).length, 0)
  assert.equal(floatingRocks([{ ...r, ycm: 2000 }], ground).length, 1)
})

test('pruneDanglingLines: line ending in the open is dropped, line tied to a station is kept', () => {
  const st = [{ x: 0, z: 0, w: 10, d: 10 }]
  const mk = (id: string, poles: number[]) => ({ id, poles, path: poles, length: 0 })
  const tied = mk('a', [5, 0, 40, 0, 80, 0, 120, 0])
  const loose = mk('b', [500, 500, 540, 500, 580, 500])
  const half = mk('c', [5, 0, 5, 40, 5, 80, 5, 120])
  const house = [118, -5, 130, -5, 130, 5, 118, 5]
  const out = pruneDanglingLines([tied, loose, half], { stations: st, houses: [house] })
  assert.deepEqual(out.map((l) => l.id), ['a']) // c tied at one end only: trimmed to a stub, dropped
})
