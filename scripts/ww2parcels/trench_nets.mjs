// Prints trench nets built by the site's own generator (src/modules/trenchNet.ts) as JSON, for gen_belleau.py.
// stdin: [{seed, halfWidth, halfDepth, branches, keep: [[x, z, r], ...]}]   facing +Z, centred on 0, 0
// stdin: {bank: [items]}   prints the mounds that close the hollow rims of the trench pieces (src/modules/trenchBanks.ts)
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, n) {
  if (/^\\.\\.?\\//.test(s) && !/\\.\\w+$/.test(s)) { try { return await n(s + '.ts', c) } catch {} }
  return n(s, c)
}`))
const { makeTrenchNet } = await import(new URL('../../src/modules/trenchNet.ts', import.meta.url))
const { trenchBanks } = await import(new URL('../../src/modules/trenchBanks.ts', import.meta.url))
const jobs = JSON.parse(readFileSync(0, 'utf8'))
if (jobs.bank) console.log(JSON.stringify(trenchBanks(jobs.bank)))
else console.log(JSON.stringify(jobs.map((j) => makeTrenchNet({
  x: 0, z: 0, facing: 0, id: 'T', banks: false, ...j,
  free: (x, z, r) => (j.keep ?? []).every(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) > kr + r),
}).map((e) => ({ p: e.prefab, x: e.x, z: e.z, yaw: e.yaw ?? 0 })))))
