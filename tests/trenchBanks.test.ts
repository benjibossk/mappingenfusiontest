// The vanilla trench pieces are hollow: every rim must have a dirt mound against it (src/modules/trenchBanks.ts)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeTrenchNet } from '../src/modules/trenchNet'
import { openRims, trenchBanks, type BankItem } from '../src/modules/trenchBanks'

const TR = '{918E6FC14B162369}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_wood.et'
const mid = (p: BankItem, q: BankItem) => Math.hypot(p.x - q.x, p.z - q.z)

// a straight run of four pieces: both sides closed, the two ways in left free
const run: BankItem[] = [0, 6, 12, 18].map((x) => ({ p: TR, x, z: 0, yaw: 0 }))
assert.ok(openRims(run).length > 50, 'a bare run is open')
const m = trenchBanks(run)
assert.equal(openRims([...run, ...m]).length, 0, 'closed after')
assert.ok(m.every((i) => Math.abs(i.z) > 2), 'no mound in the walkway')
assert.ok(m.length <= 16, `${m.length} mounds`)
assert.equal(trenchBanks([...run, ...m]).length, 0, 'nothing to add the second time')
assert.deepEqual(trenchBanks(run), m, 'same trench, same mounds')
assert.equal(trenchBanks(run, () => false).length, 0, 'nothing where the ground is taken')

// nets of the site, and every parcel delivered with the site
const share = (items: BankItem[]) => {
  const bare = items.filter((i) => !/DirtCover/.test(i.p))
  return openRims(items).length / openRims(bare).length
}
for (const seed of [1, 2]) {
  const t0 = performance.now()
  const net = makeTrenchNet({ x: 0, z: 0, facing: 30, seed, id: 'T' }).map((e) => ({ p: e.prefab, x: e.x, z: e.z, yaw: e.yaw ?? 0 }))
  assert.ok(share(net) < 0.05, `net ${seed}: ${share(net)}`)
  assert.ok(performance.now() - t0 < 5000)
  assert.ok(net.every((a, k) => !/DirtCover/.test(a.p) || net.every((b, j) => j <= k || !/DirtCover/.test(b.p) || mid(a, b) > 0.05)), 'no doubled mound')
}
for (const e of JSON.parse(readFileSync('public/parcels/ww2-normandy-ensembles.json', 'utf8')) as { name: string; items: BankItem[] }[])
  if (e.items.some((i) => /TrenchOld_01_6m_/.test(i.p))) assert.ok(share(e.items) < 0.06, `${e.name}: ${share(e.items)}`)
console.log('trenchBanks: ok')
