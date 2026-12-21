// OpenStreetMap building footprints -> vanilla buildings: each footprint gets its smallest enclosing
// rectangle, then the vanilla prefab whose size is closest (either way round), turned and centred on it.
// Footprints with no close match (blocks of flats, sheds of 2 m) are skipped and counted.

import { BUILDINGS, type Building } from '../data/buildings'
import { footprint, type Placed } from './settlements'
import { polyOverlap } from './validate'
import type { Road } from './roads'
import { facePenalty, footprintOnRoad, roadIndex } from './townStreets'

const MAX_COST = 0.9 // sum of |log(size ratio)| on both sides; 0.9 ~ each side within x1.6
const MAX = 8000 // safety limit, above the largest adaptForGame cap (6000)
const CELL = 60 // m, wider than the largest house

/** smallest-area rectangle around a ring: yaw (deg, local +Z along an edge), centre, width (X) and depth (Z) */
export function minRect(p: number[]) {
  let best = { area: Infinity, yaw: 0, cx: 0, cz: 0, w: 0, d: 0 }
  const n = p.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const ex = p[j * 2] - p[i * 2], ez = p[j * 2 + 1] - p[i * 2 + 1]
    if (Math.hypot(ex, ez) < 0.5) continue
    const a = Math.atan2(ex, ez), s = Math.sin(a), c = Math.cos(a)
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    for (let k = 0; k < n; k++) {
      const x = p[k * 2], z = p[k * 2 + 1]
      const v = x * c - z * s, u = x * s + z * c // local X, local Z
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
    }
    const area = (u1 - u0) * (v1 - v0)
    if (area < best.area) {
      const lx = (v0 + v1) / 2, lz = (u0 + u1) / 2
      best = { area, yaw: (a * 180) / Math.PI, cx: lx * c + lz * s, cz: -lx * s + lz * c, w: v1 - v0, d: u1 - u0 }
    }
  }
  return best
}

// 1944 Normandy: stone / rendered European houses only. Wooden and Soviet variants, modern shops, metal sheds,
// industry and props read wrong in a Norman village; footprints with no old-style match are skipped.
const NOT_1944 = /USSR|Wooden|_Wood\.|Modern|Office|Factory|Fuel|Cabin|Silo|Coal|Crane|LightTower|NetFence|Pile|Concrete|Smokestack|Boiler|ShedMetal|Garage|Kiosk|Mountain/
export const NORMAN_POOL = BUILDINGS.filter((b) => b.cat !== 'block' && !NOT_1944.test(b.prefab))

/** roads: when given, a house turns its front (local +Z) to the nearest street and never stands on one */
export function osmBuildings(rings: number[][], pool: Building[] = NORMAN_POOL, roads: Road[] = []) {
  const ri = roads.length ? roadIndex(roads) : null
  const placed: Placed[] = []
  let skipped = 0
  const grid = new Map<string, Placed[]>()
  for (const ring of rings) {
    if (placed.length >= MAX) { skipped++; continue }
    const r = minRect(ring)
    if (r.area < 12 || !Number.isFinite(r.area)) { skipped++; continue }
    let cands: { b: Building; turn: number; cost: number; fit: number }[] = []
    for (const b of pool) {
      const bw = b.maxX - b.minX, bd = b.maxZ - b.minZ
      for (const turn of [0, 90, 180, 270]) {
        const [w, d] = turn % 180 ? [r.d, r.w] : [r.w, r.d]
        const fit = Math.abs(Math.log(bw / w)) + Math.abs(Math.log(bd / d))
        cands.push({ b, turn, fit, cost: fit + (ri ? facePenalty(ri, r.cx, r.cz, r.yaw + turn) : 0) })
      }
    }
    cands.sort((a, b) => a.cost - b.cost)
    if (!cands.length || !cands.some((c) => c.fit <= MAX_COST)) { skipped++; continue }
    // a little variety between equally good prefabs, stable for the same footprint; then the first
    // that does not overlap a building already placed (a prefab is often a little larger than its OSM footprint)
    const best = cands.filter((c) => c.cost <= cands[0].cost + 0.1 && c.fit <= MAX_COST)
    const start = Math.abs(Math.round(r.cx * 7 + r.cz * 13)) % best.length
    const order = [...best.slice(start), ...best.slice(0, start), ...cands.filter((c) => c.cost > cands[0].cost + 0.1 && c.fit <= MAX_COST)]
    const gx = Math.floor(r.cx / CELL), gz = Math.floor(r.cz / CELL)
    const near: Placed[] = []
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++) near.push(...(grid.get(i + ',' + j) ?? []))
    let done: Placed | null = null
    for (const pick of order) {
      const yaw = Math.round(r.yaw + pick.turn)
      const a = (yaw * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a)
      const bx = (pick.b.minX + pick.b.maxX) / 2, bz = (pick.b.minZ + pick.b.maxZ) / 2
      const x = r.cx - (bx * c + bz * s), z = r.cz - (-bx * s + bz * c)
      const corners = footprint(pick.b, x, z, yaw)
      if (near.some((o) => polyOverlap(o.corners, corners))) continue
      if (ri && footprintOnRoad(ri, corners)) continue
      done = { id: `OSM_BLD_${placed.length + 1}`, site: 'OSM', prefab: pick.b.prefab, cat: pick.b.cat, x, z, yaw: ((yaw % 360) + 360) % 360, corners }
      break
    }
    if (!done) { skipped++; continue }
    placed.push(done)
    const k = gx + ',' + gz
    let cell = grid.get(k)
    if (!cell) grid.set(k, (cell = []))
    cell.push(done)
  }
  return { placed, skipped }
}
