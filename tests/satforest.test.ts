import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectSatForests, type SatForest } from '../src/modules/satforest.ts'

// synthetic photo, 256 x 256 px over 1024 m (4 m/px): bright grass, a dark smooth crop, grainy dark woods
const N = 256, M = 1024
const o = { minX: 0, minZ: 0, maxX: M, maxZ: M }
type Box = [number, number, number, number] // x0 z0 x1 z1, metres
const inBox = (b: Box, x: number, z: number) => x > b[0] && x < b[2] && z > b[1] && z < b[3]
const ring = (b: Box) => [b[0], b[1], b[2], b[1], b[2], b[3], b[0], b[3]]
function photo(woods: Box[], open: Box[], crops: Box[]) {
  const data = new Uint8Array(N * N * 4)
  let s = 7
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = (x + 0.5) * 4, Z = M - (y + 0.5) * 4, r = rnd()
    const c = woods.some((b) => inBox(b, X, Z)) && !open.some((b) => inBox(b, X, Z)) ? [40 + r * 50, 55 + r * 60, 40 + r * 40]
      : crops.some((b) => inBox(b, X, Z)) ? [52 + r * 4, 62 + r * 4, 50 + r * 4] : [110 + r * 12, 130 + r * 12, 85 + r * 10]
    data.set([...c, 255], (y * N + x) * 4)
  }
  return { width: N, height: N, data }
}
const inPoly = (p: number[], x: number, z: number) => {
  let v = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) v = !v
  return v
}
const wooded = (f: SatForest[], x: number, z: number) => f.some((a) => inPoly(a.pts, x, z) && !a.holes.some((h) => inPoly(h, x, z)))

const big: Box = [100, 100, 600, 500], glade: Box = [300, 250, 400, 350], extra: Box = [750, 700, 950, 900], crop: Box = [100, 700, 400, 950]
const img = photo([big, extra], [glade], [crop])

test('a clearing is cut, a missing wood is added, a dark crop is not a wood', () => {
  const r = detectSatForests(img, [{ pts: ring(big) }], o)
  assert.equal(r.status, 'ok')
  assert.ok(wooded(r.forests, 200, 200), 'the known wood stays')
  assert.ok(!wooded(r.forests, 350, 300), 'the clearing is open')
  assert.ok(r.forests.some((f) => f.from === 0 && f.holes.length), 'as a hole of the known wood')
  assert.ok(r.forests.some((f) => f.from === -1 && inPoly(f.pts, 850, 800)), 'the missing wood is new, north up')
  assert.ok(!wooded(r.forests, 250, 825), 'the dark crop stays open')
  assert.ok(Math.abs(r.cut - 10000) < 4000, `cut ${r.cut}`)
})
test('a wood the photo agrees with keeps its exact outline', () => {
  const r = detectSatForests(img, [{ pts: ring(big), holes: [ring(glade)] }, { pts: ring(extra) }], o)
  const same = r.forests.find((f) => f.from === 1)
  assert.ok(same && same.pts.length >= 6)
  assert.ok(wooded(r.forests, 850, 800) && !wooded(r.forests, 350, 300))
})
test('a small mapped copse is never erased', () => {
  const r = detectSatForests(img, [{ pts: ring(big) }, { pts: ring([700, 300, 790, 390]) }], o)
  assert.deepEqual(r.forests.find((f) => f.from === 1)?.pts, ring([700, 300, 790, 390]))
})
test('no wood to learn from: nothing changes', () => {
  const r = detectSatForests(img, [], o)
  assert.equal(r.status, 'too-few')
  assert.equal(r.forests.length, 0)
})
test('additions respect ok()', () => {
  const r = detectSatForests(img, [{ pts: ring(big) }], { ...o, ok: (x) => x < 700 })
  assert.ok(!wooded(r.forests, 850, 800))
})
