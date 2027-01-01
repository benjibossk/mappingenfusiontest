import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roadSigns, setSignsEra1944, type Road } from '../src/modules/roads'

const store = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } })
const road = (id: string, type: string, pts: number[]) => ({ id, type, pts, width: 6 }) as unknown as Road
const cross = (a: string, b: string) => roadSigns([road('A', a, [0, 0, 300, 0, 600, 0]), road('B', b, [300, -300, 300, 0, 300, 300])])

test('1944 signs: crossroads triangle on the tarred road only', () => {
  setSignsEra1944(true)
  const s = cross('asphalt', 'dirt')
  assert.equal(s.length, 2); assert.ok(s.every((x) => x.id.startsWith('A_JUNC') && x.prefab.includes('Crossroads')))
  assert.equal(cross('dirt', 'dirt').length, 0)
  assert.equal(cross('asphalt', 'trail').length, 0)
  setSignsEra1944(false)
  assert.equal(cross('dirt', 'dirt').length, 4) // modern maps unchanged
})
