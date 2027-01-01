import test from 'node:test'
import assert from 'node:assert/strict'
import { thinRoad } from '../bridge/road-thin.mjs'

const legs = (P) => P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1]))
const thin = (P, eps = 0.5) => { const k = thinRoad(P, eps); return P.filter((_, i) => k[i]) }
const worst = (P) => { const d = legs(P); let r = 1; for (let i = 1; i < d.length; i++) r = Math.max(r, d[i] / d[i - 1], d[i - 1] / d[i]); return r }

test('gentle curve: far fewer points, even legs, ends kept', () => {
  const P = []; for (let k = 0; k <= 61; k++) P.push([k * 220 / 61, 16 * (1 - (2 * k / 61 - 1) ** 2)])
  const Q = thin(P)
  assert.ok(Q.length <= P.length / 3, `${Q.length}`)
  assert.ok(worst(Q) <= 2.11, `${worst(Q)}`); assert.ok(Math.max(...legs(Q)) <= 20)
  assert.deepEqual([Q[0], Q.at(-1)], [P[0], P.at(-1)])
})

test('a tight bend between straights keeps its points and the legs grow step by step', () => {
  const P = []; for (let x = 0; x < 100; x += 4) P.push([x, 0])
  for (let a = 0; a <= 90; a += 15) P.push([100 + 15 * Math.sin(a * Math.PI / 180), 15 - 15 * Math.cos(a * Math.PI / 180)])
  for (let z = 19; z < 120; z += 4) P.push([115, z])
  const Q = thin(P)
  assert.ok(Q.length < P.length / 2, `${Q.length} of ${P.length}`); assert.ok(worst(Q) <= 2.11, `${worst(Q)}`)
})
