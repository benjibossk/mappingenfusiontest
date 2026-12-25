// Offline slope check of the WW2 parcels: how far does each object float or sink on a sloped ground?
// Same chain as the site: natural ground -> building pads -> tilt of the small pieces.
// usage: npx tsx scripts/ww2parcels/slope_check.mts [grade % ...]   (default 5 10 15)
import { readFileSync } from 'node:fs'
import { ensembleToComposition, makeEnsemble } from '../../src/modules/parcelDig.ts'
import { withSlopeTilt } from '../../src/modules/slopeAlign.ts'
import { rebaseRocks } from '../../src/modules/cliffRocks.ts'
import { applyPads, layPads } from '../../src/modules/pads.ts'
import { buildingFootprints } from '../../src/modules/worldgen.ts'

const lib = JSON.parse(readFileSync(new URL('../../public/parcels/ww2-normandy-ensembles.json', import.meta.url), 'utf8'))
const DIM = new Map<string, number[]>(JSON.parse(readFileSync(new URL('../../library/prefabs-catalogue.json', import.meta.url), 'utf8')).prefabs.filter((r: any) => r.d).map((r: any) => [r.g, r.d.slice(3, 5)]))
const grades = process.argv.slice(2).map(Number).filter((v) => v > 0)
const STEP = 2, TOL = 0.35
const PLANT = /Vegetation|Crop/i
for (const pct of grades.length ? grades : [5, 10, 15]) {
  const kinds = new Map<string, { n: number; bad: number; max: number; where: string }>()
  let n = 0, bad = 0
  for (const e of lib) {
    const c = ensembleToComposition(e)!
    const R = Math.ceil(Math.hypot(c.size.w, c.size.d) / 2 + 24), cols = Math.ceil((2 * R) / STEP) + 1
    const g = { minX: -R, minZ: -R, step: STEP, cols, rows: cols } as any
    // slope across the parcel, 30 degrees off its axes: neither the houses nor the walls line up with it
    const kx = Math.cos(Math.PI / 6) * pct / 100, kz = Math.sin(Math.PI / 6) * pct / 100
    const h: number[] = []
    for (let r = 0; r < cols; r++) for (let q = 0; q < cols; q++) h.push(60 + (-R + q * STEP) * kx + (-R + r * STEP) * kz)
    const at = (x: number, z: number) => {
      const a = Math.min(Math.max((x + R) / STEP, 0), cols - 1.001), b = Math.min(Math.max((z + R) / STEP, 0), cols - 1.001), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * cols + i
      return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + cols] * (1 - u) + h[k + cols + 1] * u) * v
    }
    const zn = makeEnsemble(at, { id: 'S', parcel: c, x: 0, z: 0, yaw: 0 })
    const feet = buildingFootprints([], [zn]), pads = feet.length ? applyPads(h, g, feet, zn.roads.map((l) => l.pts)) : null
    if (pads) layPads(h, pads)
    const ents = withSlopeTilt(rebaseRocks(zn.entities, at), at)
    ents.forEach((q: any, k: number) => {
      const it = e.items[k], name = it.p.split('/').pop().replace('.et', '')
      if (PLANT.test(it.p) || Math.abs(it.y ?? 0) >= 0.02 || it.pitch || !(Math.max(it.w, it.d) > 1.2)) return
      const a = q.yaw * Math.PI / 180, s = Math.sin(a), co = Math.cos(a), y0 = at(q.x, q.z)
      const [ox, oz] = DIM.get(it.p.slice(1, 17)) ?? it.c ?? [0, 0]
      const tp = Math.tan((q.pitch ?? 0) * Math.PI / 180), tr = Math.tan((q.roll ?? 0) * Math.PI / 180)
      let gap = 0
      for (const lx of [-it.w / 2, 0, it.w / 2]) for (const lz of [-it.d / 2, 0, it.d / 2]) {
        const px = lx + ox, pz = lz + oz
        const ground = at(q.x + px * co + pz * s, q.z - px * s + pz * co)
        const base = y0 + tp * pz - tr * px // editor convention, see slopeAlign.ts
        if (Math.abs(base - ground) > Math.abs(gap)) gap = base - ground
      }
      const m = kinds.get(name) ?? { n: 0, bad: 0, max: 0, where: '' }
      m.n++; n++
      if (Math.abs(gap) > TOL) { m.bad++; bad++ }
      if (Math.abs(gap) > Math.abs(m.max)) { m.max = gap; m.where = e.name.replace('WW2 ', '') }
      kinds.set(name, m)
    })
  }
  console.log(`\n${pct} %: ${bad} of ${n} objects more than ${TOL} m off the ground`)
  for (const [k, m] of [...kinds].filter(([, m]) => m.bad).sort((a, b) => b[1].bad - a[1].bad).slice(0, 26)) console.log(`  ${k.padEnd(34)} ${String(m.bad).padStart(4)}/${String(m.n).padEnd(4)} max ${m.max.toFixed(2).padStart(6)}  ${m.where}`)
}
