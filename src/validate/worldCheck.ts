// 2D validation of a generated world: illogical overlaps found on the flat map, fixed (or flagged) before the
// Workbench gets them. Run as an auto-fix at the end of generateWorld and again as a gate before a send.
//   houseOnRoad  a building footprint inside a road corridor (half width + 1 m; town lanes and roundabout rings
//                included): pushed off when it enters by < 3 m, dropped otherwise
//   zoneOnRoad   a zone box (footprint drawn by a zone) inside a road carriageway: shrunk, dropped if still on it
//   zoneOnHouse  a zone box overlapping a building footprint: shrunk, dropped if still overlapping
//   onWater      a building / zone object standing on water (lake / sea mask and rivers): dropped
//   roadOnWater  a road running >= 12 m on a lake / sea (no bridge there): flagged only
//   powerLoose   a power line end more than 3 m from a pole, a station or a footprint: a short line with both ends
//                loose is dropped, otherwise flagged
import { polyOverlap } from '../modules/validate'
import { pointInPoly } from '../modules/industrial'
import { applyFixes, type Fix, type PreIssue } from './preSend'
import { centreLine, roadHalf, type Road } from '../modules/roads'

export type WorldKind = 'houseOnRoad' | 'zoneOnRoad' | 'zoneOnHouse' | 'onWater' | 'roadOnWater' | 'powerLoose'
export const WORLD_KINDS: WorldKind[] = ['houseOnRoad', 'zoneOnRoad', 'zoneOnHouse', 'onWater', 'roadOnWater', 'powerLoose']

interface House { id: string; x: number; z: number; prefab: string; corners: number[]; ycm?: number }
interface Ent { id: string; x: number; z: number; prefab: string; ycm?: number }
interface Box { corners: number[]; role: string }
export interface WorldCheckInput {
  houses: House[]
  /** every carriageway: main roads, roundabout rings, town / village lanes (centre polyline x,z,...) */
  roads: { id: string; half: number; line: number[] }[]
  zones: { id: string; kind?: string; sub?: string; entities: Ent[]; boxes?: Box[] }[]
  power?: { id: string; path: number[] }[]
  stations?: { x: number; z: number; w: number; d: number }[]
  /** lake / sea / river mask (objects); roads are tested against `isLake` when given (rivers have bridges) */
  isWater?: (x: number, z: number) => boolean
  isLake?: (x: number, z: number) => boolean
}

// road furniture and water structures are meant to stand on / by the road or in the water
const ROADSIDE = /Sign|VergePost|CrashBarrier|Barrier|Guard|Bollard|Embankment|Probe|Bridge|Culvert|Crossing|Junction|Marking|Lamp|Pole|Decal|Road/i
const WATERSIDE = /Pier|Jetty|Boat|Buoy|Bridge|Dock|Harbour|Port|Dam|Quay|Wharf|Ship|Ferry|Mooring|Lighthouse|Pontoon|Water|Sea|Lake|River|Fish/i
const WATER_ZONE = /harbour|port|dam|bridge|pier|water|beach|coast/i
// zone parts that are meant to sit on their own access roads (aprons, gates, the zone's own street)
const ROAD_ROLE = /road|street|apron|runway|taxi|gate|lamp|parking|track/i

type Seg = { ax: number; az: number; bx: number; bz: number; half: number; id: string }
function segIndex(roads: WorldCheckInput['roads'], cell = 32) {
  const m = new Map<string, Seg[]>()
  for (const r of roads) for (let i = 0; i + 3 < r.line.length; i += 2) {
    const s: Seg = { ax: r.line[i], az: r.line[i + 1], bx: r.line[i + 2], bz: r.line[i + 3], half: r.half, id: r.id }
    for (let cx = Math.floor((Math.min(s.ax, s.bx) - s.half - 2) / cell); cx <= Math.floor((Math.max(s.ax, s.bx) + s.half + 2) / cell); cx++)
      for (let cz = Math.floor((Math.min(s.az, s.bz) - s.half - 2) / cell); cz <= Math.floor((Math.max(s.az, s.bz) + s.half + 2) / cell); cz++) {
        const k = cx + ',' + cz
        let a = m.get(k)
        if (!a) m.set(k, (a = []))
        a.push(s)
      }
  }
  return (x: number, z: number) => m.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) ?? []
}
export function nearestOnSeg(px: number, pz: number, s: Seg): [number, number, number] {
  const dx = s.bx - s.ax, dz = s.bz - s.az, L = dx * dx + dz * dz
  const t = L ? Math.max(0, Math.min(1, ((px - s.ax) * dx + (pz - s.az) * dz) / L)) : 0
  const nx = s.ax + t * dx, nz = s.az + t * dz
  return [Math.hypot(px - nx, pz - nz), nx, nz]
}
/** corners + edge midpoints + centre of a flat polygon */
function probes(x: number, z: number, c: number[]): [number, number][] {
  const out: [number, number][] = [[x, z]]
  const n = c.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    out.push([c[i * 2], c[i * 2 + 1]], [(c[i * 2] + c[j * 2]) / 2, (c[i * 2 + 1] + c[j * 2 + 1]) / 2])
  }
  return out
}
const centroid = (c: number[]): [number, number] => {
  let x = 0, z = 0
  const n = c.length / 2
  for (let i = 0; i < n; i++) { x += c[i * 2]; z += c[i * 2 + 1] }
  return [x / n, z / n]
}
/** distance from a point to a polygon outline (0 inside) */
function polyDist(c: number[], x: number, z: number): number {
  if (c.length >= 6 && pointInPoly(c, x, z)) return 0
  let b = Infinity
  const n = c.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    b = Math.min(b, nearestOnSeg(x, z, { ax: c[i * 2], az: c[i * 2 + 1], bx: c[j * 2], bz: c[j * 2 + 1], half: 0, id: '' })[0])
  }
  return b
}
/** deepest entry of a polygon into the road corridors (margin m past the carriageway); the push direction */
function corridorHit(roadAt: (x: number, z: number) => Seg[], x: number, z: number, c: number[], margin: number) {
  let best: { depth: number; s: Seg; px: number; pz: number } | undefined
  for (const [px, pz] of probes(x, z, c)) for (const s of roadAt(px, pz)) {
    const depth = s.half + margin - nearestOnSeg(px, pz, s)[0]
    if (depth > 0.05 && (!best || depth > best.depth)) best = { depth, s, px, pz }
  }
  return best
}
export function shrinkBox(c: number[], f: number): number[] {
  const [cx, cz] = centroid(c)
  return c.map((v, i) => Math.round(((i % 2 ? cz : cx) + (v - (i % 2 ? cz : cx)) * f) * 100) / 100)
}

/** the checks; every fix is relative to `houses` (list 'settled'), `zones` entities / boxes, `power` (list 'power') */
export function worldChecks(w: WorldCheckInput): PreIssue[] {
  const out: PreIssue[] = []
  const roadAt = segIndex(w.roads)
  const cell = 24, grid = new Map<string, number[]>()
  w.houses.forEach((b, i) => {
    const k = Math.floor(b.x / cell) + ',' + Math.floor(b.z / cell)
    let a = grid.get(k)
    if (!a) grid.set(k, (a = []))
    a.push(i)
  })
  const housesNear = (x: number, z: number, r = 2) => {
    const res: number[] = [], cx = Math.floor(x / cell), cz = Math.floor(z / cell)
    for (let gx = cx - r; gx <= cx + r; gx++) for (let gz = cz - r; gz <= cz + r; gz++) res.push(...(grid.get(gx + ',' + gz) ?? []))
    return res
  }
  const wet = (x: number, z: number) => !!w.isWater?.(x, z)
  const goneHouse = new Set<number>()
  // 1. houses: water first (dropped), then the road corridor
  w.houses.forEach((b, i) => {
    if (b.ycm != null || b.corners.length < 6) return
    if (w.isWater && !WATERSIDE.test(b.prefab)) {
      const pr = probes(b.x, b.z, b.corners), n = pr.filter(([x, z]) => wet(x, z)).length
      if (n * 2 > pr.length || wet(b.x, b.z)) {
        goneHouse.add(i)
        out.push({ kind: 'onWater', id: b.id, x: b.x, z: b.z, fix: { op: 'drop', ref: { list: 'settled', i } } })
        return
      }
    }
    // moved once already (applyFixes marks it): between two roads the push went back and forth on every send
    if (ROADSIDE.test(b.prefab) || (b as { roadFixed?: boolean }).roadFixed) return
    const hit = corridorHit(roadAt, b.x, b.z, b.corners, 1)
    if (!hit) return
    const v = Math.round(hit.depth * 10) / 10
    if (hit.depth >= 3) {
      goneHouse.add(i)
      out.push({ kind: 'houseOnRoad', id: b.id + ' / ' + hit.s.id, x: hit.px, z: hit.pz, value: v, fix: { op: 'drop', ref: { list: 'settled', i } } })
      return
    }
    // push along the normal from the road axis through the deepest point
    const [, ox, oz] = nearestOnSeg(hit.px, hit.pz, hit.s)
    let ux = hit.px - ox, uz = hit.pz - oz, L = Math.hypot(ux, uz)
    if (L < 0.01) { ux = b.x - ox; uz = b.z - oz; L = Math.hypot(ux, uz) }
    if (L < 0.01) { ux = -(hit.s.bz - hit.s.az); uz = hit.s.bx - hit.s.ax; L = Math.hypot(ux, uz) || 1 }
    const need = hit.depth + 0.2
    out.push({ kind: 'houseOnRoad', id: b.id + ' / ' + hit.s.id, x: hit.px, z: hit.pz, value: v, fix: { op: 'move', ref: { list: 'settled', i }, dx: (ux / L) * need, dz: (uz / L) * need } })
  })
  // 2. zones: boxes vs roads and houses (shrink, else drop with the objects standing in it); objects on water
  w.zones.forEach((zn, k) => {
    const waterZone = WATER_ZONE.test(zn.kind ?? '') || WATER_ZONE.test(zn.sub ?? '') || WATER_ZONE.test(zn.id)
    if (w.isWater && !waterZone) zn.entities.forEach((e, i) => {
      if (e.ycm == null && !WATERSIDE.test(e.prefab) && wet(e.x, e.z)) out.push({ kind: 'onWater', id: e.id, x: e.x, z: e.z, fix: { op: 'drop', ref: { list: 'zone', zone: k, i } } })
    })
    ;(zn.boxes ?? []).forEach((bx, i) => {
      if (bx.corners.length < 6 || ROAD_ROLE.test(bx.role)) return
      const [cx, cz] = centroid(bx.corners)
      const onRoad = (c: number[]) => corridorHit(roadAt, cx, cz, c, 0)
      const onHouse = (c: number[]) => housesNear(cx, cz).find((j) => !goneHouse.has(j) && w.houses[j].corners.length >= 6 && polyOverlap(c, w.houses[j].corners))
      const r = onRoad(bx.corners)
      const h = r ? undefined : onHouse(bx.corners)
      if (!r && h == null) return
      const half = shrinkBox(bx.corners, 0.5)
      const still = onRoad(half) || onHouse(half) != null
      const fix: Fix = still ? { op: 'dropBox', ref: { list: 'box', zone: k, i } } : { op: 'shrink', ref: { list: 'box', zone: k, i }, f: 0.5 }
      if (r) out.push({ kind: 'zoneOnRoad', id: `${zn.id}#${i} / ${r.s.id}`, x: r.px, z: r.pz, value: Math.round(r.depth * 10) / 10, fix })
      else out.push({ kind: 'zoneOnHouse', id: `${zn.id}#${i} / ${w.houses[h!].id}`, x: cx, z: cz, fix })
    })
  })
  // 3. roads on a lake / sea: >= 12 m in a row (sampled every 4 m), flagged once per road
  const lake = w.isLake ?? w.isWater
  if (lake) for (const r of w.roads) {
    let run = 0, done = false
    for (let i = 0; i + 3 < r.line.length && !done; i += 2) {
      const ax = r.line[i], az = r.line[i + 1], dx = r.line[i + 2] - ax, dz = r.line[i + 3] - az, L = Math.hypot(dx, dz)
      for (let t = 0; t < L; t += 4) {
        const x = ax + (dx * t) / L, z = az + (dz * t) / L
        run = lake(x, z) ? run + 1 : 0
        if (run >= 4) { out.push({ kind: 'roadOnWater', id: r.id, x, z }); done = true; break }
      }
    }
  }
  // 4. power line ends: within 3 m of another line's pole, a station (box + 3 m) or a footprint (+ 3 m)
  const lines = w.power ?? []
  if (lines.length) {
    const poles = new Map<string, { x: number; z: number; li: number }[]>()
    const key = (x: number, z: number) => Math.floor(x / 8) + ',' + Math.floor(z / 8)
    lines.forEach((l, li) => { for (let i = 0; i + 1 < l.path.length; i += 2) { const k = key(l.path[i], l.path[i + 1]); if (!poles.has(k)) poles.set(k, []); poles.get(k)!.push({ x: l.path[i], z: l.path[i + 1], li }) } })
    const anchored = (x: number, z: number, li: number) => {
      const cx = Math.floor(x / 8), cz = Math.floor(z / 8)
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++)
        if ((poles.get(gx + ',' + gz) ?? []).some((p) => p.li !== li && Math.hypot(p.x - x, p.z - z) <= 3)) return true
      if ((w.stations ?? []).some((s) => Math.hypot(s.x - x, s.z - z) <= Math.hypot(s.w, s.d) / 2 + 3)) return true
      return housesNear(x, z, 1).some((j) => !goneHouse.has(j) && polyDist(w.houses[j].corners, x, z) <= 3)
    }
    lines.forEach((l, li) => {
      const n = l.path.length
      if (n < 4) return
      const ends: [number, number][] = [[l.path[0], l.path[1]], [l.path[n - 2], l.path[n - 1]]]
      const loose = ends.filter(([x, z]) => !anchored(x, z, li))
      if (!loose.length) return
      let len = 0
      for (let i = 0; i + 3 < n; i += 2) len += Math.hypot(l.path[i + 2] - l.path[i], l.path[i + 3] - l.path[i + 1])
      const drop = loose.length === 2 && len < 60
      out.push({ kind: 'powerLoose', id: l.id, x: loose[0][0], z: loose[0][1], value: loose.length, ...(drop ? { fix: { op: 'drop', ref: { list: 'power', i: li } } as Fix } : {}) })
    })
  }
  return out
}

/** per-kind counts ("houseOnRoad 3, onWater 1") for the log */
export function countByKind(issues: { kind: string }[]): Record<string, number> {
  const c: Record<string, number> = {}
  for (const it of issues) c[it.kind] = (c[it.kind] ?? 0) + 1
  return c
}
export const formatCounts = (c: Record<string, number>) => Object.entries(c).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'

/** Run the checks and apply every fix, twice (a pushed house may land on another road); returns what was fixed
 *  per kind and the issues left (flag-only kinds, or still there after the second pass). Mutates the lists. */
export function worldAutoFix(o: Omit<WorldCheckInput, 'roads'> & { roads: Road[] }): { fixed: Record<string, number>; left: PreIssue[] } {
  const w: WorldCheckInput = { ...o, roads: o.roads.filter((r) => r.pts.length >= 4).map((r) => ({ id: r.id, half: roadHalf(r), line: centreLine(r.pts, 4) })) }
  const fixed: Record<string, number> = {}
  let left: PreIssue[] = []
  for (let pass = 0; pass < 2; pass++) {
    left = worldChecks(w)
    const fx = left.filter((it) => it.fix)
    if (!fx.length) break
    for (const it of fx) fixed[it.kind] = (fixed[it.kind] ?? 0) + 1
    applyFixes(fx.map((it) => it.fix!), w.houses, w.zones, w.power)
    left = left.filter((it) => !it.fix)
  }
  return { fixed, left }
}

/** houses on or inside a roundabout ring (outer edge + 2 m), dropped: the ring radius is set after they are laid */
export function dropOnRing<T extends { x: number; z: number; corners: number[] }>(houses: T[], cx: number, cz: number, ring: Road): T[] {
  let R = 0
  for (let i = 0; i + 1 < ring.pts.length; i += 2) R = Math.max(R, Math.hypot(ring.pts[i] - cx, ring.pts[i + 1] - cz))
  const lim = R + roadHalf(ring) + 2
  return houses.filter((h) => !probes(h.x, h.z, h.corners).some(([x, z]) => Math.hypot(x - cx, z - cz) < lim))
}
