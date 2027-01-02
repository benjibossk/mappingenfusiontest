// OpenStreetMap building footprints -> vanilla buildings: each footprint gets its smallest enclosing
// rectangle, then the vanilla prefab whose size is closest (either way round), turned and centred on it.
// Terraces: the smallest vanilla house is wider than many real ones, so a house that does not fit beside
// its neighbour slides along (or takes a smaller model) to keep the street front closed. Long ranges are
// built from several units. What is still left (blocks of flats, sheds of 2 m) is skipped and counted.

import { BUILDINGS, type Building } from '../data/buildings'
import { footprint, type Placed } from './settlements'
import { polyOverlap } from './validate'
import type { Road } from './roads'
import { facePenalty, footprintOnRoad, roadIndex } from './townStreets'
import { fitSets, poseOnOutline, ringArea, setParts, singleIou, type BuildingSet, type SetPose } from './buildingSets'

const MAX_COST = 0.9 // sum of |log(size ratio)| on both sides; 0.9 ~ each side within x1.6
const MAX = 12000 // safety limit, above the largest adaptForGame cap (6000); a farm in several models counts for each
const LOOSE_COST = 1.3 // second try, for a footprint its neighbours or the road left no room for
const SLIDE = 6 // m, how far that second try may move a house
const COVERED = 0.5 // share of a footprint already under other buildings: it is part of them
const UNIT = 20 // m, length of one unit when a long range is split
const JOINT = 0.3 // m, neighbours may touch this deep (party wall)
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

type Rect = ReturnType<typeof minRect> & { town?: boolean } // town: known already (one unit of a row)
type Cand = { b: Building; turn: number; cost: number; fit: number }

/** a long rectangle cut into equal units along its length */
function splitRect(r: Rect, unit = UNIT): Rect[] {
  const long = Math.max(r.w, r.d), n = Math.max(2, Math.round(long / unit))
  const a = (r.yaw * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), step = long / n
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) * step - long / 2
    const [dx, dz] = r.d >= r.w ? [s * t, c * t] : [c * t, -s * t]
    return { ...r, cx: r.cx + dx, cz: r.cz + dz, area: r.area / n, ...(r.d >= r.w ? { d: step } : { w: step }) }
  })
}
const inConvex = (q: number[], x: number, z: number) => {
  let pos = 0, neg = 0
  for (let i = 0, n = q.length; i < n; i += 2) {
    const k = (q[(i + 2) % n] - q[i]) * (z - q[i + 1]) - (q[(i + 3) % n] - q[i + 1]) * (x - q[i])
    if (k > 0) pos++; else if (k < 0) neg++
  }
  return !pos || !neg
}
/** the rectangle pulled in by `m` on every side */
const inset = (q: number[], m: number) => {
  let cx = 0, cz = 0
  for (let i = 0; i < q.length; i += 2) { cx += q[i]; cz += q[i + 1] }
  cx /= q.length / 2; cz /= q.length / 2
  return q.map((v, i) => { const o = i % 2 ? cz : cx, r = Math.hypot(q[i - (i % 2)] - cx, q[i - (i % 2) + 1] - cz); return o + (v - o) * Math.max(0, 1 - (m * Math.SQRT2) / r) })
}
/** moves tried by the second pass, nearest first: along the rectangle's own axes */
const SLIDES = (() => {
  const o: [number, number][] = []
  for (let u = -SLIDE; u <= SLIDE; u++) for (let v = -SLIDE; v <= SLIDE; v++) if (Math.hypot(u, v) <= SLIDE && (!u || !v || Math.abs(u) + Math.abs(v) <= 4)) o.push([u, v])
  return o.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
})()

const CHURCH = /Church|Chapel/
const isChurch = (b: Building) => (b.use ? b.use === 'church' : CHURCH.test(b.prefab))
const TOWN = 60 // m, a footprint with TOWN_MIN others this close stands in a village street
const TOWN_MIN = 8
const MISFIT = 0.5 // cost of a shop front on a lonely farm, or of a barn in a village street
const SET_MIN = 100 // m2, smallest footprint a set of models is tried on
const SET_GAIN = 0.05 // a set must cover the footprint that much better than one model
const ROW_UNIT = 7 // m, street front of one terraced house

/** roads: when given, a house turns its front (local +Z) to the nearest street and never stands on one.
 *  churches: rings (same arrays) that get a church model, whatever their size; no other footprint does.
 *  west: yaw of true west, the side a church door looks to (building packs: their front is known).
 *  sets: models that stand together as one farm or manor (buildingSets.ts), for long, L and U footprints.
 *  merged: footprints that ended up under a neighbour's larger model */
export function osmBuildings(rings: number[][], pool: Building[] = NORMAN_POOL, roads: Road[] = [], churches = new Set<number[]>(), west?: number, sets: BuildingSet[] = []) {
  const churchPool = pool.filter((b) => isChurch(b) && !b.unique), plainPool = pool.filter((b) => !isChurch(b) && !b.unique)
  const packed = pool.some((b) => b.use)
  // building packs tell village fronts from farm buildings: count the neighbours of each footprint
  const mid = packed ? rings.map((p) => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1] } return [(x * 2) / p.length, (z * 2) / p.length] }) : []
  const midGrid = new Map<string, number[][]>()
  for (const m of mid) { const k = Math.floor(m[0] / TOWN) + ',' + Math.floor(m[1] / TOWN); (midGrid.get(k) ?? midGrid.set(k, []).get(k)!).push(m) }
  const midsNear = (x: number, z: number) => {
    const out: number[][] = []
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const m of midGrid.get(Math.floor(x / TOWN) + i + ',' + (Math.floor(z / TOWN) + j)) ?? []) if (Math.hypot(m[0] - x, m[1] - z) < TOWN) out.push(m)
    return out
  }
  const inTown = (x: number, z: number) => midsNear(x, z).length > TOWN_MIN
  const ri = roads.length ? roadIndex(roads) : null
  const placed: Placed[] = []
  let skipped = 0, merged = 0
  const grid = new Map<string, Placed[]>()
  const nearOf = (x: number, z: number) => {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), near: Placed[] = []
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++) near.push(...(grid.get(i + ',' + j) ?? []))
    return near
  }
  const candidates = (r: Rect, from = plainPool): Cand[] => {
    const cands: Cand[] = [], town = packed && from === plainPool && (r.town ?? inTown(r.cx, r.cz))
    for (const b of from) {
      const bw = b.maxX - b.minX, bd = b.maxZ - b.minZ
      for (const turn of [0, 90, 180, 270]) {
        const [w, d] = turn % 180 ? [r.d, r.w] : [r.w, r.d]
        const fit = Math.abs(Math.log(bw / w)) + Math.abs(Math.log(bd / d))
        cands.push({ b, turn, fit, cost: fit + (ri ? facePenalty(ri, r.cx, r.cz, r.yaw + turn) : 0) + ((b.use === 'town' && !town) || (b.use === 'country' && town) ? MISFIT : 0) })
      }
    }
    return cands.sort((a, b) => a.cost - b.cost)
  }
  const tryAt = (r: Rect, order: Cand[], near: Placed[], cx: number, cz: number, joint: number): boolean => {
    for (const pick of order) {
      const yaw = Math.round(r.yaw + pick.turn)
      const a = (yaw * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a)
      const bx = (pick.b.minX + pick.b.maxX) / 2, bz = (pick.b.minZ + pick.b.maxZ) / 2
      const x = cx - (bx * c + bz * s), z = cz - (-bx * s + bz * c)
      const corners = footprint(pick.b, x, z, yaw)
      const test = joint ? inset(corners, joint) : corners
      if (near.some((o) => polyOverlap(o.corners, test))) continue
      if (ri && footprintOnRoad(ri, corners)) continue
      const p: Placed = { id: `OSM_BLD_${placed.length + 1}`, site: 'OSM', prefab: pick.b.prefab, cat: pick.b.cat, x, z, yaw: ((yaw % 360) + 360) % 360, corners }
      placed.push(p)
      const k = Math.floor(cx / CELL) + ',' + Math.floor(cz / CELL)
      const cell = grid.get(k)
      if (cell) cell.push(p); else grid.set(k, [p])
      return true
    }
    return false
  }
  // first pass: the model that suits each footprint, exactly on it
  const left: Rect[] = []
  const first = (r: Rect) => {
    const cands = candidates(r)
    // a little variety between equally good prefabs, stable for the same footprint; then the first
    // that does not overlap a building already placed (a prefab is often a little larger than its OSM footprint)
    const best = cands.filter((c) => c.cost <= cands[0].cost + 0.1 && c.fit <= MAX_COST)
    const start = best.length ? Math.abs(Math.round(r.cx * 7 + r.cz * 13)) % best.length : 0
    const order = [...best.slice(start), ...best.slice(0, start), ...cands.filter((c) => c.cost > cands[0].cost + 0.1 && c.fit <= MAX_COST)]
    if (!tryAt(r, order, nearOf(r.cx, r.cz), r.cx, r.cz, 0)) left.push(r)
  }
  const slide = (r: Rect, order: Cand[], near: Placed[], joint: number) => {
    const a = (r.yaw * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a)
    return SLIDES.some(([u, v]) => tryAt(r, order, near, r.cx + u * c + v * s, r.cz - u * s + v * c, joint))
  }
  // a building modelled from one real footprint stands there before everything else, church or not
  const inSets = new Set<number[]>()
  const laySet = (ring: number[], pose: SetPose) => {
    const parts = setParts(pose, Math.abs(Math.round(pose.x * 7 + pose.z * 13)))
    if (parts.some((q) => nearOf(q.x, q.z).some((o) => polyOverlap(o.corners, inset(q.corners, JOINT))) || (!pose.set.outline && ri && footprintOnRoad(ri, q.corners)))) return false // an outline is the real wall, even right on a lane
    const set = `SET_${inSets.size + 1}`
    for (const q of parts) {
      const p: Placed = { id: `OSM_BLD_${placed.length + 1}`, site: 'OSM', cat: 'farm', ...q, set }
      placed.push(p)
      const k = Math.floor(q.x / CELL) + ',' + Math.floor(q.z / CELL)
      const cell = grid.get(k)
      if (cell) cell.push(p); else grid.set(k, [p])
    }
    inSets.add(ring)
    return true
  }
  const own = sets.filter((s) => s.outline)
  if (own.length) for (const p of rings) for (const s of own) { const pose = poseOnOutline(p, s); if (pose && laySet(p, pose)) break }
  // then the churches: the houses make room for them
  const doorWest = (r: Rect, c: Cand) => (c.b.use && west !== undefined ? 0.2 * (1 - Math.cos(((r.yaw + c.turn + (c.b.door ?? 0) - west) * Math.PI) / 180)) : 0)
  // a landmark of the pack goes once, on the church it was modelled from: the closest size of the whole map
  const landmark = new Map<number[], Building>()
  for (const b of pool.filter((q) => q.unique)) {
    let best: number[] | null = null, bf = 0.1
    for (const ring of churches) { const r = minRect(ring); if (landmark.has(ring) || inSets.has(ring) || !Number.isFinite(r.area)) continue; const f = Math.min(...candidates(r, [b]).map((c) => c.fit)); if (f < bf) { bf = f; best = ring } }
    if (best) landmark.set(best, b)
  }
  for (const ring of [...churches].sort((a, b) => Number(landmark.has(b)) - Number(landmark.has(a)))) {
    if (inSets.has(ring)) continue
    const r = minRect(ring), mark = landmark.get(ring)
    if (Number.isFinite(r.area) && !slide(r, candidates(r, mark ? [mark] : churchPool).sort((a, b) => a.fit + doorWest(r, a) - b.fit - doorWest(r, b)), nearOf(r.cx, r.cz), 0)) skipped++
  }
  // a 12-24 m front in a village street is a row of narrow houses when they match it better than one wide model
  const rowFits = (r: Rect) => {
    const long = Math.max(r.w, r.d)
    if (long < ROW_UNIT * 1.7 || long > ROW_UNIT * 4) return false
    const best = (q: Rect) => Math.min(...candidates(q).filter((c) => c.b.use !== 'country').map((c) => c.fit))
    return best(splitRect({ ...r, town: true }, ROW_UNIT)[0]) + 0.05 < best(r)
  }
  // farms and manors in several models, the largest first, where they match a footprint better than a single model does
  if (sets.length) {
    const big = rings.filter((p) => !churches.has(p)).map((p) => ({ p, r: minRect(p), a: ringArea(p) })).filter((q) => Number.isFinite(q.r.area) && q.a >= SET_MIN).sort((a, b) => b.a - a.a)
    for (const { p, r, a } of big) {
      if (inSets.has(p) || placed.length >= MAX || inTown(r.cx, r.cz)) continue
      const yard: [number, number] = [0, 0] // towards the other buildings of the farm
      for (const m of midsNear(r.cx, r.cz)) { yard[0] += m[0] - r.cx; yard[1] += m[1] - r.cz }
      const poses = fitSets(p, sets, r.yaw, 0.6, yard)
      if (!poses.length) continue
      const one = candidates(r).find((c) => c.fit <= MAX_COST)
      const single = one ? singleIou(r.w, r.d, a / r.area, one.b, one.turn % 180 !== 0) : 0
      for (const pose of poses.slice(0, 12)) { if (pose.iou < single + SET_GAIN) break; if (laySet(p, pose)) break }
    }
  }
  for (const ring of rings) {
    if (churches.has(ring) || inSets.has(ring)) continue
    if (placed.length >= MAX) { skipped++; continue }
    const r = minRect(ring)
    if (r.area < 12 || !Number.isFinite(r.area)) { skipped++; continue }
    if (Math.max(r.w, r.d) > UNIT * 1.5 && !candidates(r).some((c) => c.fit <= MAX_COST)) splitRect(r).forEach(first)
    else if (packed && inTown(r.cx, r.cz) && rowFits(r)) splitRect({ ...r, town: true }, ROW_UNIT).forEach(first)
    else first(r)
  }
  // second pass, once every well-fitting house stands: close the gaps
  for (const r of left) {
    if (placed.length >= MAX) { skipped++; continue }
    const near = nearOf(r.cx, r.cz), a = (r.yaw * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a)
    let hit = 0
    for (let i = 0; i < 25; i++) {
      const u = ((i % 5) / 5 - 0.4) * r.w, v = (Math.floor(i / 5) / 5 - 0.4) * r.d
      const x = r.cx + u * c + v * s, z = r.cz - u * s + v * c
      if (near.some((o) => inConvex(o.corners, x, z))) hit++
    }
    if (hit / 25 >= COVERED) { merged++; continue }
    const order = candidates(r).filter((k) => k.fit <= LOOSE_COST)
    if (!slide(r, order, near, JOINT)) skipped++
  }
  return { placed, skipped, merged, sets: inSets.size }
}
