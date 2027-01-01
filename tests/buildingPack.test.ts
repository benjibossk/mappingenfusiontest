import test from 'node:test'
import assert from 'node:assert/strict'
import { readPack } from '../src/modules/buildingPack'
import { osmBuildings } from '../src/modules/realBuildings'

const e = (name: string, w: number, d: number, cat: string, more = {}) => ({ prefab: `{0123456789ABCDEF}Prefabs/${name}.et`, w, d, cat, ...more })
const pool = readPack([
  e('Terrace', 7, 9, 'houseM', { use: 'town' }), e('Farm', 14, 7, 'farm', { use: 'country' }),
  e('Landmark', 25, 51, 'civic', { use: 'church', unique: true }), e('Small', 15, 22, 'civic', { use: 'church' }),
])
const box = (x: number, z: number, w: number, d: number) => [x - w / 2, z - d / 2, x + w / 2, z - d / 2, x + w / 2, z + d / 2, x - w / 2, z + d / 2]
const has = (p: { prefab: string }[], n: string) => p.filter((q) => q.prefab.includes(n)).length

test('a file that is not a pack is refused', () => {
  assert.throws(() => readPack([])); assert.throws(() => readPack({})); assert.throws(() => readPack([e('X', 0, 5, 'farm')])); assert.throws(() => readPack([{ ...e('X', 5, 5, 'farm'), prefab: 'X.et' }]))
})

test('a wide front is a row of narrow houses in a village, one farm in the country', () => {
  const street = Array.from({ length: 9 }, (_, i) => box((i % 3) * 15, Math.floor(i / 3) * 25, 14, 9))
  const b = osmBuildings([...street, box(1000, 1000, 14, 7)], pool)
  assert.equal(has(b.placed, 'Terrace'), 18); assert.equal(has(b.placed, 'Farm'), 1)
})

test('a chapel with its door on the gable turns that gable to the west', () => {
  const ring = box(0, 0, 10, 5)
  const b = osmBuildings([ring], readPack([e('Chapel', 10, 5, 'civic', { use: 'church', door: 270 })]), [], new Set([ring]), 270)
  assert.equal(b.placed[0].yaw, 0)
})

test('a landmark church goes once, on the closest footprint, door to the west', () => {
  const far = box(0, 0, 52, 22), own = box(500, 0, 51, 26), small = box(900, 0, 23, 15)
  const b = osmBuildings([far, own, small], pool, [], new Set([far, own, small]), 270)
  const l = b.placed.filter((p) => p.prefab.includes('Landmark'))
  assert.equal(l.length, 1); assert.ok(Math.abs(l[0].x - 500) < 1); assert.equal(l[0].yaw, 270)
  assert.equal(b.placed.find((p) => p.x > 800)!.yaw, 270)
})
